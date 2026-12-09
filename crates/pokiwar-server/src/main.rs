use std::{net::SocketAddr, path::PathBuf, sync::Arc};

use pokiwar_progression::{ProgressionCatalog, default_catalog_dir};
use pokiwar_server::{AppState, InMemoryStore, PostgresStore, ProfileStore, build_router};
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let catalog_dir = std::env::var_os("POKIWAR_CATALOG_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(default_catalog_dir);
    let catalog = Arc::new(ProgressionCatalog::load_from_dir(&catalog_dir)?);

    let store: Arc<dyn ProfileStore> = match std::env::var("DATABASE_URL") {
        Ok(url) if !url.trim().is_empty() => Arc::new(PostgresStore::connect(&url).await?),
        _ => Arc::new(InMemoryStore::new()),
    };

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
