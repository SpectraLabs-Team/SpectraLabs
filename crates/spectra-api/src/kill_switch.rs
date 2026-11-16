//! Platform Kill Switch (M32 Task 4, M31 Incident Response).
//!
//! Provides a sub-millisecond atomic cutoff that disables both user code execution
//! and outbound webhooks in a single administrative operation.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, RwLock};
use std::time::Duration;

/// How often each process re-reads the shared kill switch.
pub const SYNC_INTERVAL: Duration = Duration::from_secs(2);

/// Global platform kill switch state.
#[derive(Debug, Clone)]
pub struct KillSwitch {
    inner: Arc<KillSwitchInner>,
}

#[derive(Debug)]
struct KillSwitchInner {
    webhooks_disabled: AtomicBool,
    user_code_disabled: AtomicBool,
    state: RwLock<KillSwitchMeta>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KillSwitchMeta {
    pub webhooks_disabled: bool,
    pub user_code_disabled: bool,
    pub reason: Option<String>,
    pub updated_by: Option<String>,
    pub updated_at: Option<DateTime<Utc>>,
}

/// Request payload to toggle the kill switch.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct SetKillSwitchRequest {
    /// When true, disables both user code execution and outbound webhooks immediately.
    pub active: bool,
    /// Human-readable reason for audit logging.
    pub reason: Option<String>,
    /// Granular override for webhooks (defaults to `active` if omitted).
    pub webhooks_disabled: Option<bool>,
    /// Granular override for user code (defaults to `active` if omitted).
    pub user_code_disabled: Option<bool>,
}

impl Default for KillSwitch {
    fn default() -> Self {
        Self::new()
    }
}

impl KillSwitch {
    /// Creates a new KillSwitch with normal operation (both enabled).
    #[must_use]
    pub fn new() -> Self {
        Self {
            inner: Arc::new(KillSwitchInner {
                webhooks_disabled: AtomicBool::new(false),
                user_code_disabled: AtomicBool::new(false),
                state: RwLock::new(KillSwitchMeta {
                    webhooks_disabled: false,
                    user_code_disabled: false,
                    reason: None,
                    updated_by: None,
                    updated_at: None,
                }),
            }),
        }
    }

    /// Sub-microsecond check: are webhooks disabled?
    #[inline]
    #[must_use]
    pub fn webhooks_disabled(&self) -> bool {
        self.inner.webhooks_disabled.load(Ordering::Acquire)
    }

    /// Sub-microsecond check: is user code execution disabled?
    #[inline]
    #[must_use]
    pub fn user_code_disabled(&self) -> bool {
        self.inner.user_code_disabled.load(Ordering::Acquire)
    }

    /// Are any platform functions suspended?
    #[inline]
    #[must_use]
    pub fn is_active(&self) -> bool {
        self.webhooks_disabled() || self.user_code_disabled()
    }

    /// One admin toggle that disables user code and webhooks at once (Decision 7).
    pub fn toggle_all(&self, disable: bool, reason: Option<String>, admin_user_id: Option<String>) {
        self.inner.webhooks_disabled.store(disable, Ordering::Release);
        self.inner.user_code_disabled.store(disable, Ordering::Release);

        let mut lock = self.inner.state.write().unwrap_or_else(std::sync::PoisonError::into_inner);
        lock.webhooks_disabled = disable;
        lock.user_code_disabled = disable;
        lock.reason = reason;
        lock.updated_by = admin_user_id;
        lock.updated_at = Some(Utc::now());
    }

    /// Granular control over webhooks and user code.
    pub fn set_granular(
        &self,
        webhooks_disabled: bool,
        user_code_disabled: bool,
        reason: Option<String>,
        admin_user_id: Option<String>,
    ) {
        self.inner.webhooks_disabled.store(webhooks_disabled, Ordering::Release);
        self.inner.user_code_disabled.store(user_code_disabled, Ordering::Release);

        let mut lock = self.inner.state.write().unwrap_or_else(std::sync::PoisonError::into_inner);
        lock.webhooks_disabled = webhooks_disabled;
        lock.user_code_disabled = user_code_disabled;
        lock.reason = reason;
        lock.updated_by = admin_user_id;
        lock.updated_at = Some(Utc::now());
    }

    /// Takes the stored state (see [`KillSwitch::refresh`]).
    pub fn apply_stored(&self, row: &spectra_db::kill_switch::KillSwitchRow) {
        self.inner.webhooks_disabled.store(row.webhooks_disabled, Ordering::Release);
        self.inner.user_code_disabled.store(row.user_code_disabled, Ordering::Release);
        let mut lock = self.inner.state.write().unwrap_or_else(std::sync::PoisonError::into_inner);
        lock.webhooks_disabled = row.webhooks_disabled;
        lock.user_code_disabled = row.user_code_disabled;
        lock.reason.clone_from(&row.reason);
        lock.updated_by.clone_from(&row.updated_by);
        lock.updated_at = row.updated_at;
    }

    /// Reads the switch every process shares (the `platform_kill_switch` row) into this copy.
    ///
    /// # Errors
    /// Any database error; this copy is left as it was.
    pub async fn refresh(&self, pool: &sqlx::PgPool) -> Result<(), spectra_db::Error> {
        let row = spectra_db::kill_switch::get(pool).await?;
        self.apply_stored(&row);
        Ok(())
    }

    /// Refreshes this copy from the database now and then every `every`, for as long as the
    /// runtime runs, so a toggle made through any API instance reaches this process (an API
    /// instance or a worker) within `every`. A failed read keeps the last known state.
    pub fn keep_in_sync(&self, pool: sqlx::PgPool, every: Duration) -> tokio::task::JoinHandle<()> {
        let this = self.clone();
        tokio::spawn(async move {
            let mut tick = tokio::time::interval(every);
            loop {
                tick.tick().await;
                if let Err(e) = this.refresh(&pool).await {
                    tracing::warn!(error = %e, "kill switch: could not read the shared state; keeping the last one");
                }
            }
        })
    }

    /// Returns the current kill switch status and audit information.
    #[must_use]
    pub fn status(&self) -> KillSwitchMeta {
        let lock = self.inner.state.read().unwrap_or_else(std::sync::PoisonError::into_inner);
        KillSwitchMeta {
            webhooks_disabled: self.webhooks_disabled(),
            user_code_disabled: self.user_code_disabled(),
            reason: lock.reason.clone(),
            updated_by: lock.updated_by.clone(),
            updated_at: lock.updated_at,
        }
    }
}
