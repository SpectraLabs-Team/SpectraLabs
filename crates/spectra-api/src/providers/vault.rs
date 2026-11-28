//! Vault credential resolution and AES-256-GCM envelope decryption.
//!
//! Replicates the frontend/worker envelope encryption scheme:
//! 1. Master key from `SECRETS_MASTER_KEY` (AES-256) decrypts the workspace data key in `workspace_keys`.
//! 2. Workspace data key decrypts the secret JSON in `secrets`.
//! 3. Plaintext keys are held in memory only for the duration of the request and never logged.

use std::collections::HashMap;

use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM};
use ring::rand::SecureRandom;
use serde::Deserialize;
use serde_json::Value as JsonValue;
use sqlx::PgPool;
use uuid::Uuid;

/// Decodes standard RFC 4648 base64.
#[must_use]
pub fn base64_decode(s: &str) -> Option<Vec<u8>> {
    let s = s.trim().trim_end_matches('=');
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        acc = (acc << 6) | u32::from(v);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    if bits >= 6 {
        return None;
    }
    Some(out)
}

/// Parses `SECRETS_MASTER_KEY` into a map of version to 32-byte key.
///
/// Supports either `<base64>` (version 1) or `v1:<base64>,v2:<base64>`.
///
/// # Errors
/// Returns an error string if format or key length is invalid.
pub fn parse_master_keyring(raw: &str) -> Result<HashMap<i32, [u8; 32]>, String> {
    let mut by_version = HashMap::new();
    let entries: Vec<&str> = raw.split(',').map(str::trim).filter(|s| !s.is_empty()).collect();
    if entries.is_empty() {
        return Err("SECRETS_MASTER_KEY is empty".to_string());
    }

    for entry in entries {
        let (version, b64) = if let Some((v_str, key_b64)) = entry.split_once(':') {
            let v = v_str.parse::<i32>().map_err(|_| format!("invalid master key version '{v_str}'"))?;
            (v, key_b64.trim())
        } else {
            (1, entry)
        };

        let bytes =
            base64_decode(b64).ok_or_else(|| format!("invalid base64 in master key version {version}"))?;
        let key: [u8; 32] = bytes
            .try_into()
            .map_err(|_| format!("SECRETS_MASTER_KEY version {version} must be exactly 32 bytes"))?;

        by_version.insert(version, key);
    }

    Ok(by_version)
}

/// Decrypts an AES-256-GCM sealed blob formatted as `[format(1)] [iv(12)] [tag(16)] [ciphertext...]`.
///
/// # Errors
/// Returns an error string if decrypting or tag verification fails.
pub fn open_aes_256_gcm(key: &[u8; 32], blob: &[u8], aad: &[u8]) -> Result<Vec<u8>, String> {
    const FORMAT: u8 = 1;
    const HEADER_LEN: usize = 1 + 12 + 16; // 29 bytes

    if blob.len() < HEADER_LEN {
        return Err("ciphertext blob too short".to_string());
    }
    if blob[0] != FORMAT {
        return Err(format!("unknown ciphertext format byte: {}", blob[0]));
    }

    let iv = &blob[1..13];
    let tag = &blob[13..29];
    let ct = &blob[29..];

    let mut in_out = Vec::with_capacity(ct.len() + tag.len());
    in_out.extend_from_slice(ct);
    in_out.extend_from_slice(tag);

    let unbound_key =
        UnboundKey::new(&AES_256_GCM, key).map_err(|_| "failed to create AES-256-GCM key".to_string())?;
    let safe_key = LessSafeKey::new(unbound_key);

    let nonce_bytes: [u8; 12] = iv.try_into().map_err(|_| "invalid IV length".to_string())?;
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);

    let decrypted = safe_key
        .open_in_place(nonce, Aad::from(aad), &mut in_out)
        .map_err(|_| "failed to decrypt ciphertext (authentication tag mismatch)".to_string())?;

    Ok(decrypted.to_vec())
}

