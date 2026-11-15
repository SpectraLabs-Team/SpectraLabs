//! Compute Quotas, Spend Caps, and Job Sandbox Tests (M32 Tasks 6, 7, 8).

use chrono::{Duration as ChronoDuration, Utc};
use spectra_api::quotas::{JobSandbox, QuotaError, QuotaTracker, SpendCapStatus};
use std::fs;
use std::time::Duration;

#[test]
fn test_spend_cap_alerts_and_hard_stop() {
    let tracker = QuotaTracker::new();
    let workspace_id = "ws_billing_123";

    // Set $100 cap (10,000 cents)
    tracker.set_spend_cap(workspace_id, 10_000);

    // 1. Spend $50 (50%) -> Normal
    let st1 = tracker.record_spend(workspace_id, 5_000);
    assert_eq!(st1, SpendCapStatus::Normal);

    // 2. Spend another $32 ($82 total = 82%) -> 80% Warning Alert fires (Task 7)
    let st2 = tracker.record_spend(workspace_id, 3_200);
    match st2 {
        SpendCapStatus::Warning80Percent { current_spend_cents, cap_cents } => {
            assert_eq!(current_spend_cents, 8_200);
            assert_eq!(cap_cents, 10_000);
        }
        other => panic!("Expected Warning80Percent, got {other:?}"),
    }

    // 3. Spend another $20 ($102 total = 102%) -> 100% Hard Stop (Task 7)
    let st3 = tracker.record_spend(workspace_id, 2_000);
    match st3 {
        SpendCapStatus::Exceeded { current_spend_cents, cap_cents } => {
            assert_eq!(current_spend_cents, 10_200);
            assert_eq!(cap_cents, 10_000);
        }
        other => panic!("Expected Exceeded, got {other:?}"),
    }

    // Attempting to acquire job slot when spend cap is exceeded must be refused immediately
    let established_user_created = Utc::now() - ChronoDuration::days(30);
    let res = tracker.acquire_job_slot("user_1", workspace_id, established_user_created);
    match res {
        Err(QuotaError::SpendCapExceeded { current_spend_cents, cap_cents }) => {
            assert_eq!(current_spend_cents, 10_200);
            assert_eq!(cap_cents, 10_000);
        }
        other => panic!("Expected QuotaError::SpendCapExceeded, got {other:?}"),
    }
}

#[test]
fn test_new_account_tighter_limits() {
    let tracker = QuotaTracker::new();
    let workspace_id = "ws_new_accounts";

    // Account created 2 days ago (< 7 days: NewAccount tier)
    let new_user_created = Utc::now() - ChronoDuration::days(2);
    let user_id = "user_newbie";

    // First job succeeds (NewAccount max_concurrent_jobs = 1)
    let lease1 = tracker
        .acquire_job_slot(user_id, workspace_id, new_user_created)
        .expect("First job should succeed for new account");

    // Second concurrent job fails with ConcurrentJobsExceeded limit = 1
    let lease2_err = tracker.acquire_job_slot(user_id, workspace_id, new_user_created);
    match lease2_err {
        Err(QuotaError::ConcurrentJobsExceeded { active, limit, .. }) => {
            assert_eq!(active, 1);
            assert_eq!(limit, 1, "New account must have max_concurrent_jobs = 1");
        }
        other => panic!("Expected ConcurrentJobsExceeded, got {other:?}"),
    }

    // Drop first lease to release capacity
    drop(lease1);

    // After release, job slot can be acquired again
    let lease3 = tracker
        .acquire_job_slot(user_id, workspace_id, new_user_created)
        .expect("Should be able to acquire after lease release");
    drop(lease3);
}

#[test]
fn test_established_account_standard_limits() {
    let tracker = QuotaTracker::new();
    let workspace_id = "ws_established";

    // Account created 30 days ago (>= 7 days: Standard tier)
    let established_created = Utc::now() - ChronoDuration::days(30);
    let user_id = "user_pro";

    // Standard account allows up to 4 concurrent jobs
    let lease1 = tracker.acquire_job_slot(user_id, workspace_id, established_created).unwrap();
    let lease2 = tracker.acquire_job_slot(user_id, workspace_id, established_created).unwrap();
    let lease3 = tracker.acquire_job_slot(user_id, workspace_id, established_created).unwrap();
    let lease4 = tracker.acquire_job_slot(user_id, workspace_id, established_created).unwrap();

    // 5th concurrent job fails with limit = 4
    let lease5_err = tracker.acquire_job_slot(user_id, workspace_id, established_created);
    match lease5_err {
        Err(QuotaError::ConcurrentJobsExceeded { active, limit, .. }) => {
            assert_eq!(active, 4);
            assert_eq!(limit, 4, "Established account must have max_concurrent_jobs = 4");
        }
        other => panic!("Expected ConcurrentJobsExceeded, got {other:?}"),
    }

    drop((lease1, lease2, lease3, lease4));
}

#[tokio::test]
async fn test_job_sandbox_timeout_and_temp_cleanup() {
    let sandbox = JobSandbox::new(Duration::from_millis(50)).expect("create sandbox");
    let sandbox_path = sandbox.path().to_path_buf();

    // Job that creates temp files and overruns time budget
    let result = sandbox
        .run_with_cleanup(|dir| async move {
            let temp_file = dir.join("output_chunk_1.parquet");
            fs::write(&temp_file, b"temporary data bytes").unwrap();
            assert!(temp_file.exists());

            // Deliberately sleep longer than the 50ms budget
            tokio::time::sleep(Duration::from_millis(150)).await;
            "finished"
        })
        .await;

    // Must return JobTimeout error
    match result {
        Err(QuotaError::JobTimeout { .. }) => {}
        other => panic!("Expected JobTimeout error, got {other:?}"),
    }

    // Verify temp files are gone after the test run (Task 6)
    assert!(
        !sandbox_path.exists() || fs::read_dir(&sandbox_path).map_or(true, |mut d| d.next().is_none()),
        "Temporary output files must be purged after job timeout"
    );
}

#[tokio::test]
async fn test_job_sandbox_normal_completion() {
    let sandbox = JobSandbox::new(Duration::from_millis(500)).expect("create sandbox");

    let result = sandbox
        .run_with_cleanup(|dir| async move {
            let temp_file = dir.join("metrics.json");
            fs::write(&temp_file, b"{\"sharpe\": 1.85}").unwrap();
            "success"
        })
        .await;

    assert_eq!(result.unwrap(), "success");
}
