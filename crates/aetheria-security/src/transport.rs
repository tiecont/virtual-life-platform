//! Explicit-CA PostgreSQL transport for a separately provisioned runtime role.
//! This helper does not provision credentials, grant privileges or activate routes.
use native_tls::{Certificate, Protocol, TlsConnector};
use postgres_native_tls::MakeTlsConnector;
use tokio::task::JoinHandle;
use tokio_postgres::{Client, Config, Error, NoTls, config::ChannelBinding, config::SslMode};

use crate::TrustError;

pub type RuntimeConnection = (Client, JoinHandle<Result<(), Error>>);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PgTlsMode {
    Disable,
    Prefer,
    Require,
}

impl PgTlsMode {
    pub fn resolve(
        is_production: bool,
        raw_env: Option<&str>,
        database_url: &str,
    ) -> Result<Self, String> {
        if let Some(trimmed) = raw_env.map(str::trim).filter(|s| !s.is_empty()) {
            return match trimmed.to_ascii_lowercase().as_str() {
                "disable" | "off" | "false" | "0" => Ok(Self::Disable),
                "prefer" => Ok(Self::Prefer),
                "require" | "verify-ca" | "verify-full" | "on" | "true" | "1" => Ok(Self::Require),
                other => Err(format!(
                    "invalid DATABASE_TLS_MODE `{other}`; expected `disable`, `prefer`, or `require`"
                )),
            };
        }

        if let Some(sslmode) = extract_sslmode_param(database_url) {
            return match sslmode.to_ascii_lowercase().as_str() {
                "disable" => Ok(Self::Disable),
                "prefer" | "allow" => Ok(Self::Prefer),
                "require" | "verify-ca" | "verify-full" => Ok(Self::Require),
                other => Err(format!("unsupported PostgreSQL sslmode `{other}`")),
            };
        }

        if is_production {
            Ok(Self::Require)
        } else {
            Ok(Self::Disable)
        }
    }
}

fn extract_sslmode_param(database_url: &str) -> Option<&str> {
    if let Some((_, query)) = database_url.split_once('?') {
        for pair in query.split('&') {
            if let Some((k, v)) = pair.split_once('=')
                && k.eq_ignore_ascii_case("sslmode")
            {
                let value = v.trim();
                if !value.is_empty() {
                    return Some(value);
                }
            }
        }
    }
    for token in database_url.split_whitespace() {
        if let Some((k, v)) = token.split_once('=')
            && k.eq_ignore_ascii_case("sslmode")
        {
            let value = v.trim();
            if !value.is_empty() {
                return Some(value);
            }
        }
    }
    None
}

fn normalize_sslmode_token(k: &str, v: &str) -> String {
    if !k.eq_ignore_ascii_case("sslmode") {
        return format!("{k}={v}");
    }
    match v.trim().to_ascii_lowercase().as_str() {
        "verify-ca" | "verify-full" => format!("{k}=require"),
        "allow" => format!("{k}=prefer"),
        _ => format!("{k}={v}"),
    }
}

fn normalize_database_url_for_tokio_postgres(database_url: &str) -> String {
    if let Some((base, query)) = database_url.split_once('?') {
        let normalized: Vec<String> = query
            .split('&')
            .map(|pair| match pair.split_once('=') {
                Some((k, v)) => normalize_sslmode_token(k, v),
                None => pair.to_string(),
            })
            .collect();
        return format!("{base}?{}", normalized.join("&"));
    }
    if database_url.contains("sslmode=") {
        return database_url
            .split_whitespace()
            .map(|token| match token.split_once('=') {
                Some((k, v)) => normalize_sslmode_token(k, v),
                None => token.to_string(),
            })
            .collect::<Vec<_>>()
            .join(" ");
    }
    database_url.to_string()
}

fn build_tls_connector(ca_cert_pem: Option<&[u8]>) -> Result<MakeTlsConnector, String> {
    let mut builder = TlsConnector::builder();
    builder.min_protocol_version(Some(Protocol::Tlsv12));
    if let Some(pem) = ca_cert_pem {
        if pem.is_empty() || pem.len() > 262_144 {
            return Err("invalid PostgreSQL CA certificate PEM size".to_string());
        }
        builder.disable_built_in_roots(true);
        builder.add_root_certificate(
            Certificate::from_pem(pem)
                .map_err(|err| format!("invalid PostgreSQL CA PEM: {err}"))?,
        );
    }
    let tls = builder
        .build()
        .map_err(|err| format!("postgres TLS connector build failed: {err}"))?;
    Ok(MakeTlsConnector::new(tls))
}