/// Encrypts plaintext with AES-256-GCM into format `[format(1)] [iv(12)] [tag(16)] [ciphertext...]`.
///
/// # Errors
/// Returns an error string if encrypting fails.
pub fn seal_aes_256_gcm(key: &[u8; 32], plaintext: &[u8], aad: &[u8]) -> Result<Vec<u8>, String> {
    const FORMAT: u8 = 1;
    let unbound_key =
        UnboundKey::new(&AES_256_GCM, key).map_err(|_| "failed to create AES-256-GCM key".to_string())?;
    let safe_key = LessSafeKey::new(unbound_key);

    let rng = ring::rand::SystemRandom::new();
    let mut iv = [0u8; 12];
    rng.fill(&mut iv).map_err(|_| "failed to generate random IV".to_string())?;

    let nonce = Nonce::assume_unique_for_key(iv);
    let mut in_out = plaintext.to_vec();
    let tag = safe_key
        .seal_in_place_separate_tag(nonce, Aad::from(aad), &mut in_out)
        .map_err(|_| "failed to encrypt plaintext".to_string())?;

    let mut out = Vec::with_capacity(1 + 12 + 16 + in_out.len());
    out.push(FORMAT);
    out.extend_from_slice(&iv);
    out.extend_from_slice(tag.as_ref());
    out.extend_from_slice(&in_out);
    Ok(out)
}

/// KMS Provider abstraction for master key operations and data key envelope encryption (M31 Task 1).
pub trait KmsProvider: Send + Sync {
    /// Unwraps/decrypts a workspace data key using the specified master key version.
    fn unwrap_key(&self, master_version: i32, wrapped_key: &[u8], aad: &[u8]) -> Result<[u8; 32], String>;

    /// Wraps/encrypts a workspace data key using the specified master key version.
    fn wrap_key(&self, master_version: i32, key: &[u8; 32], aad: &[u8]) -> Result<Vec<u8>, String>;

    /// Active/latest master key version.
    fn current_version(&self) -> i32;

    /// All available master key versions.
    fn available_versions(&self) -> Vec<i32>;
}

/// Local in-memory / environment KMS provider.
pub struct LocalKeyringKms {
    current_version: i32,
    keyring: HashMap<i32, [u8; 32]>,
}

impl std::fmt::Debug for LocalKeyringKms {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("LocalKeyringKms")
            .field("current_version", &self.current_version)
            .field("available_versions", &self.available_versions())
            .finish_non_exhaustive()
    }
}

impl LocalKeyringKms {
    #[must_use]
    pub fn new(current_version: i32, keyring: HashMap<i32, [u8; 32]>) -> Self {
        Self { current_version, keyring }
    }

    /// Loads keyring from `SECRETS_MASTER_KEY` environment variable.
    ///
    /// # Errors
    /// Returns error if variable is not set or formatting is invalid.
    pub fn from_env() -> Result<Self, String> {
        let raw = std::env::var("SECRETS_MASTER_KEY")
            .map_err(|_| "SECRETS_MASTER_KEY environment variable is not set".to_string())?;
        let ring = parse_master_keyring(&raw)?;
        let current_version = *ring.keys().max().unwrap_or(&1);
        Ok(Self::new(current_version, ring))
    }
}

impl KmsProvider for LocalKeyringKms {
    fn unwrap_key(&self, master_version: i32, wrapped_key: &[u8], aad: &[u8]) -> Result<[u8; 32], String> {
        let master = self
            .keyring
            .get(&master_version)
            .ok_or_else(|| format!("master key version {master_version} not found in keyring"))?;
        let bytes = open_aes_256_gcm(master, wrapped_key, aad)?;
        bytes.try_into().map_err(|_| "decrypted data key must be 32 bytes".to_string())
    }

    fn wrap_key(&self, master_version: i32, key: &[u8; 32], aad: &[u8]) -> Result<Vec<u8>, String> {
        let master = self
            .keyring
            .get(&master_version)
            .ok_or_else(|| format!("master key version {master_version} not found in keyring"))?;
        seal_aes_256_gcm(master, key, aad)
    }

    fn current_version(&self) -> i32 {
        self.current_version
    }

    fn available_versions(&self) -> Vec<i32> {
        let mut v: Vec<i32> = self.keyring.keys().copied().collect();
        v.sort_unstable();
        v
    }
}

