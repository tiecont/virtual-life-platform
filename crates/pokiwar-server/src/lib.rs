//! Authoritative Pokiwar PvE server with deterministic replay verification and PostgreSQL persistence.
#![forbid(unsafe_code)]

pub mod api;
pub mod catalog;
pub mod error;
pub mod replay;
pub mod store;

pub use api::{AppState, build_router};
pub use error::ServerError;
pub use replay::{ReplayResult, verify_pve_replay};
pub use store::{InMemoryStore, PostgresStore, ProfileStore, PveSession, SessionStatus};

/// Idempotent PostgreSQL schema migration for Pokiwar profiles and PvE sessions.
pub const MIGRATION_SQL: &str = include_str!("../migrations/0001_pokiwar_pve_schema.sql");

#[cfg(test)]
mod tests;
