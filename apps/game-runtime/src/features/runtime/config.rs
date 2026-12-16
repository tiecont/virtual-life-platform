use std::net::IpAddr;

use aetheria_security::player_auth::{MIN_JWT_SECRET_BYTES, validate_jwt_secret};

pub const DEV_FALLBACK_JWT_SECRET: &str = "aetheria_pokiwar_local_dev_auth_secret_2026";

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AppEnv {
    Development,
    Production,
}

impl AppEnv {
    pub fn from_env() -> Result<Self, String> {
        let raw = std::env::var("APP_ENV").ok();
        Self::from_env_value(raw.as_deref(), !cfg!(debug_assertions))
    }

    pub fn from_env_value(raw: Option<&str>, is_release_build: bool) -> Result<Self, String> {
        let trimmed = raw.map(str::trim).unwrap_or("");
        if trimmed.is_empty() {
            return Ok(if is_release_build {
                Self::Production
            } else {
                Self::Development
            });
        }
        match trimmed.to_ascii_lowercase().as_str() {
            "production" | "prod" => Ok(Self::Production),
            "development" | "dev" | "test" | "local" => Ok(Self::Development),
            other => Err(format!(
                "invalid APP_ENV value `{other}`; expected `development` or `production`"
            )),
        }
    }

    #[must_use]
    pub const fn is_production(self) -> bool {
        matches!(self, Self::Production)
    }
}

pub fn resolve_jwt_secret(
    app_env: AppEnv,
    jwt_secret: Option<&str>,
    legacy_auth_secret: Option<&str>,
    session_secret: Option<&str>,
) -> Result<String, String> {
    if app_env.is_production() {
        let raw = jwt_secret
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                "JWT_SECRET environment variable is required when running in production mode"
                    .to_string()
            })?;
        validate_jwt_secret(raw).map_err(|_| {
            format!("JWT_SECRET must be at least {MIN_JWT_SECRET_BYTES} bytes in production mode")
        })?;
        if raw == DEV_FALLBACK_JWT_SECRET || raw.contains("local_dev") {
            return Err(
                "JWT_SECRET must not reuse a development fallback secret in production mode"
                    .to_string(),
            );
        }
        return Ok(raw.to_string());
    }

    for candidate in [jwt_secret, legacy_auth_secret, session_secret] {
        if let Some(val) = candidate.map(str::trim).filter(|s| !s.is_empty()) {
            return Ok(val.to_string());
        }
    }
    Ok(DEV_FALLBACK_JWT_SECRET.to_string())
}

#[must_use]
pub fn resolve_dev_seed(app_env: AppEnv, raw: Option<&str>) -> (bool, bool) {
    let requested = matches!(
        raw.map(str::trim)
            .unwrap_or("")
            .to_ascii_lowercase()
            .as_str(),
        "1" | "true" | "yes"
    );
    if !requested {
        return (false, false);
    }
    if app_env.is_production() {
        return (false, true);
    }
    (true, false)
}