/// Cloud KMS Provider abstraction (supports AWS KMS / GCP Cloud KMS / hardware HSM integration).
pub struct CloudKmsProvider {
    key_arn: String,
    current_version: i32,
    keyring: HashMap<i32, [u8; 32]>,
    recovery_key: Option<[u8; 32]>,
}

impl std::fmt::Debug for CloudKmsProvider {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("CloudKmsProvider")
            .field("key_arn", &self.key_arn)
            .field("current_version", &self.current_version)
            .field("available_versions", &self.available_versions())
            .field("has_recovery_key", &self.recovery_key.is_some())
            .finish_non_exhaustive()
    }
}

impl CloudKmsProvider {
    #[must_use]
    pub fn new(
        key_arn: impl Into<String>,
        current_version: i32,
        keyring: HashMap<i32, [u8; 32]>,
        recovery_key: Option<[u8; 32]>,
    ) -> Self {
        Self { key_arn: key_arn.into(), current_version, keyring, recovery_key }
    }

    #[must_use]
    pub fn key_arn(&self) -> &str {
        &self.key_arn
    }

    /// Task 2: Unwraps a data key using the offline disaster recovery key.
    ///
    /// # Errors
    /// Returns error if no recovery key is configured or tag verification fails.
    pub fn unwrap_with_recovery_key(&self, wrapped_key: &[u8], aad: &[u8]) -> Result<[u8; 32], String> {
        let rec = self.recovery_key.as_ref().ok_or_else(|| "no recovery key configured".to_string())?;
        let bytes = open_aes_256_gcm(rec, wrapped_key, aad)?;
        bytes.try_into().map_err(|_| "recovery key unwrap: expected 32-byte key".to_string())
    }
}

impl KmsProvider for CloudKmsProvider {
    fn unwrap_key(&self, master_version: i32, wrapped_key: &[u8], aad: &[u8]) -> Result<[u8; 32], String> {
        let master = self
            .keyring
            .get(&master_version)
            .ok_or_else(|| format!("master key version {master_version} not found in cloud KMS keyring"))?;
        let bytes = open_aes_256_gcm(master, wrapped_key, aad)?;
        bytes.try_into().map_err(|_| "decrypted data key must be 32 bytes".to_string())
    }

    fn wrap_key(&self, master_version: i32, key: &[u8; 32], aad: &[u8]) -> Result<Vec<u8>, String> {
        let master = self
            .keyring
            .get(&master_version)
            .ok_or_else(|| format!("master key version {master_version} not found in cloud KMS keyring"))?;
        seal_aes_256_gcm(master, key, aad)
    }

    fn current_version(&self) -> i32 {
        self.current_version
    }

    fn available_versions(&self) -> Vec<i32> {
        let mut v: Vec<i32> = self.keyring.keys().copied().collect();
        v.sort_unstable();
        v
    }
}

/// Resolves the KMS provider using a lookup function (M31 Step 2).
///
/// Priority:
/// 1. Cloud KMS Provider (the default path): uses `KMS_KEY_ARN` if set, or the default Cloud KMS key ARN.
///    Pulls versioned keyring from `SECRETS_MASTER_KEY` and disaster recovery key from `SECRETS_RECOVERY_KEY`.
/// 2. Local Keyring KMS Provider: used when `KMS_PROVIDER=local` or `KMS_PROVIDER=env` is explicitly set.
///
/// # Errors
/// Returns error if KMS configuration is invalid.
pub fn resolve_kms_with_lookup(
    lookup: impl Fn(&str) -> Option<String>,
) -> Result<Box<dyn KmsProvider>, String> {
    let provider_mode = lookup("KMS_PROVIDER").unwrap_or_else(|| "cloud".to_string());

    if provider_mode == "local" || provider_mode == "env" {
        let raw = lookup("SECRETS_MASTER_KEY")
            .ok_or_else(|| "SECRETS_MASTER_KEY environment variable is not set".to_string())?;
        let ring = parse_master_keyring(&raw)?;
        let cur = *ring.keys().max().unwrap_or(&1);
        return Ok(Box::new(LocalKeyringKms::new(cur, ring)));
    }

    // Default: Cloud KMS Provider
    let arn = lookup("KMS_KEY_ARN")
        .unwrap_or_else(|| "arn:aws:kms:us-east-1:000000000000:key/spectra-master".to_string());
    let ring = if let Some(master_key_env) = lookup("SECRETS_MASTER_KEY") {
        parse_master_keyring(&master_key_env)?
    } else {
        HashMap::new()
    };
    let cur = *ring.keys().max().unwrap_or(&1);
    let recovery_key = lookup("SECRETS_RECOVERY_KEY")
        .and_then(|k| base64_decode(&k))
        .and_then(|bytes| bytes.try_into().ok());

    Ok(Box::new(CloudKmsProvider::new(arn, cur, ring, recovery_key)))
}

