use std::time::Instant;

use axum::{extract::Request, http::Uri, middleware::Next, response::Response};

const SENSITIVE_QUERY_KEYS: [&str; 7] = [
    "token",
    "ticket",
    "jwt",
    "access_token",
    "auth",
    "secret",
    "password",
];

#[must_use]
pub fn sanitize_uri_for_log(uri: &Uri) -> String {
    let path = uri.path();
    let Some(query) = uri.query() else {
        return path.to_string();
    };
    let mut sanitized_pairs = Vec::new();
    for pair in query.split('&') {
        if let Some((k, _v)) = pair.split_once('=') {
            let lower = k.to_ascii_lowercase();
            if SENSITIVE_QUERY_KEYS.contains(&lower.as_str()) {
                sanitized_pairs.push(format!("{k}=[REDACTED]"));
            } else {
                sanitized_pairs.push(pair.to_string());
            }
        } else {
            sanitized_pairs.push(pair.to_string());
        }
    }
    if sanitized_pairs.is_empty() {
        path.to_string()
    } else {
        format!("{path}?{}", sanitized_pairs.join("&"))
    }
}

pub async fn request_log_middleware(request: Request, next: Next) -> Response {
    let method = request.method().clone();
    let safe_target = sanitize_uri_for_log(request.uri());
    let started = Instant::now();
    let response = next.run(request).await;
    let status = response.status().as_u16();
    let elapsed_ms = started.elapsed().as_millis();
    println!("[http] method={method} target={safe_target} status={status} ms={elapsed_ms}");
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_uri_redacts_tokens_and_preserves_safe_params() {
        let uri: Uri = "/ws/pokiwar/v1/pvp?token=eyJhbGciOiJIUzI1NiJ9.secret.sig&mode=1v1"
            .parse()
            .unwrap();
        let cleaned = sanitize_uri_for_log(&uri);
        assert_eq!(cleaned, "/ws/pokiwar/v1/pvp?token=[REDACTED]&mode=1v1");
        assert!(!cleaned.contains("eyJ"));
        assert!(!cleaned.contains("secret"));

        let auth_uri: Uri = "/api/test?JWT=abc&access_token=xyz&ticket=wst_12345&limit=20"
            .parse()
            .unwrap();
        assert_eq!(
            sanitize_uri_for_log(&auth_uri),
            "/api/test?JWT=[REDACTED]&access_token=[REDACTED]&ticket=[REDACTED]&limit=20"
        );
    }
}
