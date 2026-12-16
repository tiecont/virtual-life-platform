use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::Mutex,
    time::{Duration, Instant},
};

use axum::http::HeaderMap;

use super::config::TrustedProxies;

pub const MAX_RATE_LIMIT_BUCKETS: usize = 8_192;

#[derive(Clone, Copy, Debug)]
pub struct RateLimitConfig {
    pub auth_max_requests: u32,
    pub auth_window_secs: u64,
    pub orb_max_requests: u32,
    pub orb_window_secs: u64,
    pub world_boss_max_requests: u32,
    pub world_boss_window_secs: u64,
    pub mutation_max_requests: u32,
    pub mutation_window_secs: u64,
    pub ws_upgrade_max_requests: u32,
    pub ws_upgrade_window_secs: u64,
    pub ws_matchmaking_max_requests: u32,
    pub ws_matchmaking_window_secs: u64,
}

impl Default for RateLimitConfig {
    fn default() -> Self {
        Self {
            auth_max_requests: 20,
            auth_window_secs: 60,
            orb_max_requests: 30,
            orb_window_secs: 60,
            world_boss_max_requests: 30,
            world_boss_window_secs: 60,
            mutation_max_requests: 120,
            mutation_window_secs: 60,
            ws_upgrade_max_requests: 30,
            ws_upgrade_window_secs: 60,
            ws_matchmaking_max_requests: 15,
            ws_matchmaking_window_secs: 60,
        }
    }
}

#[derive(Clone, Copy, Debug)]
struct WindowBucket {
    window_start: Instant,
    expires_at: Instant,
    count: u32,
}

#[derive(Default)]
pub struct RateLimiter {
    buckets: Mutex<HashMap<String, WindowBucket>>,
}

impl RateLimiter {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    #[must_use]
    pub fn len(&self) -> usize {
        self.buckets
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .len()
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    pub fn check(
        &self,
        scope: &str,
        key: &str,
        max_requests: u32,
        window: Duration,
    ) -> Result<(), u64> {
        self.check_at(scope, key, max_requests, window, Instant::now())
    }

    pub fn check_at(
        &self,
        scope: &str,
        key: &str,
        max_requests: u32,
        window: Duration,
        now: Instant,
    ) -> Result<(), u64> {
        if max_requests == 0 || window.is_zero() {
            return Ok(());
        }
        let composite = format!("{scope}:{key}");
        let mut guard = self
            .buckets
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());

        if !guard.contains_key(&composite) && guard.len() >= MAX_RATE_LIMIT_BUCKETS {
            guard.retain(|_, bucket| bucket.expires_at > now);
            while guard.len() >= MAX_RATE_LIMIT_BUCKETS {
                let oldest_key = guard
                    .iter()
                    .min_by_key(|(_, bucket)| bucket.expires_at)
                    .map(|(k, _)| k.clone());
                if let Some(evict) = oldest_key {
                    guard.remove(&evict);
                } else {
                    break;
                }
            }
        }

        let entry = guard.entry(composite).or_insert(WindowBucket {
            window_start: now,
            expires_at: now + window,
            count: 0,
        });
        let elapsed = now.saturating_duration_since(entry.window_start);
        if elapsed >= window {
            entry.window_start = now;
            entry.expires_at = now + window;
            entry.count = 1;
            return Ok(());
        }
        if entry.count >= max_requests {
            let remaining = window.saturating_sub(elapsed).as_secs().max(1);
            return Err(remaining);
        }
        entry.count = entry.count.saturating_add(1);
        Ok(())
    }
}