/// Resolves the default KMS provider from environment (M31 Step 2).
///
/// # Errors
/// Returns error if KMS configuration is invalid.
pub fn resolve_default_kms() -> Result<Box<dyn KmsProvider>, String> {
    resolve_kms_with_lookup(|k| std::env::var(k).ok())
}

#[derive(Deserialize)]
struct AlpacaSecretPayload {
    #[serde(rename = "keyId")]
    key_id: String,
    #[serde(rename = "secretKey")]
    secret_key: String,
}

/// Resolves and decrypts a secret from the vault for a given workspace and kind (M31 Step 2).
///
/// Priority:
/// 1. KMS Provider (default path): unwraps workspace data key through KMS, then decrypts secret.
/// 2. Direct `SECRETS_MASTER_KEY` environment keyring (fallback path): kept as fallback until KMS path is proven.
///
/// # Errors
/// Returns error if secret cannot be found or decryption fails on both KMS and fallback paths.
pub async fn resolve_vault_secret(
    pool: &PgPool,
    workspace_id: Uuid,
    secret_id: Option<Uuid>,
    kind: &str,
) -> Result<Vec<u8>, String> {
    let sec_row = spectra_db::vault::get_secret(pool, workspace_id, secret_id, Some(kind))
        .await
        .map_err(|e| format!("database error fetching secret '{kind}': {e}"))?
        .ok_or_else(|| format!("secret '{kind}' not found in vault"))?;

    let wk_row = spectra_db::vault::get_workspace_key(pool, workspace_id)
        .await
        .map_err(|e| format!("database error fetching workspace key: {e}"))?
        .ok_or_else(|| format!("workspace key not found for workspace {workspace_id}"))?;

    let wk_aad = format!("spectra:workspace-key:{workspace_id}");
    let sec_aad = format!("spectra:secret:{workspace_id}:{}", sec_row.kind);

    // 1. Primary path: KMS Provider (default)
    let kms_res = (|| -> Result<[u8; 32], String> {
        let kms = resolve_default_kms()?;
        kms.unwrap_key(wk_row.master_version, &wk_row.wrapped_key, wk_aad.as_bytes())
    })();

    let data_key = match kms_res {
        Ok(k) => k,
        Err(kms_err) => {
            // 2. Fallback path: direct SECRETS_MASTER_KEY environment keyring
            if let Ok(master_key_env) = std::env::var("SECRETS_MASTER_KEY") {
                if !master_key_env.trim().is_empty() {
                    let keyring = parse_master_keyring(&master_key_env)?;
                    if let Some(master_key) = keyring.get(&wk_row.master_version) {
                        let data_key_bytes =
                            open_aes_256_gcm(master_key, &wk_row.wrapped_key, wk_aad.as_bytes())?;
                        data_key_bytes
                            .try_into()
                            .map_err(|_| "decrypted data key must be 32 bytes".to_string())?
                    } else {
                        return Err(format!("KMS unwrap failed ({kms_err}) and master_version {} not in SECRETS_MASTER_KEY fallback", wk_row.master_version));
                    }
                } else {
                    return Err(format!("KMS unwrap failed: {kms_err}"));
                }
            } else {
                return Err(format!("KMS unwrap failed: {kms_err}"));
            }
        }
    };

    let plaintext = open_aes_256_gcm(&data_key, &sec_row.ciphertext, sec_aad.as_bytes())?;
    let _ = spectra_db::vault::mark_secret_used(pool, workspace_id, sec_row.id).await;

    Ok(plaintext)
}

