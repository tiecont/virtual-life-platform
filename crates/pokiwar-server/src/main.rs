use std::{io::Read, net::SocketAddr, sync::Arc};

use pokiwar_server::{AppState, PostgresStore, ProfileStore, build_router};
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    if std::env::args().nth(1).as_deref() == Some("--check-catalog") {
        let mut raw = String::new();
        std::io::stdin().read_to_string(&mut raw)?;
        pokiwar_server::catalog::decode(&raw)?;
        println!("valid");
        return Ok(());
    }
    let store = Arc::new(PostgresStore::connect(&std::env::var("DATABASE_URL")?).await?);
    let (_, catalog) = store.catalog(None).await?.ok_or("Missing catalog")?;
    let catalog = Arc::new(catalog);

    let bind_raw = std::env::var("POKIWAR_SERVER_BIND").unwrap_or_else(|_| "127.0.0.1:4410".into());
    let addr: SocketAddr = bind_raw.parse()?;
    let state = AppState::new(catalog, store);
    let router = build_router(state);

    let listener = TcpListener::bind(addr).await?;
    println!("pokiwar-server listening on http://{addr}");

    axum::serve(listener, router)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;

    Ok(())
}
