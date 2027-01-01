//! M41: Scheduled EOD formula scanner daemon and automated screen alert evaluator.
//!
//! Evaluates market formulas, screen entries, and price thresholds against daily closing bars
//! using the WASM sandbox (`WasmSandbox::evaluate_sandboxed_formula`). On satisfaction, generates
//! deterministic deduplication keys and enqueues alerts to In-App and Telegram notification channels.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use spectra_core::Bar;
use spectra_db::alerts::{self, AlertKind, Channel, NewAlert, NewAlertRule};
use spectra_db::PgPool;
use std::collections::HashMap;
use tracing::{error, info};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::sandbox::WasmSandbox;

/// Result of a dry-run test of an alert rule against historical bars.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct DryRunResult {
    pub satisfied: bool,
    pub trigger_value: Option<f64>,
    pub latest_price: Option<f64>,
    pub message: String,
    pub evaluated_bars_count: usize,
}

/// Evaluates a rule against a slice of bars in a dry-run simulation.
pub fn dry_run_rule(
    rule: &NewAlertRule,
    bars: &[Bar],
    sandbox: &WasmSandbox,
) -> Result<DryRunResult, String> {
    if bars.is_empty() {
        return Ok(DryRunResult {
            satisfied: false,
            trigger_value: None,
            latest_price: None,
            message: "No historical bars provided for dry run.".to_string(),
            evaluated_bars_count: 0,
        });
    }

    let latest_bar = &bars[bars.len() - 1];
    let latest_close = latest_bar.close.to_f64();

    match rule.condition_type.as_str() {
        "formula" => {
            let formula = rule
                .formula
                .as_deref()
                .ok_or_else(|| "Formula expression is required for formula alerts.".to_string())?;

            if sandbox.is_kill_switch_active() {
                return Err("Formula execution disabled by platform kill switch.".to_string());
            }

            let results = sandbox
                .evaluate_sandboxed_formula(formula, bars, spectra_research::DEFAULT_FORMULA_STEPS)
                .map_err(|e| format!("Formula error: {e}"))?;

            let latest_res = results.last().and_then(|&opt| opt);
            let satisfied = latest_res.is_some_and(|v| v > 0.0);
            let val = latest_res.unwrap_or(0.0);

            Ok(DryRunResult {
                satisfied,
                trigger_value: latest_res,
                latest_price: Some(latest_close),
                message: if satisfied {
                    format!("Formula satisfied: expression evaluated to {val:.4} (> 0.0) at latest bar.")
                } else {
                    format!("Formula not satisfied: latest bar value is {val:.4} (<= 0.0).")
                },
                evaluated_bars_count: bars.len(),
            })
        }
        "price_above" => {
            let target =
                rule.target_price.ok_or_else(|| "target_price is required for price_above.".to_string())?;
            let satisfied = latest_close >= target;
            Ok(DryRunResult {
                satisfied,
                trigger_value: Some(latest_close),
                latest_price: Some(latest_close),
                message: if satisfied {
                    format!("Price {latest_close:.2} is above or equal to target {target:.2}.")
                } else {
                    format!("Price {latest_close:.2} is below target {target:.2}.")
                },
                evaluated_bars_count: bars.len(),
            })
        }
        "price_below" => {
            let target =
                rule.target_price.ok_or_else(|| "target_price is required for price_below.".to_string())?;
            let satisfied = latest_close <= target;
            Ok(DryRunResult {
                satisfied,
                trigger_value: Some(latest_close),
                latest_price: Some(latest_close),
                message: if satisfied {
                    format!("Price {latest_close:.2} is below or equal to target {target:.2}.")
                } else {
                    format!("Price {latest_close:.2} is above target {target:.2}.")
                },
                evaluated_bars_count: bars.len(),
            })
        }
        "percent_move" => {
            let baseline = rule
                .baseline_price
                .ok_or_else(|| "baseline_price is required for percent_move.".to_string())?;
            let threshold = rule
                .pct_threshold
                .ok_or_else(|| "pct_threshold is required for percent_move.".to_string())?;
            if baseline <= 0.0 {
                return Err("baseline_price must be greater than zero.".to_string());
            }
            let pct_move = (latest_close - baseline) / baseline;
            let satisfied = pct_move.abs() >= threshold;
            Ok(DryRunResult {
                satisfied,
                trigger_value: Some(pct_move),
                latest_price: Some(latest_close),
                message: if satisfied {
                    format!(
                        "Price moved by {:.2}% from baseline {:.2} (threshold: {:.2}%).",
                        pct_move * 100.0,
                        baseline,
                        threshold * 100.0
                    )
                } else {
                    format!(
                        "Price move of {:.2}% from baseline {:.2} does not reach threshold {:.2}%.",
                        pct_move * 100.0,
                        baseline,
                        threshold * 100.0
                    )
                },
                evaluated_bars_count: bars.len(),
            })
        }
        "screen" => Ok(DryRunResult {
            satisfied: false,
            trigger_value: None,
            latest_price: Some(latest_close),
            message: "Screen alert dry run requires running screener evaluation.".to_string(),
            evaluated_bars_count: bars.len(),
        }),
        other => Err(format!("Unknown alert condition type: '{other}'")),
    }
}