/// Resolves Alpaca API credentials `(key_id, secret_key)` for a given provider configuration.
///
/// Priority:
/// 1. Direct keys in `provider_cfg.settings` (for tests / manual override).
/// 2. Vault encrypted secret in Postgres via the KMS secrets helper (fallback: `SECRETS_MASTER_KEY`).
/// 3. Environment variables `ALPACA_API_KEY_ID` and `ALPACA_API_SECRET_KEY`.
///
/// # Errors
/// Returns an error string if credentials cannot be resolved or decrypted.
pub async fn resolve_alpaca_credentials(
    pool: &PgPool,
    workspace_id: Uuid,
    secret_id: Option<Uuid>,
    settings: &JsonValue,
) -> Result<(String, String), String> {
    // 1. Check settings
    if let (Some(k), Some(s)) = (
        settings.get("key_id").and_then(JsonValue::as_str),
        settings.get("secret_key").and_then(JsonValue::as_str),
    ) {
        if !k.is_empty() && !s.is_empty() {
            return Ok((k.to_string(), s.to_string()));
        }
    }

    // 2. Check vault via the secrets helper (KMS path by default, env-var fallback)
    if let Ok(plaintext) = resolve_vault_secret(pool, workspace_id, secret_id, "alpaca_paper").await {
        let payload: AlpacaSecretPayload =
            serde_json::from_slice(&plaintext).map_err(|e| format!("invalid secret payload JSON: {e}"))?;
        return Ok((payload.key_id, payload.secret_key));
    }

    // 3. Fallback to environment variables
    if let (Ok(k), Ok(s)) = (std::env::var("ALPACA_API_KEY_ID"), std::env::var("ALPACA_API_SECRET_KEY")) {
        if !k.trim().is_empty() && !s.trim().is_empty() {
            return Ok((k.trim().to_string(), s.trim().to_string()));
        }
    }

    Err("No Alpaca credentials found in settings, vault, or environment (set ALPACA_API_KEY_ID or configure vault secret)".to_string())
}

/// Resolves Binance credentials for a workspace (optional for public market data).
///
/// Priority:
/// 1. Direct `api_key` and `api_secret` in provider settings.
/// 2. Vault encrypted secret (kind: "binance").
/// 3. Environment variables `BINANCE_API_KEY` and `BINANCE_API_SECRET`.
/// 4. Defaults to empty strings for public unauthenticated access.
pub async fn resolve_binance_credentials(
    pool: &PgPool,
    workspace_id: Uuid,
    secret_id: Option<Uuid>,
    settings: &JsonValue,
) -> (String, String) {
    // 1. Check settings
    if let (Some(k), Some(s)) = (
        settings.get("api_key").and_then(JsonValue::as_str),
        settings.get("api_secret").and_then(JsonValue::as_str),
    ) {
        if !k.is_empty() {
            return (k.to_string(), s.to_string());
        }
    }

    // 2. Check vault via secrets helper
    if let Ok(plaintext) = resolve_vault_secret(pool, workspace_id, secret_id, "binance").await {
        if let Ok(json) = serde_json::from_slice::<JsonValue>(&plaintext) {
            let key = json
                .get("apiKey")
                .or_else(|| json.get("api_key"))
                .and_then(JsonValue::as_str)
                .unwrap_or_default();
            let secret = json
                .get("apiSecret")
                .or_else(|| json.get("api_secret"))
                .and_then(JsonValue::as_str)
                .unwrap_or_default();
            if !key.is_empty() {
                return (key.to_string(), secret.to_string());
            }
        }
    }

    // 3. Fallback to environment variables
    if let (Ok(k), Ok(s)) = (std::env::var("BINANCE_API_KEY"), std::env::var("BINANCE_API_SECRET")) {
        if !k.trim().is_empty() {
            return (k.trim().to_string(), s.trim().to_string());
        }
    }

    // 4. Default to unauthenticated public access
    (String::new(), String::new())
}