pub async fn connect_postgres_client(
    database_url: &str,
    tls_mode: PgTlsMode,
    ca_cert_pem: Option<&[u8]>,
) -> Result<(Client, JoinHandle<()>), String> {
    let normalized = normalize_database_url_for_tokio_postgres(database_url);
    let mut cfg: Config = normalized
        .parse()
        .map_err(|err| format!("invalid postgres DATABASE_URL: {err}"))?;

    match tls_mode {
        PgTlsMode::Disable => {
            cfg.ssl_mode(SslMode::Disable);
            let (client, connection) = cfg
                .connect(NoTls)
                .await
                .map_err(|err| format!("postgres connect failed: {err}"))?;
            let task = tokio::spawn(async move {
                if let Err(err) = connection.await {
                    eprintln!("aetheria-game-runtime postgres connection error: {err}");
                }
            });
            Ok((client, task))
        }
        PgTlsMode::Require => {
            cfg.ssl_mode(SslMode::Require);
            let connector = build_tls_connector(ca_cert_pem)?;
            let (client, connection) = cfg
                .connect(connector)
                .await
                .map_err(|err| format!("postgres TLS connect failed: {err}"))?;
            let task = tokio::spawn(async move {
                if let Err(err) = connection.await {
                    eprintln!("aetheria-game-runtime postgres TLS connection error: {err}");
                }
            });
            Ok((client, task))
        }
        PgTlsMode::Prefer => {
            // `tokio_postgres::config::SslMode::Prefer` negotiates TLS and only falls back to
            // cleartext when the server explicitly declines SSL ('N'), failing closed on invalid
            // certificates or TLS handshake errors.
            cfg.ssl_mode(SslMode::Prefer);
            let connector = build_tls_connector(ca_cert_pem)?;
            let (client, connection) = cfg
                .connect(connector)
                .await
                .map_err(|err| format!("postgres TLS prefer connect failed: {err}"))?;
            let task = tokio::spawn(async move {
                if let Err(err) = connection.await {
                    eprintln!("aetheria-game-runtime postgres connection error: {err}");
                }
            });
            Ok((client, task))
        }
    }
}

pub async fn connect_runtime_postgres(
    config: &Config,
    ca_pem: &[u8],
    expected_role: &str,
) -> Result<RuntimeConnection, TrustError> {
    if ca_pem.is_empty()
        || ca_pem.len() > 65536
        || expected_role.is_empty()
        || expected_role.len() > 63
        || !expected_role.starts_with(|c: char| c.is_ascii_lowercase())
        || !expected_role
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'_')
        || config.get_user() != Some(expected_role)
    {
        return Err(TrustError::PolicyUnavailable);
    }
    let tls = TlsConnector::builder()
        .disable_built_in_roots(true)
        .min_protocol_version(Some(Protocol::Tlsv12))
        .add_root_certificate(
            Certificate::from_pem(ca_pem).map_err(|_| TrustError::PolicyUnavailable)?,
        )
        .build()
        .map_err(|_| TrustError::PolicyUnavailable)?;
    let mut required = config.clone();
    required
        .ssl_mode(SslMode::Require)
        .channel_binding(ChannelBinding::Require)
        .connect_timeout(std::time::Duration::from_secs(3));
    let (client, connection) = tokio::time::timeout(
        std::time::Duration::from_secs(5),
        required.connect(MakeTlsConnector::new(tls)),
    )
    .await
    .map_err(|_| TrustError::PolicyUnavailable)?
    .map_err(|_| TrustError::PolicyUnavailable)?;
    let task = tokio::spawn(connection);
    let valid = tokio::time::timeout(
        std::time::Duration::from_secs(3),
        client.query_opt(
            "SELECT 1 FROM pg_roles r JOIN pg_stat_ssl s ON s.pid=pg_backend_pid()
             WHERE r.rolname=$1 AND r.rolname=current_user AND current_user=session_user
             AND s.ssl AND s.version IN ('TLSv1.2','TLSv1.3')
             AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit
                      OR r.rolreplication OR r.rolbypassrls)
             AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=r.oid)
             AND NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspowner=r.oid)
             AND NOT EXISTS(SELECT 1 FROM pg_class WHERE relowner=r.oid)
             AND NOT EXISTS(SELECT 1 FROM pg_database WHERE datdba=r.oid)",
            &[&expected_role],
        ),
    )
    .await;
    if !matches!(valid, Ok(Ok(Some(_)))) {
        task.abort();
        return Err(TrustError::PolicyUnavailable);
    }
    Ok((client, task))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pg_tls_mode_defaults_to_require_in_production_and_parses_overrides() {
        assert_eq!(
            PgTlsMode::resolve(true, None, "postgresql://u:p@db.example:5432/app"),
            Ok(PgTlsMode::Require)
        );
        assert_eq!(
            PgTlsMode::resolve(false, None, "postgresql://u:p@127.0.0.1:5432/app"),
            Ok(PgTlsMode::Disable)
        );
        assert_eq!(
            PgTlsMode::resolve(
                false,
                None,
                "postgresql://u:p@db.example:5432/app?sslmode=verify-full"
            ),
            Ok(PgTlsMode::Require)
        );
        assert_eq!(
            PgTlsMode::resolve(
                true,
                Some("disable"),
                "postgresql://u:p@db.example:5432/app?sslmode=require"
            ),
            Ok(PgTlsMode::Disable)
        );
        assert_eq!(
            PgTlsMode::resolve(true, Some("prefer"), "postgresql://u:p@db.example:5432/app"),
            Ok(PgTlsMode::Prefer)
        );
        assert!(PgTlsMode::resolve(true, Some("invalid_mode"), "postgresql://u:p@h/d").is_err());
        assert_eq!(
            normalize_database_url_for_tokio_postgres(
                "postgresql://u:p@db.example:5432/app?sslmode=verify-full&application_name=pkw"
            ),
            "postgresql://u:p@db.example:5432/app?sslmode=require&application_name=pkw"
        );
        assert_eq!(
            normalize_database_url_for_tokio_postgres(
                "host=db.example user=u dbname=app sslmode=verify-ca"
            ),
            "host=db.example user=u dbname=app sslmode=require"
        );
        assert_eq!(
            normalize_database_url_for_tokio_postgres(
                "postgresql://u:p@db.example:5432/app?sslmode=allow"
            ),
            "postgresql://u:p@db.example:5432/app?sslmode=prefer"
        );
    }
}
