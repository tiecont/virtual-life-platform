use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::Mutex,
    time::{Duration, Instant},
};

use axum::http::HeaderMap;

#[derive(Clone, Copy, Debug)]
pub struct RateLimitConfig {
    pub auth_max_requests: u32,
    pub auth_window_secs: u64,
    pub orb_max_requests: u32,
    pub orb_window_secs: u64,
    pub world_boss_max_requests: u32,
    pub world_boss_window_secs: u64,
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
        if guard.len() > 4096 {
            guard.retain(|_, bucket| now.saturating_duration_since(bucket.window_start) < window);
        }

        let entry = guard.entry(composite).or_insert(WindowBucket {
            window_start: now,
            count: 0,
        });
        let elapsed = now.saturating_duration_since(entry.window_start);
        if elapsed >= window {
            entry.window_start = now;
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
pub fn extract_client_key(headers: &HeaderMap, peer: Option<SocketAddr>) -> String {
    if let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok())
        && let Some(first) = xff
            .split(',')
            .next()
            .map(str::trim)
            .filter(|s| !s.is_empty())
    {
        return first.to_string();
    }
    if let Some(xri) = headers.get("x-real-ip").and_then(|v| v.to_str().ok()) {
        let trimmed = xri.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    peer.map_or_else(|| "local".to_string(), |addr| addr.ip().to_string())
}

#[cfg(test)]
mod tests {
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
}