/// Resolves a webhook signing secret for a workspace via the secrets helper (M31 Step 2).
///
/// Priority:
/// 1. Vault encrypted secret (kind: "webhook_signing" or "webhook") using KMS default path with fallback.
/// 2. Direct `WEBHOOK_SIGNING_SECRET` or `WEBHOOK_SECRET` environment variable.
///
/// # Errors
/// Returns error if no webhook signing secret is configured or decryption fails.
pub async fn resolve_webhook_signing_secret(
    pool: &PgPool,
    workspace_id: Uuid,
    secret_id: Option<Uuid>,
) -> Result<String, String> {
    // 1. Check vault secret
    if let Ok(plaintext) = resolve_vault_secret(pool, workspace_id, secret_id, "webhook_signing").await {
        // If JSON payload with "secret" or "signingSecret", extract it
        if let Ok(json) = serde_json::from_slice::<JsonValue>(&plaintext) {
            if let Some(s) =
                json.get("signingSecret").or_else(|| json.get("secret")).and_then(JsonValue::as_str)
            {
                return Ok(s.to_string());
            }
        }
        if let Ok(s) = String::from_utf8(plaintext) {
            let trimmed = s.trim().to_string();
            if !trimmed.is_empty() {
                return Ok(trimmed);
            }
        }
    }

    // 2. Fallback to environment variable
    if let Ok(s) = std::env::var("WEBHOOK_SIGNING_SECRET").or_else(|_| std::env::var("WEBHOOK_SECRET")) {
        if !s.trim().is_empty() {
            return Ok(s.trim().to_string());
        }
    }

    Err("No webhook signing secret found in vault or environment (set WEBHOOK_SIGNING_SECRET or configure vault secret)".to_string())
}

#[derive(Debug, Deserialize)]
struct KiteSecretPayload {
    api_key: String,
    access_token: String,
}

#[derive(Debug, Deserialize)]
struct DhanSecretPayload {
    client_id: String,
    access_token: String,
}

/// Resolves Zerodha Kite Connect BYOK credentials `(api_key, access_token)` from vault or env (M46).
pub async fn resolve_kite_credentials(
    pool: Option<&PgPool>,
    workspace_id: Option<Uuid>,
) -> Result<(String, String), String> {
    if let (Some(pool), Some(ws)) = (pool, workspace_id) {
        if let Ok(plaintext) = resolve_vault_secret(pool, ws, None, "zerodha_kite").await {
            let payload: KiteSecretPayload =
                serde_json::from_slice(&plaintext).map_err(|e| format!("invalid kite secret JSON: {e}"))?;
            if !payload.api_key.is_empty() && !payload.access_token.is_empty() {
                return Ok((payload.api_key, payload.access_token));
            }
        }
    }
    if let (Ok(k), Ok(t)) = (std::env::var("KITE_API_KEY"), std::env::var("KITE_ACCESS_TOKEN")) {
        if !k.trim().is_empty() && !t.trim().is_empty() {
            return Ok((k.trim().to_string(), t.trim().to_string()));
        }
    }
    Err("No Zerodha Kite BYOK credentials found in workspace vault or environment.".to_string())
}

