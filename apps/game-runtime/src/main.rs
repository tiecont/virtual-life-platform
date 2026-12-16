#![forbid(unsafe_code)]

use std::{
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};

use aetheria_game_runtime::{
    AppEnv, CorsConfig, InMemoryStore, LiveCatalogHandle, PgTlsMode, PokiwarStore, PostgresStore,
    PvpConfig, RateLimitConfig, RuntimeAppState, TrustedProxies, build_router, csprng_u64, probe,
    resolve_database_url, resolve_dev_seed, resolve_jwt_secret, resolve_max_connections,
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
    let trusted_proxies_var = std::env::var("TRUSTED_PROXIES").ok();
    let trusted_proxies =
        TrustedProxies::from_env(trusted_proxies_var.as_deref()).map_err(std::io::Error::other)?;

    let catalog_dir = std::env::var("POKIWAR_CATALOG_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| default_catalog_dir());
    let catalog = Arc::new(ProgressionCatalog::load_from_dir(&catalog_dir)?);

    let db_url_raw = std::env::var("DATABASE_URL")
        .or_else(|_| std::env::var("AETHERIA_GAME_DATABASE_URL"))
        .ok();
    let allow_ephemeral_var = std::env::var("AETHERIA_ALLOW_EPHEMERAL_STORE").ok();
    let (db_url, ephemeral_override_used) = resolve_database_url(
        app_env,
        db_url_raw.as_deref(),
        allow_ephemeral_var.as_deref(),
    )
    .map_err(std::io::Error::other)?;

    let store: Arc<dyn PokiwarStore> = match db_url {
        Some(url) => {
            let max_conns =
                resolve_max_connections(std::env::var("DATABASE_MAX_CONNECTIONS").ok().as_deref());
            let tls_mode = PgTlsMode::resolve(
                app_env.is_production(),
                std::env::var("DATABASE_TLS_MODE").ok().as_deref(),
                &url,
            )
            .map_err(std::io::Error::other)?;
            let ca_cert_pem = match std::env::var("DATABASE_CA_CERT_FILE")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
            {
                Some(path) => Some(std::fs::read(&path).map_err(|err| {
                    std::io::Error::other(format!(
                        "failed to read DATABASE_CA_CERT_FILE `{path}`: {err}"
                    ))
                })?),
                None => None,
            };
            println!(
                "aetheria-game-runtime connecting to PostgreSQL (tls={tls_mode:?}, pool={max_conns})..."
            );
            Arc::new(PostgresStore::connect_with_tls(&url, max_conns, tls_mode, ca_cert_pem).await?)
        }
        None => {
            if ephemeral_override_used {
                eprintln!(
                    "aetheria-game-runtime WARNING: running InMemoryStore in production via AETHERIA_ALLOW_EPHEMERAL_STORE=1 (smoke/test only)"
                );
            } else {
                println!("aetheria-game-runtime using InMemoryStore (no DATABASE_URL set)");
            }
            Arc::new(InMemoryStore::new())
        }
    };

    let local_blueprints = if matches!(app_env, AppEnv::Development) {
        let repo_root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        load_validated_local_pet_blueprints(&repo_root)
    } else {
        Vec::new()
    };

    let salt = csprng_u64();
    let catalog_handle = LiveCatalogHandle::with_local_blueprints(catalog, local_blueprints);
    let state = Arc::new(RuntimeAppState::with_full_config(
        app_env,
        catalog_handle,
        Arc::clone(&store),
        &jwt_secret,
        PvpConfig::default(),
        cors,
        trusted_proxies,
        RateLimitConfig::default(),
        salt,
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
