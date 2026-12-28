//! 2D parameter sensitivity heatmap computation for optimization sweeps.

use serde_json::json;
use spectra_db::optimization::OptimizationTrial;

/// Computes 2D heatmap matrix if two distinct parameters vary across trials.
pub(crate) fn compute_sensitivity_matrix(trials: &[OptimizationTrial]) -> Option<serde_json::Value> {
    if trials.is_empty() {
        return None;
    }
    // Find parameters that vary
    let first_params = trials[0].params.as_object()?;
    let mut param_names = Vec::new();
    for key in first_params.keys() {
        let mut distinct = std::collections::HashSet::new();
        for t in trials {
            if let Some(v) = t.params.get(key) {
                distinct.insert(v.to_string());
            }
        }
        if distinct.len() > 1 {
            param_names.push(key.clone());
        }
    }

    if param_names.len() < 2 {
        return None;
    }

    let axis_x = &param_names[0];
    let axis_y = &param_names[1];

    let mut vals_x: Vec<f64> = trials.iter().filter_map(|t| t.params.get(axis_x)?.as_f64()).collect();
    vals_x.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    vals_x.dedup();

    let mut vals_y: Vec<f64> = trials.iter().filter_map(|t| t.params.get(axis_y)?.as_f64()).collect();
    vals_y.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    vals_y.dedup();

    let mut matrix = vec![vec![None::<f64>; vals_x.len()]; vals_y.len()];

    for t in trials {
        if let (Some(x_val), Some(y_val)) = (
            t.params.get(axis_x).and_then(serde_json::Value::as_f64),
            t.params.get(axis_y).and_then(serde_json::Value::as_f64),
        ) {
            if let (Some(ix), Some(iy)) = (
                vals_x.iter().position(|&v| (v - x_val).abs() < 1e-9),
                vals_y.iter().position(|&v| (v - y_val).abs() < 1e-9),
            ) {
                matrix[iy][ix] = Some(t.objective_value);
            }
        }
    }

    Some(json!({
        "axis_x": axis_x,
        "values_x": vals_x,
        "axis_y": axis_y,
        "values_y": vals_y,
        "matrix": matrix,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    fn mk_trial(trial_num: i32, params: serde_json::Value, objective_value: f64) -> OptimizationTrial {
        OptimizationTrial {
            id: Uuid::nil(),
            sweep_id: Uuid::nil(),
            trial_num,
            params,
            metrics: json!({}),
            objective_value,
            returns_mean: None,
            returns_vol: None,
            created_at: chrono::Utc::now(),
        }
    }

    #[test]
    fn empty_and_single_axis_return_none() {
        assert!(compute_sensitivity_matrix(&[]).is_none());
        let single = vec![
            mk_trial(1, json!({"fast": 5, "slow": 20}), 1.0),
            mk_trial(2, json!({"fast": 10, "slow": 20}), 1.5),
        ];
        assert!(compute_sensitivity_matrix(&single).is_none());
    }

    #[test]
    fn two_varying_params_build_sorted_matrix() {
        let trials = vec![
            mk_trial(1, json!({"fast": 10, "slow": 30}), 2.0),
            mk_trial(2, json!({"fast": 5, "slow": 20}), 1.0),
            mk_trial(3, json!({"fast": 10, "slow": 20}), 1.5),
            mk_trial(4, json!({"fast": 5, "slow": 30}), 1.2),
        ];
        let out = compute_sensitivity_matrix(&trials).expect("2D matrix should be produced");
        assert_eq!(out["values_x"], json!([5.0, 10.0]));
        assert_eq!(out["values_y"], json!([20.0, 30.0]));
        assert_eq!(out["matrix"], json!([[1.0, 1.5], [1.2, 2.0]]));
    }
}