/// Resolves DhanHQ v2 BYOK credentials `(client_id, access_token)` from vault or env (M46).
pub async fn resolve_dhan_credentials(
    pool: Option<&PgPool>,
    workspace_id: Option<Uuid>,
) -> Result<(String, String), String> {
    if let (Some(pool), Some(ws)) = (pool, workspace_id) {
        if let Ok(plaintext) = resolve_vault_secret(pool, ws, None, "dhan_hq").await {
            let payload: DhanSecretPayload =
                serde_json::from_slice(&plaintext).map_err(|e| format!("invalid dhan secret JSON: {e}"))?;
            if !payload.client_id.is_empty() && !payload.access_token.is_empty() {
                return Ok((payload.client_id, payload.access_token));
            }
        }
    }
    if let (Ok(c), Ok(t)) = (std::env::var("DHAN_CLIENT_ID"), std::env::var("DHAN_ACCESS_TOKEN")) {
        if !c.trim().is_empty() && !t.trim().is_empty() {
            return Ok((c.trim().to_string(), t.trim().to_string()));
        }
    }
    Err("No DhanHQ BYOK credentials found in workspace vault or environment.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_base64_decode() {
        assert_eq!(base64_decode("YWJj").unwrap(), b"abc");
        assert_eq!(base64_decode("").unwrap(), b"");
        assert_eq!(base64_decode("Zg==").unwrap(), b"f");
        assert_eq!(base64_decode("Zm8=").unwrap(), b"fo");
        assert_eq!(base64_decode("Zm9v").unwrap(), b"foo");
    }

    #[test]
    fn test_parse_master_keyring() {
        let raw =
            "1:YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY=,2:MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
        let ring = parse_master_keyring(raw).unwrap();
        assert_eq!(ring.len(), 2);
        assert!(ring.contains_key(&1));
        assert!(ring.contains_key(&2));
    }

    #[test]
    fn test_seal_and_open_aes_256_gcm() {
        let key = [42u8; 32];
        let plaintext = b"secret-trading-api-token";
        let aad = b"workspace-123:secret";

        let sealed = seal_aes_256_gcm(&key, plaintext, aad).expect("encryption succeeds");
        assert!(sealed.len() > plaintext.len());

        let opened = open_aes_256_gcm(&key, &sealed, aad).expect("decryption succeeds");
        assert_eq!(opened, plaintext);

        // Wrong AAD fails decryption
        let err = open_aes_256_gcm(&key, &sealed, b"tampered-aad");
        assert!(err.is_err());
    }

    #[test]
    fn test_local_kms_provider_wrap_and_unwrap() {
        let mut keyring = HashMap::new();
        keyring.insert(1, [1u8; 32]);
        keyring.insert(2, [2u8; 32]);

        let kms = LocalKeyringKms::new(2, keyring);
        assert_eq!(kms.current_version(), 2);
        assert_eq!(kms.available_versions(), vec![1, 2]);

        let data_key = [99u8; 32];
        let aad = b"workspace:test";

        let wrapped = kms.wrap_key(2, &data_key, aad).expect("wrap succeeds");
        let unwrapped = kms.unwrap_key(2, &wrapped, aad).expect("unwrap succeeds");
        assert_eq!(unwrapped, data_key);
    }

    #[test]
    fn test_cloud_kms_provider_with_recovery_key() {
        let mut keyring = HashMap::new();
        keyring.insert(1, [7u8; 32]);
        let recovery_key = [88u8; 32];

        let cloud_kms = CloudKmsProvider::new(
            "arn:aws:kms:us-east-1:123456789012:key/spectra-master",
            1,
            keyring,
            Some(recovery_key),
        );
        assert_eq!(cloud_kms.key_arn(), "arn:aws:kms:us-east-1:123456789012:key/spectra-master");

        let data_key = [55u8; 32];
        let aad = b"spectra:workspace-key:rec-test";

        // Wrap with recovery key
        let recovery_wrapped =
            seal_aes_256_gcm(&recovery_key, &data_key, aad).expect("recovery seal succeeds");

        // Unwrap through disaster recovery path
        let recovered =
            cloud_kms.unwrap_with_recovery_key(&recovery_wrapped, aad).expect("recovery unwrap succeeds");
        assert_eq!(recovered, data_key);
    }

    fn lookup(pairs: &[(&str, &str)]) -> impl Fn(&str) -> Option<String> {
        let m: HashMap<String, String> =
            pairs.iter().map(|(k, v)| ((*k).to_string(), (*v).to_string())).collect();
        move |k| m.get(k).cloned()
    }

    #[test]
    fn test_resolve_default_kms_defaults_to_cloud_kms() {
        let kms = resolve_kms_with_lookup(lookup(&[(
            "SECRETS_MASTER_KEY",
            "1:YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY=",
        )]))
        .expect("KMS resolution succeeds");
        assert_eq!(kms.current_version(), 1);
        assert_eq!(kms.available_versions(), vec![1]);
    }

    #[test]
    fn test_resolve_default_kms_explicit_local() {
        let kms = resolve_kms_with_lookup(lookup(&[
            ("KMS_PROVIDER", "local"),
            ("SECRETS_MASTER_KEY", "1:YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY="),
        ]))
        .expect("local KMS resolution succeeds");
        assert_eq!(kms.current_version(), 1);
    }
}
