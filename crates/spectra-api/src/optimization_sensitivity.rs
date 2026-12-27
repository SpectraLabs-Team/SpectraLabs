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
