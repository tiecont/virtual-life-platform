use std::sync::Arc;

use axum::{
    extract::{
        State, WebSocketUpgrade,
        ws::{Message, WebSocket},
    },
    http::{HeaderMap, Uri},
    response::Response,
};
use futures_util::{SinkExt, StreamExt};
use tokio::sync::mpsc;

use crate::{
    error::RuntimeError,
    features::{
        auth::extract_bearer_claims,
        pvp::{
            parse_query_param,
            protocol::{ClientWsMessage, ServerWsMessage},
        },
        runtime::RuntimeAppState,
    },
};

pub async fn ws_pvp_handler(
    ws: WebSocketUpgrade,
    State(state): State<Arc<RuntimeAppState>>,
    uri: Uri,
    headers: HeaderMap,
) -> Result<Response, RuntimeError> {
    let query_token = parse_query_param(&uri, "token");
    let claims = if let Some(raw_token) = query_token.as_deref().filter(|s| !s.trim().is_empty()) {
        state.tokens.verify(raw_token.trim())?
    } else if let Some(bearer) = extract_bearer_claims(&headers, &state.tokens)? {
        bearer
    } else {
        return Err(RuntimeError::Unauthorized(
            "missing session token for PvP WebSocket".to_string(),
        ));
    };

    let account = state.store.get_account_by_id(&claims.sub).await?;
    Ok(ws.on_upgrade(move |socket| {
        handle_socket(
            socket,
            state,
            account.player_id,
            account.display_name,
        )
    }))
}

async fn handle_socket(
    socket: WebSocket,
    state: Arc<RuntimeAppState>,
    player_id: String,
    display_name: String,
) {
    let (mut sink, mut stream) = socket.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<ServerWsMessage>();
    let conn_id = state
        .pvp
        .register_connection(&player_id, &display_name, tx.clone())
        .await;

    let write_task = tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            let Ok(text) = serde_json::to_string(&msg) else {
                continue;
            };
            if sink.send(Message::Text(text.into())).await.is_err() {
                break;
            }
        }
    });

    while let Some(next) = stream.next().await {
        let Ok(frame) = next else {
            break;
        };
        match frame {
            Message::Text(text) => match serde_json::from_str::<ClientWsMessage>(&text) {
                Ok(ClientWsMessage::JoinQueue {
                    mode,
                    room_code,
                    vs_bot,
                    target_defender_id,
                }) => {
                    state
                        .pvp
                        .join_queue(
                            &player_id,
                            mode,
                            room_code,
                            vs_bot.unwrap_or(false),
                            target_defender_id,
                        )
                        .await;
                }
                Ok(ClientWsMessage::LeaveQueue) => {
                    state.pvp.leave_queue(&player_id).await;
                }
                Ok(ClientWsMessage::Action { match_id, action }) => {
                    state.pvp.submit_action(&player_id, match_id, action).await;
                }
                Ok(ClientWsMessage::Forfeit { match_id }) => {
                    state.pvp.forfeit_match(&player_id, match_id).await;
                }
                Ok(ClientWsMessage::Reconnect { match_id }) => {
                    state.pvp.handle_reconnect(&player_id, match_id).await;
                }
                Ok(ClientWsMessage::Ping { ts }) => {
                    let _ = tx.send(ServerWsMessage::Pong { ts });
                }
                Err(err) => {
                    let _ = tx.send(ServerWsMessage::Error {
                        code: "invalid_message".to_string(),
                        message: format!("invalid WebSocket command: {err}"),
                    });
                }
            },
            Message::Close(_) => break,
            Message::Ping(_) | Message::Pong(_) | Message::Binary(_) => {}
        }
    }

    state.pvp.unregister_connection(&player_id, conn_id).await;
    write_task.abort();
}
