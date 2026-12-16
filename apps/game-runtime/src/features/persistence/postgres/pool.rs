use std::{
    ops::{Deref, DerefMut},
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
};

use tokio::sync::{Mutex, OwnedMutexGuard, OwnedSemaphorePermit, Semaphore};
use tokio_postgres::{Client, NoTls};

use crate::error::RuntimeError;

pub const DEFAULT_PG_MAX_CONNECTIONS: usize = 16;

#[must_use]
pub fn resolve_max_connections(raw: Option<&str>) -> usize {
    raw.and_then(|v| v.trim().parse::<usize>().ok())
        .map_or(DEFAULT_PG_MAX_CONNECTIONS, |n| n.clamp(1, 64))
}

/// Bounded multi-connection PostgreSQL client pool built purely on `tokio` + `tokio_postgres`.
///
/// Replaces the single `Mutex<Client>` bottleneck while preserving zero extra dependencies for
/// `--locked` CI builds: concurrent requests claim independent idle sockets in parallel, and
/// closed connections are lazily re-established on acquire.
pub struct PgPool {
    database_url: Arc<str>,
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

async fn open_raw_client(database_url: &str) -> Result<Client, RuntimeError> {
    let (client, connection) = tokio_postgres::connect(database_url, NoTls)
        .await
        .map_err(|err| RuntimeError::Internal(format!("postgres connect failed: {err}")))?;
    tokio::spawn(async move {
        if let Err(err) = connection.await {
            eprintln!("aetheria-game-runtime postgres connection error: {err}");
        }
    });
    Ok(client)
}

impl PgPool {
    pub async fn connect_and_migrate(
        database_url: &str,
        max_connections: usize,
        migration_sql: &str,
    ) -> Result<Self, RuntimeError> {
        let size = max_connections.clamp(1, 64);
        let primary = open_raw_client(database_url).await?;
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
            *guard = Some(open_raw_client(&self.database_url).await?);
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
