//! Endpoint policy for market-data provider base URLs (security fix D-001).
//!
//! A provider configuration's `settings.base_url` is workspace-controlled, and the
//! connectors attach brokerage API credentials (e.g. `APCA-API-KEY-ID` /
//! `APCA-API-SECRET-KEY`) to every request they send to it. Without validation a user
//! can point `base_url` at an arbitrary host and have the stored credentials forwarded
//! there (credential exfiltration / SSRF).
//!
//! This module enforces, for every *custom* base URL:
//!   1. an `https` scheme and a host within the provider's own domain allowlist
//!      (a structural check — [`validate_base_url`]), applied at config-upsert time; and
//!   2. additionally, on the job path, DNS resolution with every resolved address
//!      checked against private/reserved/metadata ranges via [`crate::ssrf`]
//!      ([`validate_endpoint`]) — defence in depth against DNS rebinding and against
//!      configurations created before this control existed.
//!
//! The provider's own default endpoint constant is trusted and is not re-validated.

use crate::ssrf;

/// Host suffixes a custom `base_url` may use, per provider. `None` means the provider
/// accepts no custom endpoint at all (e.g. the `fake` connector does no network I/O).
fn allowed_suffixes(provider: &str) -> Option<&'static [&'static str]> {
    match provider {
        "alpaca" => Some(&[".alpaca.markets"]),
        "binance" => Some(&[".binance.com", ".binance.us", ".binance.vision"]),
        "yahoo" => Some(&[".finance.yahoo.com", ".yahooapis.com"]),
        _ => None,
    }
}

/// Structural validation of a user-supplied `base_url` for a known network provider:
/// requires `https` and a host within the provider's domain allowlist. This is a string
/// check only; see [`validate_endpoint`] for the DNS/IP checks used on the job path.
pub fn validate_base_url(provider: &str, base_url: &str) -> Result<(), String> {
    let url = reqwest::Url::parse(base_url).map_err(|e| format!("invalid base_url: {e}"))?;
    if url.scheme() != "https" {
        return Err("base_url must use https".to_string());
    }
    let host = url
        .host_str()
        .ok_or_else(|| "base_url must include a host".to_string())?
        .trim_end_matches('.')
        .to_ascii_lowercase();
    match allowed_suffixes(provider) {
        Some(suffixes) => {
            let ok = suffixes.iter().any(|suffix| {
                let bare = suffix.trim_start_matches('.');
                host == bare || host.ends_with(suffix)
            });
            if ok {
                Ok(())
            } else {
                Err(format!("base_url host '{host}' is not an allowed {provider} endpoint"))
            }
        }
        None => Err(format!("provider '{provider}' does not accept a custom base_url")),
    }
}

/// Full validation for the job path: the structural allowlist check plus DNS resolution
/// with every resolved IP verified against private/reserved/metadata ranges. Credentials
/// must never be sent to an endpoint that fails this check.
pub async fn validate_endpoint(provider: &str, base_url: &str) -> Result<(), String> {
    validate_base_url(provider, base_url)?;
    ssrf::validate_and_resolve_url(base_url)
        .await
        .map_err(|e| format!("destination rejected by SSRF policy: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_provider_default_hosts() {
        assert!(validate_base_url("alpaca", "https://data.alpaca.markets/v2").is_ok());
        assert!(validate_base_url("alpaca", "https://paper-api.alpaca.markets").is_ok());
        assert!(validate_base_url("binance", "https://api.binance.com").is_ok());
        assert!(validate_base_url("binance", "https://fapi.binance.com").is_ok());
        assert!(validate_base_url("yahoo", "https://query1.finance.yahoo.com").is_ok());
    }

    #[test]
    fn rejects_foreign_host() {
        assert!(validate_base_url("alpaca", "https://evil.example.com").is_err());
        assert!(validate_base_url("binance", "https://attacker.test/api").is_err());
        // look-alike suffix must not match
        assert!(validate_base_url("alpaca", "https://alpaca.markets.evil.com").is_err());
    }

    #[test]
    fn rejects_non_https_and_loopback_host() {
        assert!(validate_base_url("alpaca", "http://data.alpaca.markets").is_err());
        assert!(validate_base_url("alpaca", "http://127.0.0.1:8080").is_err());
        assert!(validate_base_url("alpaca", "https://127.0.0.1").is_err());
    }

    #[test]
    fn provider_without_custom_endpoint_is_rejected() {
        assert!(validate_base_url("fake", "https://anything.example.com").is_err());
    }
}
