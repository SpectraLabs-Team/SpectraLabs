//! M27: the alerts the engine raises (risk breaches, finished backtests, paper trading),
//! queued for delivery through `spectra_db::alerts`. Queuing never fails the request or job
//! that raised the alert: a database error is logged and the alert is dropped.

use serde_json::{json, Value};
use spectra_db::alerts::{self, AlertKind, NewAlert};
use spectra_db::PgPool;
use tracing::warn;
use uuid::Uuid;

/// What became of a raised alert.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Raised {
    /// Recorded and queued on these channels.
    Queued(Vec<alerts::Channel>),
    /// An alert with the same dedupe key was already recorded; nothing was queued again.
    Duplicate,
    /// The user has no channel on, or email is suppressed and no other channel is on.
    Off,
    /// A database error; logged, and the alert is dropped.
    Failed,
}

async fn raise(pool: &PgPool, alert: NewAlert) -> Raised {
    let kind = alert.kind.as_str();
    // Alerts are off by default until the user opts in to a channel (M27 decision 3).
    let mut channels = match alerts::enabled_channels(pool, alert.user_id).await {
        Ok(c) => c,
        Err(e) => {
            warn!(kind, user_id = %alert.user_id, "failed to check alert preferences: {e}");
            return Raised::Failed;
        }
    };
    if channels.is_empty() {
        return Raised::Off;
    }
    // Hard bounce / spam complaint suppression (M27 task 5):
    if channels.contains(&alerts::Channel::Email) {
        let email: Option<String> = sqlx::query_scalar("SELECT email FROM users WHERE id = $1")
            .bind(alert.user_id)
            .fetch_optional(pool)
            .await
            .unwrap_or(None);
        if let Some(ref em) = email {
            if alerts::is_email_suppressed(pool, em).await.unwrap_or(false) {
                channels.retain(|c| *c != alerts::Channel::Email);
            }
        }
    }
    if channels.is_empty() {
        return Raised::Off;
    }
    let prefs = alerts::get_preferences(pool, alert.user_id).await.ok();
    let next_attempt_at = if let Some(ref p) = prefs {
        alerts::compute_next_attempt_at(alert.kind, p, chrono::Utc::now())
    } else {
        chrono::Utc::now()
    };
    match alerts::enqueue_at(pool, &alert, &channels, next_attempt_at).await {
        Ok(Some(_)) => Raised::Queued(channels),
        Ok(None) => Raised::Duplicate,
        Err(e) => {
            warn!(kind, user_id = %alert.user_id, "alert not queued: {e}");
            Raised::Failed
        }
    }
}

fn pct(v: &Value) -> Option<String> {
    v.as_f64().filter(|x| x.is_finite()).map(|x| format!("{:.2}%", x * 100.0))
}

/// A pre-trade check rejected or reduced an order. Sent at once (M27 decision 4).
pub async fn risk_breach(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Uuid,
    decision_id: Option<Uuid>,
    symbol: &str,
    side: &str,
    verdict: &str,
    reasons: &[String],
) {
    let title = format!("Risk check {verdict} a {side} order for {symbol}");
    let body = if reasons.is_empty() {
        format!("The pre-trade risk check {verdict} the order.")
    } else {
        format!("The pre-trade risk check {verdict} the order:\n- {}", reasons.join("\n- "))
    };
    let key = decision_id.unwrap_or_else(spectra_db::new_id);
    raise(
        pool,
        NewAlert {
            user_id,
            workspace_id: Some(workspace_id),
            kind: AlertKind::RiskBreach,
            title,
            body,
            payload: json!({
                "decision_id": decision_id,
                "symbol": symbol,
                "side": side,
                "verdict": verdict,
                "reasons": reasons,
            }),
            dedupe_key: format!("risk:{key}"),
        },
    )
    .await;
}

