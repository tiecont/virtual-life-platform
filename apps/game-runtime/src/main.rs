#![forbid(unsafe_code)]

use std::{net::SocketAddr, path::PathBuf, sync::Arc};

use aetheria_game_runtime::{
    InMemoryStore, PokiwarStore, PostgresStore, PvpConfig, RuntimeAppState, build_router, probe,
    seed_dev_accounts,
};
use pokiwar_progression::{ProgressionCatalog, default_catalog_dir};

#[tokio::main(worker_threads = 2)]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let bind_raw = std::env::var("AETHERIA_RUNTIME_BIND")
        .or_else(|_| std::env::var("POKIWAR_SERVER_BIND"))
        .unwrap_or_else(|_| "127.0.0.1:4400".to_string());
    let bind: SocketAddr = bind_raw.parse()?;

    let args: Vec<String> = std::env::args().skip(1).collect();
    if args == ["--healthcheck"] {
        probe(bind).await?;
        return Ok(());
    }
    if !args.is_empty() {
        return Err(format!("unknown runtime arguments: {args:?}").into());
    }

    let catalog_dir = std::env::var("POKIWAR_CATALOG_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| default_catalog_dir());
    let catalog = Arc::new(ProgressionCatalog::load_from_dir(&catalog_dir)?);

    let db_url = std::env::var("DATABASE_URL")
        .or_else(|_| std::env::var("AETHERIA_GAME_DATABASE_URL"))
        .ok()
        .filter(|s| !s.trim().is_empty());

    let store: Arc<dyn PokiwarStore> = match db_url {
        Some(url) => {
            println!("aetheria-game-runtime connecting to PostgreSQL...");
            Arc::new(PostgresStore::connect(&url).await?)
        }
        None => {
            println!("aetheria-game-runtime using InMemoryStore (no DATABASE_URL set)");
            Arc::new(InMemoryStore::new())
        }
    };

    if std::env::var("POKIWAR_DEV_SEED").as_deref() == Ok("1") {
        seed_dev_accounts(store.as_ref(), &catalog).await?;
        println!("aetheria-game-runtime seeded dev accounts (dev_trainer, dev_rival)");
    }

    let auth_secret = std::env::var("POKIWAR_AUTH_SECRET")
        .or_else(|_| std::env::var("SESSION_SECRET"))
        .unwrap_or_else(|_| "aetheria_pokiwar_local_dev_auth_secret_2026".to_string());

    let state = Arc::new(RuntimeAppState::new(
        Arc::clone(&catalog),
        store,
        &auth_secret,
        PvpConfig::default(),
    ));
    let app = build_router(state);

    let listener = tokio::net::TcpListener::bind(bind).await?;
    let local_addr = listener.local_addr()?;
    println!("LISTEN {}", local_addr.port());
    println!(
        "aetheria-game-runtime listening on http://{local_addr} ({} pets, {} cards, {} stages)",
        catalog.pets.len(),
        catalog.cards.len(),
        catalog.stages.len()
    );

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown())
        .await?;
    Ok(())
}

async fn shutdown() {
    #[cfg(unix)]
    {
        let mut terminate =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
                .expect("Unable to register termination signal");
        tokio::select! {
            _ = tokio::signal::ctrl_c() => {},
            _ = terminate.recv() => {},
        }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}