pub fn resolve_database_url(
    app_env: AppEnv,
    db_url: Option<&str>,
    allow_ephemeral_override: Option<&str>,
) -> Result<(Option<String>, bool), String> {
    if let Some(url) = db_url.map(str::trim).filter(|s| !s.is_empty()) {
        return Ok((Some(url.to_string()), false));
    }
    if !app_env.is_production() {
        return Ok((None, false));
    }
    let allow_ephemeral = matches!(
        allow_ephemeral_override
            .map(str::trim)
            .unwrap_or("")
            .to_ascii_lowercase()
            .as_str(),
        "1" | "true" | "yes"
    );
    if allow_ephemeral {
        return Ok((None, true));
    }
    Err("DATABASE_URL environment variable is required when running in production mode".to_string())
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct TrustedProxies {
    ips: Vec<IpAddr>,
    trust_missing_peer: bool,
}

impl TrustedProxies {
    #[must_use]
    pub fn none() -> Self {
        Self {
            ips: Vec::new(),
            trust_missing_peer: false,
        }
    }

    /// Test-only helper for in-process `tower::ServiceExt::oneshot` requests that carry no peer
    /// `ConnectInfo<SocketAddr>`. Production code always uses [`Self::from_env`].
    #[must_use]
    pub fn trust_missing_peer_for_tests() -> Self {
        Self {
            ips: Vec::new(),
            trust_missing_peer: true,
        }
    }

    pub fn from_env(raw: Option<&str>) -> Result<Self, String> {
        let mut ips = Vec::new();
        for entry in raw
            .unwrap_or("")
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let ip = entry.parse::<IpAddr>().map_err(|_| {
                format!("invalid IP address `{entry}` in TRUSTED_PROXIES environment variable")
            })?;
            ips.push(ip);
        }
        Ok(Self {
            ips,
            trust_missing_peer: false,
        })
    }

    #[must_use]
    pub fn is_trusted(&self, ip: IpAddr) -> bool {
        self.ips.contains(&ip)
    }

    #[must_use]
    pub const fn trust_missing_peer(&self) -> bool {
        self.trust_missing_peer
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CorsConfig {
    pub allowed_origins: Vec<String>,
}

impl CorsConfig {
    pub fn dev_default() -> Self {
        Self {
            allowed_origins: vec![
                "http://127.0.0.1:5178".to_string(),
                "http://localhost:5178".to_string(),
                "http://127.0.0.1:5179".to_string(),
                "http://localhost:5179".to_string(),
            ],
        }
    }

    pub fn from_env(app_env: AppEnv, raw: Option<&str>) -> Result<Self, String> {
        let entries: Vec<String> = raw
            .unwrap_or("")
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.trim_end_matches('/').to_string())
            .collect();

        if app_env.is_production() {
            if entries.iter().any(|origin| origin == "*") {
                return Err("ALLOWED_ORIGINS must not contain '*' in production mode".to_string());
            }
            return Ok(Self {
                allowed_origins: entries,
            });
        }

        if entries.is_empty() {
            Ok(Self::dev_default())
        } else {
            Ok(Self {
                allowed_origins: entries,
            })
        }
    }

    #[must_use]
    pub fn is_allowed(&self, origin: &str) -> bool {
        let normalized = origin.trim().trim_end_matches('/');
        if normalized.is_empty() {
            return false;
        }
        self.allowed_origins
            .iter()
            .any(|allowed| allowed == "*" || allowed.eq_ignore_ascii_case(normalized))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_env_defaults_fail_closed_in_release_and_parse_values() {
        assert_eq!(AppEnv::from_env_value(None, true), Ok(AppEnv::Production));
        assert_eq!(AppEnv::from_env_value(None, false), Ok(AppEnv::Development));
        assert_eq!(
            AppEnv::from_env_value(Some("production"), false),
            Ok(AppEnv::Production)
        );
        assert_eq!(
            AppEnv::from_env_value(Some("development"), true),
            Ok(AppEnv::Development)
        );
        assert!(AppEnv::from_env_value(Some("staging_unknown"), false).is_err());
    }

    #[test]
    fn production_jwt_secret_requires_explicit_32_bytes() {
        assert!(resolve_jwt_secret(AppEnv::Production, None, Some("fallback"), None).is_err());
        assert!(
            resolve_jwt_secret(AppEnv::Production, Some("too-short-secret"), None, None).is_err()
        );
        assert!(
            resolve_jwt_secret(
                AppEnv::Production,
                Some(DEV_FALLBACK_JWT_SECRET),
                None,
                None
            )
            .is_err()
        );
        let valid = "prod_pokiwar_jwt_signing_secret_2026_verified_key";
        assert_eq!(
            resolve_jwt_secret(AppEnv::Production, Some(valid), None, None).as_deref(),
            Ok(valid)
        );
        assert_eq!(
            resolve_jwt_secret(AppEnv::Development, None, None, None).as_deref(),
            Ok(DEV_FALLBACK_JWT_SECRET)
        );
    }

    #[test]
    fn dev_seed_defaults_off_and_is_blocked_in_production() {
        assert_eq!(resolve_dev_seed(AppEnv::Development, None), (false, false));
        assert_eq!(
            resolve_dev_seed(AppEnv::Development, Some("0")),
            (false, false)
        );
        assert_eq!(
            resolve_dev_seed(AppEnv::Development, Some("1")),
            (true, false)
        );
        assert_eq!(
            resolve_dev_seed(AppEnv::Production, Some("1")),
            (false, true)
        );
    }

    #[test]
    fn cors_rejects_wildcard_in_prod_and_defaults_to_localhost_in_dev() {
        assert!(CorsConfig::from_env(AppEnv::Production, Some("*")).is_err());
        assert!(CorsConfig::from_env(AppEnv::Production, Some("https://a.example, *")).is_err());
        let prod = CorsConfig::from_env(
            AppEnv::Production,
            Some("https://pokiwar.example/, https://play.pokiwar.example"),
        )
        .unwrap();
        assert!(prod.is_allowed("https://pokiwar.example"));
        assert!(!prod.is_allowed("https://evil.example"));

        let dev = CorsConfig::from_env(AppEnv::Development, None).unwrap();
        assert!(dev.is_allowed("http://127.0.0.1:5178"));
        assert!(!dev.is_allowed("https://evil.example"));
    }

    #[test]
    fn database_url_fails_fast_in_production_unless_ephemeral_smoke_opt_in() {
        assert!(resolve_database_url(AppEnv::Production, None, None).is_err());
        assert!(resolve_database_url(AppEnv::Production, Some("   "), Some("0")).is_err());
        assert_eq!(
            resolve_database_url(AppEnv::Production, None, Some("1")),
            Ok((None, true))
        );
        assert_eq!(
            resolve_database_url(AppEnv::Production, Some("postgresql://u:p@h/db"), None),
            Ok((Some("postgresql://u:p@h/db".to_string()), false))
        );
        assert_eq!(
            resolve_database_url(AppEnv::Development, None, None),
            Ok((None, false))
        );
    }

    #[test]
    fn trusted_proxies_parses_comma_separated_ips_and_rejects_invalid() {
        let empty = TrustedProxies::from_env(None).unwrap();
        assert!(!empty.is_trusted("127.0.0.1".parse().unwrap()));
        assert!(!empty.trust_missing_peer());

        let parsed = TrustedProxies::from_env(Some("127.0.0.1, ::1, 10.0.0.5")).unwrap();
        assert!(parsed.is_trusted("127.0.0.1".parse().unwrap()));
        assert!(parsed.is_trusted("::1".parse().unwrap()));
        assert!(parsed.is_trusted("10.0.0.5".parse().unwrap()));
        assert!(!parsed.is_trusted("10.0.0.6".parse().unwrap()));

        assert!(TrustedProxies::from_env(Some("not-an-ip")).is_err());
    }
}