/// Evaluates active alert rules against current market bars and screener states.
/// Enqueues generated alerts to DB and updates rule trigger status.
pub async fn evaluate_eod_alerts(
    pool: &PgPool,
    sandbox: &WasmSandbox,
    market_bars: &HashMap<String, Vec<Bar>>,
    as_of: DateTime<Utc>,
) -> Result<Vec<Uuid>, spectra_db::Error> {
    let rules = alerts::list_active_alert_rules(pool).await?;
    run_alert_rules(pool, sandbox, market_bars, as_of, rules).await
}

/// Evaluate only a single workspace's active rules (user-triggered scan-now). This
/// prevents one workspace from evaluating or firing another workspace's alerts (D-003).
pub async fn evaluate_eod_alerts_for_workspace(
    pool: &PgPool,
    sandbox: &WasmSandbox,
    market_bars: &HashMap<String, Vec<Bar>>,
    as_of: DateTime<Utc>,
    workspace_id: Uuid,
) -> Result<Vec<Uuid>, spectra_db::Error> {
    let rules = alerts::list_active_alert_rules_for_workspace(pool, workspace_id).await?;
    run_alert_rules(pool, sandbox, market_bars, as_of, rules).await
}

/// Shared evaluation loop over an already-selected set of rules.
async fn run_alert_rules(
    pool: &PgPool,
    sandbox: &WasmSandbox,
    market_bars: &HashMap<String, Vec<Bar>>,
    as_of: DateTime<Utc>,
    rules: Vec<alerts::AlertRule>,
) -> Result<Vec<Uuid>, spectra_db::Error> {
    let mut triggered_ids = Vec::new();

    for rule in rules {
        // Enforce rate limiting if repeating
        if rule.frequency == "repeating" {
            if let Some(last_fired) = rule.last_triggered_at {
                if (as_of - last_fired).num_seconds() < rule.min_interval_seconds {
                    continue; // Suppressed by minimum interval
                }
            }
        }

        let mut satisfied = false;
        let mut trigger_val = 0.0;
        let mut alert_message = String::new();
        let sym_upper = rule.symbol.as_deref().unwrap_or("").to_uppercase();

        match rule.condition_type.as_str() {
            "formula" => {
                if let (Some(formula), Some(bars)) = (rule.formula.as_deref(), market_bars.get(&sym_upper)) {
                    if !sandbox.is_kill_switch_active() {
                        if let Ok(results) = sandbox.evaluate_sandboxed_formula(
                            formula,
                            bars,
                            spectra_research::DEFAULT_FORMULA_STEPS,
                        ) {
                            if let Some(Some(val)) = results.last() {
                                if *val > 0.0 {
                                    satisfied = true;
                                    trigger_val = *val;
                                    let close = bars.last().map_or(0.0, |b| b.close.to_f64());
                                    alert_message = format!("Formula '{}' triggered for {sym_upper} at price ₹{close:.2} (value: {val:.4})", formula);
                                }
                            }
                        }
                    }
                }
            }
            "price_above" => {
                if let (Some(target), Some(bars)) = (rule.target_price, market_bars.get(&sym_upper)) {
                    if let Some(last) = bars.last() {
                        let close = last.close.to_f64();
                        if close >= target {
                            satisfied = true;
                            trigger_val = close;
                            alert_message = format!(
                                "{sym_upper} closed at ₹{close:.2}, crossing above target ₹{target:.2}"
                            );
                        }
                    }
                }
            }
            "price_below" => {
                if let (Some(target), Some(bars)) = (rule.target_price, market_bars.get(&sym_upper)) {
                    if let Some(last) = bars.last() {
                        let close = last.close.to_f64();
                        if close <= target {
                            satisfied = true;
                            trigger_val = close;
                            alert_message = format!(
                                "{sym_upper} closed at ₹{close:.2}, crossing below target ₹{target:.2}"
                            );
                        }
                    }
                }
            }
            "percent_move" => {
                if let (Some(base), Some(threshold), Some(bars)) =
                    (rule.baseline_price, rule.pct_threshold, market_bars.get(&sym_upper))
                {
                    if base > 0.0 {
                        if let Some(last) = bars.last() {
                            let close = last.close.to_f64();
                            let move_pct = (close - base) / base;
                            if move_pct.abs() >= threshold {
                                satisfied = true;
                                trigger_val = move_pct;
                                alert_message = format!(
                                    "{sym_upper} moved by {:.2}% from baseline ₹{base:.2} to ₹{close:.2}",
                                    move_pct * 100.0
                                );
                            }
                        }
                    }
                }
            }
            "screen" => {
                if let Some(screen_id) = rule.screen_id {
                    let matching =
                        check_symbol_in_latest_screen_run(pool, screen_id, &sym_upper).await.unwrap_or(false);
                    if matching {
                        satisfied = true;
                        trigger_val = 1.0;
                        alert_message = format!("{sym_upper} entered saved screen list.");
                    }
                }
            }
            _ => {}
        }

        if satisfied {
            let date_str = as_of.format("%Y-%m-%d").to_string();
            let dedupe_key = format!("alert_eod:{}:{date_str}", rule.id);

            let kind = match rule.condition_type.as_str() {
                "formula" => AlertKind::FormulaAlert,
                "screen" => AlertKind::ScreenAlert,
                _ => AlertKind::PriceAlert,
            };

            let new_alert = NewAlert {
                user_id: rule.user_id,
                workspace_id: rule.workspace_id,
                kind,
                title: format!("Alert: {}", rule.name),
                body: alert_message.clone(),
                payload: json!({
                    "rule_id": rule.id,
                    "rule_name": rule.name,
                    "condition_type": rule.condition_type,
                    "symbol": sym_upper,
                    "trigger_value": trigger_val,
                    "as_of": as_of,
                }),
                dedupe_key,
            };

            // Enqueue alert to InApp and Telegram channels
            match alerts::enqueue(pool, &new_alert, &[Channel::InApp, Channel::Telegram]).await {
                Ok(Some(event_id)) => {
                    info!(
                        rule_id = %rule.id,
                        rule_name = %rule.name,
                        symbol = %sym_upper,
                        event_id = %event_id,
                        "EOD scanner triggered alert successfully"
                    );
                    let once_only = rule.frequency == "once_only";
                    let _ = alerts::record_rule_trigger(pool, rule.id, as_of, once_only).await;
                    triggered_ids.push(rule.id);
                }
                Ok(None) => {
                    // Deduplicated; already fired for this date
                }
                Err(e) => {
                    error!(rule_id = %rule.id, error = %e, "Failed to enqueue EOD scanner alert");
                }
            }
        }
    }

    Ok(triggered_ids)
}

/// Checks whether a symbol appears in the latest screen run results for a screen.
async fn check_symbol_in_latest_screen_run(
    pool: &PgPool,
    screen_id: Uuid,
    symbol: &str,
) -> Result<bool, sqlx::Error> {
    let row: Option<(serde_json::Value,)> = sqlx::query_as(
        r"
        SELECT results
        FROM screen_runs
        WHERE screen_id = $1
        ORDER BY created_at DESC
        LIMIT 1
        ",
    )
    .bind(screen_id)
    .fetch_optional(pool)
    .await?;

    let Some((results,)) = row else {
        return Ok(false);
    };

    if let Some(arr) = results.as_array() {
        for item in arr {
            if let Some(s) = item.get("symbol").and_then(|v| v.as_str()) {
                if s.eq_ignore_ascii_case(symbol) {
                    return Ok(true);
                }
            }
        }
    }

    Ok(false)
}