/// A backtest job finished and its run was recorded.
pub async fn backtest_finished(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Uuid,
    job_id: Uuid,
    run_id: Uuid,
    strategy: &str,
    summary: &Value,
) {
    let metrics = &summary["metrics"];
    let mut lines = Vec::new();
    if let Some(r) = pct(&metrics["total_return"]) {
        lines.push(format!("Total return: {r}"));
    }
    if let Some(s) = metrics["sharpe"].as_f64().filter(|x| x.is_finite()) {
        lines.push(format!("Sharpe: {s:.2}"));
    }
    if let Some(d) = pct(&metrics["max_drawdown"]) {
        lines.push(format!("Max drawdown: {d}"));
    }
    let body = if lines.is_empty() {
        "The run is recorded; open it for the results.".to_string()
    } else {
        lines.join("\n")
    };
    raise(
        pool,
        NewAlert {
            user_id,
            workspace_id: Some(workspace_id),
            kind: AlertKind::BacktestFinished,
            title: format!("Backtest finished: {strategy}"),
            body,
            payload: json!({
                "job_id": job_id,
                "run_id": run_id,
                "strategy": strategy,
                "metrics": metrics,
            }),
            dedupe_key: format!("backtest:{job_id}"),
        },
    )
    .await;
}

/// A paper order was filled.
pub async fn paper_fill(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Uuid,
    order_id: Uuid,
    symbol: &str,
    side: &str,
    qty: f64,
    price: f64,
) {
    let title = format!("Paper order filled: {side} {qty} {symbol} @ ${price:.2}");
    let body = format!("Paper order {order_id} filled for {qty} shares of {symbol} at ${price:.2}.");
    raise(
        pool,
        NewAlert {
            user_id,
            workspace_id: Some(workspace_id),
            kind: AlertKind::PaperFill,
            title,
            body,
            payload: json!({
                "order_id": order_id,
                "symbol": symbol,
                "side": side,
                "qty": qty,
                "price": price,
            }),
            dedupe_key: format!("paper:fill:{order_id}"),
        },
    )
    .await;
}

/// A paper order was rejected.
pub async fn paper_rejection(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Uuid,
    order_id: Option<Uuid>,
    symbol: &str,
    side: &str,
    reason: &str,
) {
    let title = format!("Paper order rejected: {side} {symbol}");
    let body = format!("Paper order for {symbol} was rejected: {reason}");
    let key = order_id.unwrap_or_else(spectra_db::new_id);
    raise(
        pool,
        NewAlert {
            user_id,
            workspace_id: Some(workspace_id),
            kind: AlertKind::PaperRejection,
            title,
            body,
            payload: json!({
                "order_id": order_id,
                "symbol": symbol,
                "side": side,
                "reason": reason,
            }),
            dedupe_key: format!("paper:rej:{key}"),
        },
    )
    .await;
}

/// A paper trading run or strategy step finished (M27 task 9).
pub async fn paper_run_finished(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Uuid,
    strategy_id: Uuid,
    strategy_name: &str,
    orders_count: usize,
    fills_count: usize,
    final_equity: f64,
) {
    let title = format!("Paper run completed: {strategy_name}");
    let body = format!(
        "Paper strategy run for {strategy_name} completed.\nOrders: {orders_count}, Fills: {fills_count}, Equity: ${final_equity:.2}"
    );
    let key = spectra_db::new_id();
    raise(
        pool,
        NewAlert {
            user_id,
            workspace_id: Some(workspace_id),
            kind: AlertKind::PaperRunFinished,
            title,
            body,
            payload: json!({
                "strategy_id": strategy_id,
                "strategy_name": strategy_name,
                "orders_count": orders_count,
                "fills_count": fills_count,
                "final_equity": final_equity,
            }),
            dedupe_key: format!("paper:run:{key}"),
        },
    )
    .await;
}

