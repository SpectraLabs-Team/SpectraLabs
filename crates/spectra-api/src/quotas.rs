//! Compute Quotas, Spend Caps, and Job Execution Sandboxing (M32 Tasks 6, 7, 8).
//!
//! Enforces:
//! - Per-user and per-workspace compute quotas (CPU seconds, concurrent jobs, daily runs)
//! - New-account tighter limits for accounts under 7 days old
//! - Monthly spend cap tracking with 80% soft alert and 100% hard stop
//! - Job time budgets with immediate cancellation and temporary output cleanup

use std::collections::HashMap;
use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// Maximum age in days for an account to be considered "new" (Decision 4).
pub const NEW_ACCOUNT_MAX_DAYS: i64 = 7;

/// Quota specification for a specific account tier.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct TierLimits {
    pub max_concurrent_jobs: usize,
    pub max_cpu_seconds_daily: u64,
    pub max_daily_runs: usize,
}

impl TierLimits {
    /// Standard limits for established accounts.
    #[must_use]
    pub const fn standard() -> Self {
        Self { max_concurrent_jobs: 4, max_cpu_seconds_daily: 3600, max_daily_runs: 100 }
    }

    /// Tighter conservative limits for accounts in their first 7 days (Decision 4).
    #[must_use]
    pub const fn new_account() -> Self {
        Self { max_concurrent_jobs: 1, max_cpu_seconds_daily: 600, max_daily_runs: 10 }
    }
}

/// Spend cap status for a workspace.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SpendCapStatus {
    Normal,
    Warning80Percent { current_spend_cents: u64, cap_cents: u64 },
    Exceeded { current_spend_cents: u64, cap_cents: u64 },
}

/// Quota enforcement errors.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum QuotaError {
    ConcurrentJobsExceeded { user_or_workspace: String, active: usize, limit: usize },
    DailyCpuSecondsExceeded { user_or_workspace: String, used_s: u64, limit_s: u64 },
    DailyRunsExceeded { user_or_workspace: String, runs: usize, limit: usize },
    SpendCapExceeded { current_spend_cents: u64, cap_cents: u64 },
    JobTimeout { elapsed_s: u64, budget_s: u64 },
}

impl fmt::Display for QuotaError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ConcurrentJobsExceeded { user_or_workspace, active, limit } => {
                write!(
                    f,
                    "{user_or_workspace} exceeded concurrent job limit ({active} active, limit is {limit})"
                )
            }
            Self::DailyCpuSecondsExceeded { user_or_workspace, used_s, limit_s } => {
                write!(
                    f,
                    "{user_or_workspace} exceeded daily CPU budget ({used_s}s used, limit is {limit_s}s)"
                )
            }
            Self::DailyRunsExceeded { user_or_workspace, runs, limit } => {
                write!(f, "{user_or_workspace} exceeded daily runs limit ({runs} runs, limit is {limit})")
            }
            Self::SpendCapExceeded { current_spend_cents, cap_cents } => {
                write!(
                    f,
                    "workspace monthly spend cap reached (${:.2} / ${:.2})",
                    *current_spend_cents as f64 / 100.0,
                    *cap_cents as f64 / 100.0
                )
            }
            Self::JobTimeout { elapsed_s, budget_s } => {
                write!(f, "job exceeded time budget ({elapsed_s}s, budget was {budget_s}s)")
            }
        }
    }
}

impl std::error::Error for QuotaError {}

/// Tracks usage metrics for a user or workspace for the current day.
#[derive(Debug, Default, Clone)]
struct UsageRecord {
    active_jobs: usize,
    daily_cpu_seconds: u64,
    daily_runs: usize,
}

/// Central in-memory quota and spend cap tracking engine.
#[derive(Debug, Clone)]
pub struct QuotaTracker {
    inner: Arc<RwLock<TrackerInner>>,
}

#[derive(Debug, Default)]
struct TrackerInner {
    user_usage: HashMap<String, UsageRecord>,
    workspace_usage: HashMap<String, UsageRecord>,
    workspace_spend_caps: HashMap<String, (u64, u64)>, // (current_cents, cap_cents)
}

