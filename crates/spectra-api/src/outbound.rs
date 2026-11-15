//! Unified outbound HTTP client (M32 Task 3, Decision 6).
//!
//! Enforces:
//! - Strict SSRF validation on every outbound request
//! - Refusal of automatic redirects to prevent redirect bypasses and DNS rebinding
//! - Verification against the platform Kill Switch
//! - Audit logging of destination host, resolved IP, user, and job context
//! - Secret scrubbing for HTTP headers and sensitive query parameters
//! - Strict timeout and response body size limits

use std::fmt;
use std::time::{Duration, Instant};

use reqwest::header::HeaderMap;
use reqwest::{Method, StatusCode};
use serde::{Deserialize, Serialize};
use tracing::{error, info, warn};

use crate::kill_switch::KillSwitch;
use crate::ssrf::{self, SsrfError};

/// Default request timeout for outbound network requests.
pub const DEFAULT_OUTBOUND_TIMEOUT: Duration = Duration::from_secs(10);

/// Maximum accepted response size for webhooks and feeds (2 MiB).
pub const DEFAULT_MAX_RESPONSE_BYTES: usize = 2 * 1024 * 1024;

/// Outbound request caller context for audit logging.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct OutboundContext {
    pub user_id: Option<String>,
    pub workspace_id: Option<String>,
    pub job_id: Option<String>,
    pub purpose: String,
}

impl OutboundContext {
    #[must_use]
    pub fn new(purpose: impl Into<String>) -> Self {
        Self { user_id: None, workspace_id: None, job_id: None, purpose: purpose.into() }
    }

    #[must_use]
    pub fn with_user(mut self, user_id: impl Into<String>) -> Self {
        self.user_id = Some(user_id.into());
        self
    }

    #[must_use]
    pub fn with_workspace(mut self, workspace_id: impl Into<String>) -> Self {
        self.workspace_id = Some(workspace_id.into());
        self
    }

    #[must_use]
    pub fn with_job(mut self, job_id: impl Into<String>) -> Self {
        self.job_id = Some(job_id.into());
        self
    }
}

/// Errors returned by the outbound client.
#[derive(Debug, Clone)]
pub enum OutboundError {
    KillSwitchActive,
    Ssrf(SsrfError),
    Http(String),
    Timeout,
    ResponseTooLarge { limit: usize, received: usize },
}

impl fmt::Display for OutboundError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::KillSwitchActive => {
                write!(f, "outbound requests are disabled by administrative kill switch")
            }
            Self::Ssrf(e) => write!(f, "SSRF guard blocked request: {e}"),
            Self::Http(e) => write!(f, "HTTP request failed: {e}"),
            Self::Timeout => write!(f, "outbound request timed out"),
            Self::ResponseTooLarge { limit, received } => {
                write!(f, "response body too large ({received} bytes, limit is {limit} bytes)")
            }
        }
    }
}

impl std::error::Error for OutboundError {}

impl From<SsrfError> for OutboundError {
    fn from(err: SsrfError) -> Self {
        Self::Ssrf(err)
    }
}

/// Structured record emitted for every outbound network attempt (feeds M31 runbook).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OutboundAuditLog {
    pub host: String,
    pub ip: Option<String>,
    pub method: String,
    pub sanitized_url: String,
    pub user_id: Option<String>,
    pub workspace_id: Option<String>,
    pub job_id: Option<String>,
    pub purpose: String,
    pub status: Option<u16>,
    pub duration_ms: u128,
    pub error: Option<String>,
}

/// The unified outbound HTTP client.
#[derive(Debug, Clone)]
pub struct OutboundClient {
    client: reqwest::Client,
    kill_switch: KillSwitch,
    max_response_bytes: usize,
}

impl OutboundClient {
    /// Creates a new outbound client with the given kill switch.
    pub fn new(kill_switch: KillSwitch) -> Result<Self, OutboundError> {
        let client = reqwest::Client::builder()
            .timeout(DEFAULT_OUTBOUND_TIMEOUT)
            // Strict redirect policy: refuse redirects to prevent redirect-based SSRF & DNS rebinding
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|e| OutboundError::Http(e.to_string()))?;