#[must_use]
pub fn extract_client_key(
    headers: &HeaderMap,
    peer: Option<SocketAddr>,
    trusted_proxies: &TrustedProxies,
) -> String {
    let allow_forwarded = match peer {
        Some(addr) => trusted_proxies.is_trusted(addr.ip()),
        None => trusted_proxies.trust_missing_peer(),
    };
    if allow_forwarded {
        if let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
            // Walk right-to-left: a trusted reverse proxy appends the real peer IP on the right,
            // so the rightmost valid IP not in `trusted_proxies` cannot be forged by the client.
            let mut last_valid_ip = None;
            for entry in xff.rsplit(',').map(str::trim).filter(|s| !s.is_empty()) {
                let Ok(ip) = entry.parse::<std::net::IpAddr>() else {
                    continue;
                };
                last_valid_ip = Some(ip);
                if !trusted_proxies.is_trusted(ip) {
                    return ip.to_string();
                }
            }
            if let Some(ip) = last_valid_ip {
                return ip.to_string();
            }
        }
        if let Some(xri) = headers.get("x-real-ip").and_then(|v| v.to_str().ok())
            && let Ok(ip) = xri.trim().parse::<std::net::IpAddr>()
        {
            return ip.to_string();
        }
    }
    peer.map_or_else(|| "local".to_string(), |addr| addr.ip().to_string())
}

#[cfg(test)]
mod tests {
    use std::net::{IpAddr, Ipv4Addr};

    use axum::http::HeaderValue;

    use super::*;

    #[test]
    fn rate_limiter_blocks_over_threshold_and_resets_after_window() {
        let limiter = RateLimiter::new();
        let t0 = Instant::now();
        let window = Duration::from_secs(60);

        assert_eq!(limiter.check_at("auth", "1.2.3.4", 2, window, t0), Ok(()));
        assert_eq!(
            limiter.check_at("auth", "1.2.3.4", 2, window, t0 + Duration::from_secs(5)),
            Ok(())
        );
        let blocked = limiter.check_at("auth", "1.2.3.4", 2, window, t0 + Duration::from_secs(10));
        assert!(matches!(blocked, Err(secs) if secs >= 45));

        // Different scope or key stays unaffected.
        assert_eq!(limiter.check_at("orbs", "1.2.3.4", 2, window, t0), Ok(()));
        assert_eq!(limiter.check_at("auth", "5.6.7.8", 2, window, t0), Ok(()));

        // Resets once window expires.
        assert_eq!(
            limiter.check_at("auth", "1.2.3.4", 2, window, t0 + Duration::from_secs(61)),
            Ok(())
        );
    }

    #[test]
    fn rate_limiter_stays_strictly_bounded_under_ip_flood() {
        let limiter = RateLimiter::new();
        let t0 = Instant::now();
        let window = Duration::from_secs(60);
        for i in 0..(MAX_RATE_LIMIT_BUCKETS + 500) {
            let _ = limiter.check_at("auth", &format!("ip-{i}"), 5, window, t0);
        }
        assert!(limiter.len() <= MAX_RATE_LIMIT_BUCKETS);
    }

    #[test]
    fn extract_client_key_ignores_untrusted_forwarded_headers() {
        let mut headers = HeaderMap::new();
        headers.insert("x-forwarded-for", HeaderValue::from_static("203.0.113.99"));
        let direct_peer = SocketAddr::new(IpAddr::V4(Ipv4Addr::new(198, 51, 100, 42)), 54321);

        let none_trusted = TrustedProxies::none();
        assert_eq!(
            extract_client_key(&headers, Some(direct_peer), &none_trusted),
            "198.51.100.42"
        );
        assert_eq!(extract_client_key(&headers, None, &none_trusted), "local");

        let proxy_trusted = TrustedProxies::from_env(Some("10.0.0.1, 198.51.100.42")).unwrap();
        assert_eq!(
            extract_client_key(&headers, Some(direct_peer), &proxy_trusted),
            "203.0.113.99"
        );

        // Spoofed leftmost XFF entry is ignored in favor of the rightmost untrusted IP.
        headers.insert(
            "x-forwarded-for",
            HeaderValue::from_static("1.1.1.1, 203.0.113.77, 10.0.0.1"),
        );
        assert_eq!(
            extract_client_key(&headers, Some(direct_peer), &proxy_trusted),
            "203.0.113.77"
        );

        // Malformed XFF falls back safely to socket peer IP.
        headers.insert("x-forwarded-for", HeaderValue::from_static("not-an-ip"));
        assert_eq!(
            extract_client_key(&headers, Some(direct_peer), &proxy_trusted),
            "198.51.100.42"
        );
    }
}
