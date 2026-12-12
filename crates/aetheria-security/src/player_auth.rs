use std::time::{SystemTime, UNIX_EPOCH};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use hmac::{Hmac, Mac};
use jsonwebtoken::{Algorithm, DecodingKey, EncodingKey, Header, Validation, decode, encode};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

pub const PLAYER_TOKEN_ISSUER: &str = "aetheria-game-runtime";
pub const PLAYER_TOKEN_AUDIENCE: &str = "pokiwar-client";
pub const DEFAULT_PBKDF2_ITERATIONS: u32 = 50_000;
pub const DEFAULT_TOKEN_TTL_SECS: u64 = 60 * 60 * 24 * 7;
pub const MIN_JWT_SECRET_BYTES: usize = 32;

type HmacSha256 = Hmac<Sha256>;

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum PlayerAuthError {
    InvalidToken,
    Expired,
    TokenCreationFailed,
    WeakSecret,
}

impl std::fmt::Display for PlayerAuthError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::InvalidToken => "invalid player session token",
            Self::Expired => "player session token expired",
            Self::TokenCreationFailed => "failed to issue player session token",
            Self::WeakSecret => "JWT_SECRET must be at least 32 bytes",
        })
    }
}

impl std::error::Error for PlayerAuthError {}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct PlayerAuthClaims {
    pub sub: String,
    pub username: Option<String>,
    pub display_name: String,
    pub is_guest: bool,
    pub iss: String,
    pub aud: String,
    pub iat: u64,
    pub exp: u64,
}

fn pbkdf2_hmac_sha256(password: &[u8], salt: &[u8], iterations: u32) -> [u8; 32] {
    let mut u = [0u8; 32];
    let mut t = [0u8; 32];

    let mut mac = HmacSha256::new_from_slice(password).expect("HMAC accepts any key length");
    mac.update(salt);
    mac.update(&1u32.to_be_bytes());
    u.copy_from_slice(&mac.finalize().into_bytes());
    t.copy_from_slice(&u);

    for _ in 1..iterations {
        let mut mac = HmacSha256::new_from_slice(password).expect("HMAC accepts any key length");
        mac.update(&u);
        u.copy_from_slice(&mac.finalize().into_bytes());
        for (acc, byte) in t.iter_mut().zip(u.iter()) {
            *acc ^= *byte;
        }
    }
    t
}

/// Hashes a plaintext password using PBKDF2-HMAC-SHA256 with a 16-byte random salt.
#[must_use]
pub fn hash_password(password: &str, salt: &[u8; 16]) -> String {
    hash_password_with_iterations(password, salt, DEFAULT_PBKDF2_ITERATIONS)
}

/// Hashes a plaintext password with explicit iteration count (useful for fast unit tests).
#[must_use]
pub fn hash_password_with_iterations(password: &str, salt: &[u8; 16], iterations: u32) -> String {
    let iterations = iterations.max(1);
    let dk = pbkdf2_hmac_sha256(password.as_bytes(), salt, iterations);
    let salt_b64 = URL_SAFE_NO_PAD.encode(salt);
    let dk_b64 = URL_SAFE_NO_PAD.encode(dk);
    format!("pbkdf2_sha256${iterations}${salt_b64}${dk_b64}")
}

/// Constant-time verification of a password against an encoded PBKDF2-HMAC-SHA256 hash.
#[must_use]
pub fn verify_password(password: &str, encoded: &str) -> bool {
    let mut parts = encoded.split('$');
    let (Some(scheme), Some(iters_str), Some(salt_b64), Some(dk_b64), None) = (
        parts.next(),
        parts.next(),
        parts.next(),
        parts.next(),
        parts.next(),
    ) else {
        return false;
    };
    if scheme != "pbkdf2_sha256" {
        return false;
    }
    let Ok(iterations) = iters_str.parse::<u32>() else {
        return false;
    };
    if iterations == 0 || iterations > 2_000_000 {
        return false;
    }
    let Ok(salt) = URL_SAFE_NO_PAD.decode(salt_b64) else {
        return false;
    };
    let Ok(expected) = URL_SAFE_NO_PAD.decode(dk_b64) else {
        return false;
    };
    if expected.len() != 32 || salt.is_empty() {
        return false;
    }
    let computed = pbkdf2_hmac_sha256(password.as_bytes(), &salt, iterations);
    computed.ct_eq(expected.as_slice()).into()
}

/// Validates that a production JWT signing secret meets the minimum entropy length.
pub fn validate_jwt_secret(secret: &str) -> Result<(), PlayerAuthError> {
    if secret.trim().len() < MIN_JWT_SECRET_BYTES {
        return Err(PlayerAuthError::WeakSecret);
    }
    Ok(())
}

/// Signs and verifies player session JWTs using HS256 over a SHA-256-derived 32-byte key.
#[derive(Clone)]
pub struct PlayerTokenService {
    encoding: EncodingKey,
    decoding: DecodingKey,
}

impl PlayerTokenService {
    pub fn from_validated_secret(secret: &str) -> Result<Self, PlayerAuthError> {
        validate_jwt_secret(secret)?;
        Ok(Self::from_secret(secret.trim()))
    }

