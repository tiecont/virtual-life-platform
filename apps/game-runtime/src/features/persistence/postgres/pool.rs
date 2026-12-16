use std::{
    ops::{Deref, DerefMut},
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
};

use aetheria_security::transport::{PgTlsMode, connect_postgres_client};
use tokio::sync::{Mutex, OwnedMutexGuard, OwnedSemaphorePermit, Semaphore};
use tokio_postgres::Client;

use crate::error::RuntimeError;

pub const DEFAULT_PG_MAX_CONNECTIONS: usize = 16;

#[must_use]
pub fn resolve_max_connections(raw: Option<&str>) -> usize {
    raw.and_then(|v| v.trim().parse::<usize>().ok())
        .map_or(DEFAULT_PG_MAX_CONNECTIONS, |n| n.clamp(1, 64))
}

/// Bounded multi-connection PostgreSQL client pool built purely on `tokio` + `tokio_postgres`.
///
/// Supports configurable TLS (`PgTlsMode`) and optional explicit CA PEM bundles while keeping
/// concurrent request handling lock-free across idle slots.
pub struct PgPool {
    database_url: Arc<str>,
    tls_mode: PgTlsMode,
    ca_cert_pem: Option<Arc<[u8]>>,
    slots: Vec<Arc<Mutex<Option<Client>>>>,
    semaphore: Arc<Semaphore>,
    cursor: AtomicUsize,
}

pub struct PooledPgClient {
    _permit: OwnedSemaphorePermit,
    guard: OwnedMutexGuard<Option<Client>>,
}

impl Deref for PooledPgClient {
    type Target = Client;

    fn deref(&self) -> &Self::Target {
        self.guard
            .as_ref()
            .expect("pooled pg client verified connected on acquire")
    }
}

impl DerefMut for PooledPgClient {
    fn deref_mut(&mut self) -> &mut Self::Target {
        self.guard
            .as_mut()
            .expect("pooled pg client verified connected on acquire")
    }
}

async fn open_raw_client(
    database_url: &str,
    tls_mode: PgTlsMode,
    ca_cert_pem: Option<&[u8]>,
) -> Result<Client, RuntimeError> {
    let (client, _task) = connect_postgres_client(database_url, tls_mode, ca_cert_pem)
        .await
        .map_err(RuntimeError::Internal)?;
    Ok(client)
}

impl PgPool {
    pub async fn connect_and_migrate(
        database_url: &str,
        max_connections: usize,
        migration_sql: &str,
    ) -> Result<Self, RuntimeError> {
        let tls_mode = PgTlsMode::resolve(
            false,
            std::env::var("DATABASE_TLS_MODE").ok().as_deref(),
            database_url,
        )
        .map_err(RuntimeError::Internal)?;
        Self::connect_and_migrate_with_tls(
            database_url,
            max_connections,
            tls_mode,
            None,
            migration_sql,
        )
        .await
    }

    pub async fn connect_and_migrate_with_tls(
        database_url: &str,
        max_connections: usize,
        tls_mode: PgTlsMode,
        ca_cert_pem: Option<Vec<u8>>,
        migration_sql: &str,
    ) -> Result<Self, RuntimeError> {
        let size = max_connections.clamp(1, 64);
        let ca_shared: Option<Arc<[u8]>> = ca_cert_pem.map(Arc::from);
        let primary = open_raw_client(database_url, tls_mode, ca_shared.as_deref()).await?;
        primary
            .batch_execute(migration_sql)
            .await
            .map_err(|err| RuntimeError::Internal(format!("postgres migration failed: {err}")))?;

        let mut slots = Vec::with_capacity(size);
        slots.push(Arc::new(Mutex::new(Some(primary))));
        for _ in 1..size {
            slots.push(Arc::new(Mutex::new(None)));
        }

        Ok(Self {
            database_url: Arc::from(database_url),
            tls_mode,
            ca_cert_pem: ca_shared,
            slots,
            semaphore: Arc::new(Semaphore::new(size)),
            cursor: AtomicUsize::new(0),
        })
    }

    #[must_use]
    pub fn capacity(&self) -> usize {
        self.slots.len()
    }

    pub async fn acquire(&self) -> Result<PooledPgClient, RuntimeError> {
        let permit = self
            .semaphore
            .clone()
            .acquire_owned()
            .await
            .map_err(|_| RuntimeError::Internal("postgres pool closed".to_string()))?;

        let len = self.slots.len();
        let start = self.cursor.fetch_add(1, Ordering::Relaxed) % len;
        let mut acquired = None;
        for offset in 0..len {
            let slot = &self.slots[(start + offset) % len];
            if let Ok(guard) = slot.clone().try_lock_owned() {
                acquired = Some(guard);
                break;
            }
        }
        let mut guard = match acquired {
            Some(g) => g,
            None => self.slots[start].clone().lock_owned().await,
        };

        if guard.as_ref().is_none_or(Client::is_closed) {
            *guard = Some(
                open_raw_client(
                    &self.database_url,
                    self.tls_mode,
                    self.ca_cert_pem.as_deref(),
                )
                .await?,
            );
        }

        Ok(PooledPgClient {
            _permit: permit,
            guard,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn max_connections_env_clamps_safely() {
        assert_eq!(resolve_max_connections(None), DEFAULT_PG_MAX_CONNECTIONS);
        assert_eq!(
            resolve_max_connections(Some("invalid")),
            DEFAULT_PG_MAX_CONNECTIONS
        );
        assert_eq!(resolve_max_connections(Some("0")), 1);
        assert_eq!(resolve_max_connections(Some("8")), 8);
        assert_eq!(resolve_max_connections(Some("256")), 64);
    }
}