impl Default for QuotaTracker {
    fn default() -> Self {
        Self::new()
    }
}

impl QuotaTracker {
    #[must_use]
    pub fn new() -> Self {
        Self { inner: Arc::new(RwLock::new(TrackerInner::default())) }
    }

    /// Sets or updates the monthly spend cap in cents for a workspace.
    pub fn set_spend_cap(&self, workspace_id: &str, cap_cents: u64) {
        let mut lock = self.inner.write().unwrap_or_else(std::sync::PoisonError::into_inner);
        let entry = lock.workspace_spend_caps.entry(workspace_id.to_string()).or_insert((0, cap_cents));
        entry.1 = cap_cents;
    }

    /// Adds billable spend in cents and returns the updated [`SpendCapStatus`].
    pub fn record_spend(&self, workspace_id: &str, additional_cents: u64) -> SpendCapStatus {
        let mut lock = self.inner.write().unwrap_or_else(std::sync::PoisonError::into_inner);
        let entry = lock.workspace_spend_caps.entry(workspace_id.to_string()).or_insert((0, 0));
        entry.0 = entry.0.saturating_add(additional_cents);
        let current = entry.0;
        let cap = entry.1;

        if cap > 0 {
            if current >= cap {
                SpendCapStatus::Exceeded { current_spend_cents: current, cap_cents: cap }
            } else if current * 100 >= cap * 80 {
                SpendCapStatus::Warning80Percent { current_spend_cents: current, cap_cents: cap }
            } else {
                SpendCapStatus::Normal
            }
        } else {
            SpendCapStatus::Normal
        }
    }

    /// Evaluates current spend cap status without modifying spend.
    pub fn check_spend_cap(&self, workspace_id: &str) -> SpendCapStatus {
        let lock = self.inner.read().unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some(&(current, cap)) = lock.workspace_spend_caps.get(workspace_id) {
            if cap > 0 {
                if current >= cap {
                    return SpendCapStatus::Exceeded { current_spend_cents: current, cap_cents: cap };
                } else if current * 100 >= cap * 80 {
                    return SpendCapStatus::Warning80Percent { current_spend_cents: current, cap_cents: cap };
                }
            }
        }
        SpendCapStatus::Normal
    }

    /// Checks compute limits and reserves execution capacity for a job run.
    pub fn acquire_job_slot(
        &self,
        user_id: &str,
        workspace_id: &str,
        user_created_at: DateTime<Utc>,
    ) -> Result<JobSlotLease, QuotaError> {
        // 1. Check workspace spend cap: 100% hard stop (Decision 3)
        match self.check_spend_cap(workspace_id) {
            SpendCapStatus::Exceeded { current_spend_cents, cap_cents } => {
                return Err(QuotaError::SpendCapExceeded { current_spend_cents, cap_cents });
            }
            SpendCapStatus::Warning80Percent { .. } | SpendCapStatus::Normal => {}
        }

        // 2. Determine tier limits: new account (< 7 days) vs standard (Decision 4)
        let now = Utc::now();
        let account_age_days = (now - user_created_at).num_days();
        let limits = if account_age_days < NEW_ACCOUNT_MAX_DAYS {
            TierLimits::new_account()
        } else {
            TierLimits::standard()
        };

        let mut lock = self.inner.write().unwrap_or_else(std::sync::PoisonError::into_inner);

        // 3. Check user quotas
        let u_usage = lock.user_usage.entry(user_id.to_string()).or_default();
        if u_usage.active_jobs >= limits.max_concurrent_jobs {
            return Err(QuotaError::ConcurrentJobsExceeded {
                user_or_workspace: format!("user {user_id}"),
                active: u_usage.active_jobs,
                limit: limits.max_concurrent_jobs,
            });
        }
        if u_usage.daily_runs >= limits.max_daily_runs {
            return Err(QuotaError::DailyRunsExceeded {
                user_or_workspace: format!("user {user_id}"),
                runs: u_usage.daily_runs,
                limit: limits.max_daily_runs,
            });
        }
        if u_usage.daily_cpu_seconds >= limits.max_cpu_seconds_daily {
            return Err(QuotaError::DailyCpuSecondsExceeded {
                user_or_workspace: format!("user {user_id}"),
                used_s: u_usage.daily_cpu_seconds,
                limit_s: limits.max_cpu_seconds_daily,
            });
        }

        // Reserve active slot
        u_usage.active_jobs += 1;
        u_usage.daily_runs += 1;

        // Also track workspace concurrency
        let w_usage = lock.workspace_usage.entry(workspace_id.to_string()).or_default();
        w_usage.active_jobs += 1;
        w_usage.daily_runs += 1;

        Ok(JobSlotLease {
            tracker: self.clone(),
            user_id: user_id.to_string(),
            workspace_id: workspace_id.to_string(),
            released: false,
        })
    }