/// A workspace has reached its monthly spend cap (M27 task 12).
pub async fn spend_cap_reached(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Uuid,
    current_spend_cents: i64,
    cap_cents: i64,
) {
    let title = format!(
        "Monthly spend cap reached: ${:.2} / ${:.2}",
        current_spend_cents as f64 / 100.0,
        cap_cents as f64 / 100.0
    );
    let body = format!(
        "Workspace monthly spend cap reached (${:.2} / ${:.2}). Deliveries and new jobs are suspended until the next billing cycle.",
        current_spend_cents as f64 / 100.0,
        cap_cents as f64 / 100.0
    );
    let month_str = chrono::Utc::now().format("%Y-%m").to_string();
    let key = format!("spend_cap:{workspace_id}:{month_str}");
    raise(
        pool,
        NewAlert {
            user_id,
            workspace_id: Some(workspace_id),
            kind: AlertKind::RiskBreach,
            title,
            body,
            payload: json!({
                "workspace_id": workspace_id,
                "current_spend_cents": current_spend_cents,
                "cap_cents": cap_cents,
            }),
            dedupe_key: key,
        },
    )
    .await;
}

/// A risk limit's usage passed 80% (`severity` "warning") or 100% ("breach") of the limit (M8
/// Task 11). A breach is a [`AlertKind::RiskBreach`] and is sent at once; a warning waits out quiet
/// hours. One alert per limit, severity and UTC day, however often the usage is checked.
pub async fn risk_limit(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Uuid,
    strategy_id: Option<Uuid>,
    metric: &str,
    severity: &str,
    current_value: f64,
    limit_value: f64,
    utilization_pct: f64,
    message: &str,
) -> Raised {
    let breach = severity == "breach";
    let (kind, title) = if breach {
        (AlertKind::RiskBreach, format!("Risk limit breached: {metric}"))
    } else {
        (AlertKind::RiskLimitWarning, format!("Risk limit at {utilization_pct:.0}%: {metric}"))
    };
    let scope = strategy_id.map_or_else(|| "workspace".to_string(), |s| s.to_string());
    let day = chrono::Utc::now().format("%Y-%m-%d");
    raise(
        pool,
        NewAlert {
            user_id,
            workspace_id: Some(workspace_id),
            kind,
            title,
            body: format!("{message}\nCurrent value: {current_value:.4}\nLimit: {limit_value:.4}"),
            payload: json!({
                "strategy_id": strategy_id,
                "metric": metric,
                "severity": severity,
                "current_value": current_value,
                "limit_value": limit_value,
                "utilization_pct": utilization_pct,
            }),
            dedupe_key: format!("risk_limit:{workspace_id}:{scope}:{metric}:{severity}:{day}"),
        },
    )
    .await
}

/// A saved backtest-to-paper gap report is in Breach (M10 Task 1). `fingerprint` names the
/// compared pair and its result, so analysing the same pair again raises nothing new.
pub async fn gap_breach(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Uuid,
    report_id: Uuid,
    strategy_id: Uuid,
    backtest_run_id: Option<Uuid>,
    reasons: &[String],
    fingerprint: &str,
) -> Raised {
    let body = if reasons.is_empty() {
        "The paper run's gap to its backtest is in Breach.".to_string()
    } else {
        format!("The paper run's gap to its backtest is in Breach:\n- {}", reasons.join("\n- "))
    };
    raise(
        pool,
        NewAlert {
            user_id,
            workspace_id: Some(workspace_id),
            kind: AlertKind::GapBreach,
            title: "Backtest-to-paper gap breach".to_string(),
            body,
            payload: json!({
                "report_id": report_id,
                "strategy_id": strategy_id,
                "backtest_run_id": backtest_run_id,
                "reasons": reasons,
            }),
            dedupe_key: format!("gap_breach:{fingerprint}"),
        },
    )
    .await
}

/// A workspace's digest of backtest-to-paper gap warnings (M10 Task 2). `dedupe_key` names the
/// period, so each period's digest is sent once.
pub async fn gap_digest(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Uuid,
    title: String,
    body: String,
    payload: Value,
    dedupe_key: String,
) -> Raised {
    raise(
        pool,
        NewAlert {
            user_id,
            workspace_id: Some(workspace_id),
            kind: AlertKind::GapDigest,
            title,
            body,
            payload,
            dedupe_key,
        },
    )
    .await
}