    #[must_use]
    pub fn from_secret(secret: &str) -> Self {
        let mut hasher = Sha256::new();
        hasher.update(b"aetheria-pokiwar-player-jwt-v1:");
        hasher.update(secret.as_bytes());
        let key_bytes = hasher.finalize();
        Self {
            encoding: EncodingKey::from_secret(&key_bytes),
            decoding: DecodingKey::from_secret(&key_bytes),
        }
    }

    #[must_use]
    pub fn current_unix_secs() -> u64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_secs())
    }

    pub fn issue(
        &self,
        player_id: &str,
        username: Option<&str>,
        display_name: &str,
        is_guest: bool,
        ttl_secs: u64,
    ) -> Result<String, PlayerAuthError> {
        let now = Self::current_unix_secs();
        self.issue_at(
            player_id,
            username,
            display_name,
            is_guest,
            now,
            ttl_secs.max(1),
        )
    }

    pub fn issue_at(
        &self,
        player_id: &str,
        username: Option<&str>,
        display_name: &str,
        is_guest: bool,
        now_secs: u64,
        ttl_secs: u64,
    ) -> Result<String, PlayerAuthError> {
        let claims = PlayerAuthClaims {
            sub: player_id.to_string(),
            username: username.map(ToOwned::to_owned),
            display_name: display_name.to_string(),
            is_guest,
            iss: PLAYER_TOKEN_ISSUER.to_string(),
            aud: PLAYER_TOKEN_AUDIENCE.to_string(),
            iat: now_secs,
            exp: now_secs.saturating_add(ttl_secs.max(1)),
        };
        let header = Header::new(Algorithm::HS256);
        encode(&header, &claims, &self.encoding).map_err(|_| PlayerAuthError::TokenCreationFailed)
    }

    pub fn verify(&self, token: &str) -> Result<PlayerAuthClaims, PlayerAuthError> {
        self.verify_at(token, Self::current_unix_secs())
    }

    pub fn verify_at(
        &self,
        token: &str,
        now_secs: u64,
    ) -> Result<PlayerAuthClaims, PlayerAuthError> {
        if token.is_empty() || token.len() > 4096 || !token.is_ascii() {
            return Err(PlayerAuthError::InvalidToken);
        }
        let mut validation = Validation::new(Algorithm::HS256);
        validation.set_issuer(&[PLAYER_TOKEN_ISSUER]);
        validation.set_audience(&[PLAYER_TOKEN_AUDIENCE]);
        validation.set_required_spec_claims(&["sub", "iss", "aud", "exp", "iat"]);
        validation.validate_exp = false;
        validation.leeway = 0;
        let data = decode::<PlayerAuthClaims>(token, &self.decoding, &validation)
            .map_err(|_| PlayerAuthError::InvalidToken)?;
        if data.claims.sub.trim().is_empty() {
            return Err(PlayerAuthError::InvalidToken);
        }
        if now_secs >= data.claims.exp {
            return Err(PlayerAuthError::Expired);
        }
        Ok(data.claims)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn password_hash_and_verify_round_trip() {
        let salt = [42u8; 16];
        let hashed = hash_password_with_iterations("pokiwar123", &salt, 1_000);
        assert!(hashed.starts_with("pbkdf2_sha256$1000$"));
        assert!(verify_password("pokiwar123", &hashed));
        assert!(!verify_password("wrong-pass", &hashed));
        assert!(!verify_password("pokiwar123", "malformed"));
    }

    #[test]
    fn jwt_token_issue_verify_expiry_and_tamper() {
        let svc = PlayerTokenService::from_secret("test-secret-key");
        let token = svc
            .issue_at("pkw_alice", Some("alice"), "Alice", false, 1_000, 60)
            .unwrap();
        let claims = svc.verify_at(&token, 1_030).unwrap();
        assert_eq!(claims.sub, "pkw_alice");
        assert_eq!(claims.username.as_deref(), Some("alice"));
        assert!(!claims.is_guest);

        assert_eq!(svc.verify_at(&token, 1_060), Err(PlayerAuthError::Expired));

        let mut tampered = token.clone();
        let last = tampered.pop().unwrap();
        tampered.push(if last == 'a' { 'b' } else { 'a' });
        assert_eq!(
            svc.verify_at(&tampered, 1_030),
            Err(PlayerAuthError::InvalidToken)
        );
    }

    #[test]
    fn jwt_secret_validation_rejects_short_secrets() {
        assert_eq!(validate_jwt_secret(""), Err(PlayerAuthError::WeakSecret));
        assert_eq!(
            validate_jwt_secret("short-secret-under-32-bytes"),
            Err(PlayerAuthError::WeakSecret)
        );
        assert_eq!(validate_jwt_secret(&"a".repeat(32)), Ok(()));
        assert!(PlayerTokenService::from_validated_secret(&"b".repeat(32)).is_ok());
        assert!(matches!(
            PlayerTokenService::from_validated_secret("too_short"),
            Err(PlayerAuthError::WeakSecret)
        ));
    }
}