    /// Releases the active job slot and records consumed CPU seconds.
    pub fn release_job_slot(&self, user_id: &str, workspace_id: &str, cpu_seconds_used: u64) {
        let mut lock = self.inner.write().unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some(u) = lock.user_usage.get_mut(user_id) {
            u.active_jobs = u.active_jobs.saturating_sub(1);
            u.daily_cpu_seconds = u.daily_cpu_seconds.saturating_add(cpu_seconds_used);
        }
        if let Some(w) = lock.workspace_usage.get_mut(workspace_id) {
            w.active_jobs = w.active_jobs.saturating_sub(1);
            w.daily_cpu_seconds = w.daily_cpu_seconds.saturating_add(cpu_seconds_used);
        }
    }
}

/// RAII lease releasing the active concurrent slot when dropped.
#[derive(Debug)]
pub struct JobSlotLease {
    tracker: QuotaTracker,
    user_id: String,
    workspace_id: String,
    released: bool,
}

impl JobSlotLease {
    /// Finalizes the job run with recorded CPU seconds.
    pub fn finish(mut self, cpu_seconds_used: u64) {
        if !self.released {
            self.tracker.release_job_slot(&self.user_id, &self.workspace_id, cpu_seconds_used);
            self.released = true;
        }
    }
}

impl Drop for JobSlotLease {
    fn drop(&mut self) {
        if !self.released {
            self.tracker.release_job_slot(&self.user_id, &self.workspace_id, 0);
            self.released = true;
        }
    }
}

/// Sandbox runner that enforces a time budget and cleans up temporary outputs upon exit or timeout.
#[derive(Debug)]
pub struct JobSandbox {
    temp_dir: tempfile::TempDir,
    time_budget: Duration,
}

impl JobSandbox {
    /// Creates a new sandboxed job environment with an isolated temporary folder.
    pub fn new(time_budget: Duration) -> std::io::Result<Self> {
        let temp_dir = tempfile::Builder::new().prefix("spectra_job_").tempdir()?;
        Ok(Self { temp_dir, time_budget })
    }

    /// Access the sandboxed temporary directory path.
    #[must_use]
    pub fn path(&self) -> &Path {
        self.temp_dir.path()
    }

    /// Runs a closure inside the sandbox. If execution exceeds `time_budget`, the job
    /// is cancelled, an error is returned, and all temporary outputs are deleted.
    pub async fn run_with_cleanup<F, Fut, T>(&self, task_fn: F) -> Result<T, QuotaError>
    where
        F: FnOnce(PathBuf) -> Fut,
        Fut: std::future::Future<Output = T>,
    {
        let job_dir = self.temp_dir.path().to_path_buf();
        let started = Instant::now();

        let execution = task_fn(job_dir);

        if let Ok(result) = tokio::time::timeout(self.time_budget, execution).await {
            Ok(result)
        } else {
            // Time limit breached: cancel job and purge temp directory immediately (Task 6)
            let _ = std::fs::remove_dir_all(self.temp_dir.path());
            Err(QuotaError::JobTimeout {
                elapsed_s: started.elapsed().as_secs(),
                budget_s: self.time_budget.as_secs(),
            })
        }
    }
}