        Ok(Self { client, kill_switch, max_response_bytes: DEFAULT_MAX_RESPONSE_BYTES })
    }

    /// Sets the maximum response body size in bytes.
    #[must_use]
    pub fn with_max_response_bytes(mut self, bytes: usize) -> Self {
        self.max_response_bytes = bytes;
        self
    }

    /// Access the underlying kill switch.
    #[must_use]
    pub fn kill_switch(&self) -> &KillSwitch {
        &self.kill_switch
    }

    /// Scrubs secrets from headers (Authorization, X-*-Key, Cookie, tokens).
    #[must_use]
    pub fn scrub_headers(headers: &HeaderMap) -> Vec<(String, String)> {
        headers
            .iter()
            .map(|(k, v)| {
                let key_str = k.as_str().to_ascii_lowercase();
                if key_str.contains("auth")
                    || key_str.contains("key")
                    || key_str.contains("secret")
                    || key_str.contains("token")
                    || key_str.contains("cookie")
                    || key_str.contains("signature")
                {
                    (k.as_str().to_string(), "[REDACTED]".to_string())
                } else {
                    let val_str = v.to_str().unwrap_or("[binary]").to_string();
                    (k.as_str().to_string(), val_str)
                }
            })
            .collect()
    }

    /// Scrubs sensitive query parameters from a URL for logging.
    #[must_use]
    pub fn scrub_url(url_str: &str) -> String {
        if let Ok(mut parsed) = reqwest::Url::parse(url_str) {
            let pairs: Vec<(String, String)> = parsed
                .query_pairs()
                .map(|(k, v)| {
                    let k_lower = k.to_ascii_lowercase();
                    if k_lower.contains("key")
                        || k_lower.contains("secret")
                        || k_lower.contains("token")
                        || k_lower.contains("sig")
                        || k_lower.contains("pass")
                    {
                        (k.to_string(), "[REDACTED]".to_string())
                    } else {
                        (k.to_string(), v.to_string())
                    }
                })
                .collect();

            if !pairs.is_empty() {
                parsed.query_pairs_mut().clear().extend_pairs(pairs.iter());
            }
            parsed.to_string()
        } else {
            "[invalid-url]".to_string()
        }
    }

    /// Executes an outbound request through the SSRF guard, checking the kill switch and logging.
    pub async fn execute(
        &self,
        method: Method,
        target_url: &str,
        headers: HeaderMap,
        body: Option<Vec<u8>>,
        ctx: &OutboundContext,
    ) -> Result<(StatusCode, HeaderMap, Vec<u8>), OutboundError> {
        let started = Instant::now();
        let sanitized_url = Self::scrub_url(target_url);

        // 1. Check Kill Switch
        if self.kill_switch.webhooks_disabled() {
            let log = OutboundAuditLog {
                host: "unknown".to_string(),
                ip: None,
                method: method.to_string(),
                sanitized_url,
                user_id: ctx.user_id.clone(),
                workspace_id: ctx.workspace_id.clone(),
                job_id: ctx.job_id.clone(),
                purpose: ctx.purpose.clone(),
                status: None,
                duration_ms: started.elapsed().as_millis(),
                error: Some("kill switch active".to_string()),
            };
            warn!(target: "outbound_audit", ?log, "outbound request blocked by kill switch");
            return Err(OutboundError::KillSwitchActive);
        }

        // 2. SSRF validation & DNS resolution
        let validated = match ssrf::validate_and_resolve_url(target_url).await {
            Ok(v) => v,
            Err(e) => {
                let log = OutboundAuditLog {
                    host: "unresolved".to_string(),
                    ip: None,
                    method: method.to_string(),
                    sanitized_url,
                    user_id: ctx.user_id.clone(),
                    workspace_id: ctx.workspace_id.clone(),
                    job_id: ctx.job_id.clone(),
                    purpose: ctx.purpose.clone(),
                    status: None,
                    duration_ms: started.elapsed().as_millis(),
                    error: Some(e.to_string()),
                };
                warn!(target: "outbound_audit", ?log, "outbound request refused by SSRF guard");
                return Err(OutboundError::Ssrf(e));
            }
        };

        // 3. Build and execute request
        let mut req_builder = self.client.request(method.clone(), &validated.original_url);
        req_builder = req_builder.headers(headers);
        if let Some(b) = body {
            req_builder = req_builder.body(b);
        }

        let resp = match req_builder.send().await {
            Ok(r) => r,
            Err(e) => {
                let is_timeout = e.is_timeout();
                let err_msg = e.to_string();
                let log = OutboundAuditLog {
                    host: validated.host.clone(),
                    ip: Some(validated.ip.to_string()),
                    method: method.to_string(),
                    sanitized_url,
                    user_id: ctx.user_id.clone(),
                    workspace_id: ctx.workspace_id.clone(),
                    job_id: ctx.job_id.clone(),
                    purpose: ctx.purpose.clone(),
                    status: None,
                    duration_ms: started.elapsed().as_millis(),
                    error: Some(err_msg.clone()),
                };
                error!(target: "outbound_audit", ?log, "outbound request transport error");
                return Err(if is_timeout { OutboundError::Timeout } else { OutboundError::Http(err_msg) });
            }
        };

        let status = resp.status();
        let resp_headers = resp.headers().clone();

        // 4. Read response with body size cap
        let bytes = match resp.bytes().await {
            Ok(b) => {
                if b.len() > self.max_response_bytes {
                    let log = OutboundAuditLog {
                        host: validated.host.clone(),
                        ip: Some(validated.ip.to_string()),
                        method: method.to_string(),
                        sanitized_url,
                        user_id: ctx.user_id.clone(),
                        workspace_id: ctx.workspace_id.clone(),
                        job_id: ctx.job_id.clone(),
                        purpose: ctx.purpose.clone(),
                        status: Some(status.as_u16()),
                        duration_ms: started.elapsed().as_millis(),
                        error: Some("response body exceeded size limit".to_string()),
                    };
                    warn!(target: "outbound_audit", ?log, "outbound response body exceeded limit");
                    return Err(OutboundError::ResponseTooLarge {
                        limit: self.max_response_bytes,
                        received: b.len(),
                    });
                }
                b.to_vec()
            }
            Err(e) => {
                return Err(OutboundError::Http(e.to_string()));
            }
        };

        // 5. Audit log success
        let log = OutboundAuditLog {
            host: validated.host,
            ip: Some(validated.ip.to_string()),
            method: method.to_string(),
            sanitized_url,
            user_id: ctx.user_id.clone(),
            workspace_id: ctx.workspace_id.clone(),
            job_id: ctx.job_id.clone(),
            purpose: ctx.purpose.clone(),
            status: Some(status.as_u16()),
            duration_ms: started.elapsed().as_millis(),
            error: None,
        };
        info!(target: "outbound_audit", ?log, "outbound request completed");

        Ok((status, resp_headers, bytes))
    }
}
