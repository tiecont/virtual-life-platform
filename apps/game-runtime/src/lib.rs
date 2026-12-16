#![forbid(unsafe_code)]

pub mod error;
pub mod features;

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};

pub use aetheria_security::transport::PgTlsMode;
pub use error::RuntimeError;
pub use features::{
    auth::{WsTicketStore, seed_dev_accounts},
    persistence::{
        InMemoryStore, PokiwarStore, PostgresStore, ReleasedCatalogSnapshot,
        postgres::pool::resolve_max_connections,
    },
    pvp::manager::PvpConfig,
    runtime::{
        LiveCatalogHandle, RuntimeAppState, build_router,
        config::{
            AppEnv, CorsConfig, TrustedProxies, resolve_database_url, resolve_dev_seed,
            resolve_jwt_secret,
        },
        csprng_u64,
        rate_limit::{MAX_RATE_LIMIT_BUCKETS, RateLimitConfig},
        security::sanitize_uri_for_log,
    },
};

pub async fn probe(bind: SocketAddr) -> Result<(), &'static str> {
    let ip = match bind.ip() {
        IpAddr::V4(ip) if ip.is_unspecified() => IpAddr::V4(Ipv4Addr::LOCALHOST),
        IpAddr::V6(ip) if ip.is_unspecified() => IpAddr::V6(Ipv6Addr::LOCALHOST),
        ip => ip,
    };
    let check = async {
        let mut stream = tokio::net::TcpStream::connect(SocketAddr::new(ip, bind.port())).await?;
        stream
            .write_all(b"GET /health/live HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
            .await?;
        let mut response = Vec::new();
        stream.take(4096).read_to_end(&mut response).await?;
        Ok::<_, std::io::Error>(response.starts_with(b"HTTP/1.1 200 "))
    };
    match tokio::time::timeout(Duration::from_secs(2), check).await {
        Ok(Ok(true)) => Ok(()),
        _ => Err("Runtime liveness probe failed"),
    }
}
