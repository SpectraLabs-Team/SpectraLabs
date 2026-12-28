//! Input validation helpers for [`crate::pg`].

use spectra_engine::config_fingerprint;

use crate::pg::{PgRegistryError, StoredArtifact};
use crate::registry::{config_to_json, metrics_to_json, params_to_json, RunInput};

pub(super) fn validate_run_input(input: &RunInput) -> Result<(), PgRegistryError> {
    if input.kind.trim().is_empty() || input.strategy.trim().is_empty() {
        return Err(PgRegistryError::Invalid("run kind and strategy must not be empty".into()));
    }
    for (name, hash) in [
        ("dataset bars", input.run.dataset_sha256.as_str()),
        ("strategy source", input.strategy_sha256.as_str()),
        ("configuration", input.run.config_sha256.as_str()),
        ("result", input.run.result_sha256.as_str()),
    ] {
        if hash.len() != 64
            || !hash.bytes().all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase())
        {
            return Err(PgRegistryError::Invalid(format!(
                "{name} fingerprint must be 64 lowercase hex characters"
            )));
        }
    }
    if config_fingerprint(&input.config) != input.run.config_sha256 {
        return Err(PgRegistryError::Invalid(
            "configuration fingerprint does not match the supplied config".into(),
        ));
    }
    if input.returns.iter().any(|value| !value.is_finite()) {
        return Err(PgRegistryError::Invalid("run returns must all be finite".into()));
    }
    metrics_to_json(&input.metrics)?;
    config_to_json(&input.config)?;
    params_to_json(&input.params)?;
    Ok(())
}

pub(super) fn validate_stored_artifact(artifact: &StoredArtifact) -> Result<(), PgRegistryError> {
    if artifact.kind.trim().is_empty() || artifact.uri.trim().is_empty() {
        return Err(PgRegistryError::Invalid("artifact kind and URI must not be empty".into()));
    }
    if artifact.sha256.len() != 64
        || !artifact.sha256.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
    {
        return Err(PgRegistryError::Invalid("artifact SHA-256 must be 64 lowercase hex characters".into()));
    }
    i64::try_from(artifact.size_bytes)
        .map_err(|_| PgRegistryError::Invalid("artifact is too large".into()))?;
    Ok(())
}
