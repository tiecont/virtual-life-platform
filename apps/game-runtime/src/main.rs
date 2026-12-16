#![forbid(unsafe_code)]

use std::{
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};

use aetheria_game_runtime::{
    AppEnv, CorsConfig, InMemoryStore, LiveCatalogHandle, PokiwarStore, PostgresStore, PvpConfig,
    RateLimitConfig, RuntimeAppState, build_router, probe, resolve_dev_seed, resolve_jwt_secret,
    seed_dev_accounts,
};
use pokiwar_progression::{
    ProgressionCatalog, default_catalog_dir, load_validated_local_pet_blueprints,
};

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
    if args == ["--check-catalog"] {
        use std::io::Read;
        let mut raw = String::new();
        std::io::stdin().read_to_string(&mut raw)?;
        #[derive(serde::Deserialize)]
        #[serde(deny_unknown_fields)]
        struct CatalogCheckInput {
            pets_file: pokiwar_progression::PetsFile,
            cards_file: pokiwar_progression::CardsFile,
            skills_file: pokiwar_progression::SkillsFile,
            loadouts_file: pokiwar_progression::LoadoutsFile,
            campaigns_file: pokiwar_progression::CampaignsFile,
            progression_file: pokiwar_progression::ProgressionFile,
        }
        let doc: CatalogCheckInput = serde_json::from_str(&raw)?;
        ProgressionCatalog::from_parts(
            doc.pets_file,
            doc.cards_file,
            doc.skills_file,
            doc.loadouts_file,
            doc.campaigns_file,
            doc.progression_file,
        )?;
        println!("valid");
        return Ok(());
    }
    if !args.is_empty() {
        return Err(format!("unknown runtime arguments: {args:?}").into());
    }

    let app_env = AppEnv::from_env().map_err(std::io::Error::other)?;
    let jwt_var = std::env::var("JWT_SECRET").ok();
    let legacy_auth_var = std::env::var("POKIWAR_AUTH_SECRET").ok();
    let session_var = std::env::var("SESSION_SECRET").ok();
    let jwt_secret = resolve_jwt_secret(
        app_env,
        jwt_var.as_deref(),
        legacy_auth_var.as_deref(),
        session_var.as_deref(),
    )
    .map_err(std::io::Error::other)?;

    let allowed_origins_var = std::env::var("ALLOWED_ORIGINS").ok();
    let cors = CorsConfig::from_env(app_env, allowed_origins_var.as_deref())
        .map_err(std::io::Error::other)?;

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

    let local_blueprints = if matches!(app_env, AppEnv::Development) {
        let repo_root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        load_validated_local_pet_blueprints(&repo_root)
    } else {
        Vec::new()
    };

    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0x517c_c1b7_2722_0a95, |d| d.as_nanos() as u64);
    let catalog_handle = LiveCatalogHandle::with_local_blueprints(catalog, local_blueprints);
    let state = Arc::new(RuntimeAppState::with_live_catalog(
        catalog_handle,
        Arc::clone(&store),
        &jwt_secret,
        PvpConfig::default(),
        cors,
        RateLimitConfig::default(),
        nanos,
    ));
    let (_, synced_catalog) = state.sync_catalog_from_store().await?;

    let dev_seed_var = std::env::var("POKIWAR_DEV_SEED").ok();
    let (should_seed, blocked_by_prod) = resolve_dev_seed(app_env, dev_seed_var.as_deref());
    if blocked_by_prod {
        eprintln!("aetheria-game-runtime: ignoring POKIWAR_DEV_SEED in production mode");
    } else if should_seed {
        seed_dev_accounts(store.as_ref(), &synced_catalog).await?;
        println!("aetheria-game-runtime seeded dev accounts (dev_trainer, dev_rival)");
    }

    let shutdown_state = Arc::clone(&state);
    let app = build_router(state);

    let listener = tokio::net::TcpListener::bind(bind).await?;
    let local_addr = listener.local_addr()?;
    println!("LISTEN {}", local_addr.port());
    println!(
        "aetheria-game-runtime ({app_env:?}) listening on http://{local_addr} ({} pets, {} cards, {} stages)",
        synced_catalog.pets.len(),
        synced_catalog.cards.len(),
        synced_catalog.stages.len()
    );

    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown(shutdown_state.clone()))
    .await?;

    let _ = tokio::time::timeout(Duration::from_secs(5), shutdown_state.pvp.shutdown()).await;
    Ok(())
}

async fn shutdown(state: Arc<RuntimeAppState>) {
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
    println!("aetheria-game-runtime shutting down gracefully...");
    state.trigger_shutdown();
}
