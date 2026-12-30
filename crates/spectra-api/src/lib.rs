//! Spectra Labs HTTP API: the Rust replacement for the FastAPI backend. It
//! calls the risk engine directly and serves the routes the Next.js dashboard
//! uses. Only the Next.js proxy talks to it; see [`auth`].
//!
//! | route | auth | |
//! |---|---|---|
//! | `GET /`, `GET /health` | none | liveness: the process is up |
//! | `GET /ready` | none | readiness: the database answers (live workers are reported, not required) |
//! | `GET /metrics` | none | Prometheus text format |
//! | `GET /api/v1/openapi.json` | none | the OpenAPI description |
//! | `POST /api/v1/risk` | signed | `{portfolio_csv, metric, confidence, simulations[, seed, backend, horizon_days]}` |
//! | `POST /api/v1/benchmark` | signed | `{portfolio_csv, simulations, repetitions, warmups}` |
//! | `POST /api/v1/stress` | signed | `{portfolio_csv, scenario[, simulations, seed]}` |
//! | `GET /api/v1/metrics` | signed | which metric names are computable |
//! | `GET /api/v1/sample-portfolio` | signed | `{csv}` |
//! | `GET /api/v1/telemetry/{cpu,workers,gpu}` | signed | host readings |
//! | `/api/v1/alpaca/*` | signed | brokerage proxy with pre-trade risk enforcement, sync & reconciliation |
//! | `POST /api/v1/jobs`, `GET /api/v1/jobs[/{id}]`, `POST /api/v1/jobs/{id}/cancel` | signed | queued work; see [`jobs_api`] |
//! | `/api/v1/experiments`, `/api/v1/runs`, `/api/v1/registry/*` | signed | workspace-scoped research registry |
//! | `POST /api/v1/datasets/preview` | signed | parse a file's first rows with ingest settings; see [`datasets_api`] |
//! | `POST /api/v1/uploads` | signed (streamed) | store a data file of up to 100 MiB; see [`uploads_api`] |
//! | `POST /api/v1/datasets/ingest` | signed | queue an `ingest` job: upload → dataset version |
//! | `/api/v1/uploads/sessions[/{id}[/chunk\|/complete]]`, `GET /api/v1/uploads/limits` | signed | resumable uploads; see [`sessions_api`] |
//! | `GET/PATCH /api/v1/datasets/{id}`, `GET/DELETE /api/v1/datasets/versions/{id}`, `.../runs`, `.../bars` | signed | browse, rename, delete; chart data |
//!
//! Every engine route is also served at its old `/api/...` path (the jobs
//! routes are `/api/v1` only). Those
//! aliases are temporary: remove them once nothing calls them.
//!
//! **Conventions** (docs/api-conventions.md): errors are
//! `{"code", "message", "details", "request_id"}` (plus a deprecated `detail`
//! copy of `message` while the old paths exist); every response carries
//! `X-Request-Id`, taken from the proxy or generated as a UUIDv7.
//!
//! The server is [axum] on a multi-threaded tokio runtime. Engine work is
//! CPU-bound and synchronous, so each compute request runs on tokio's blocking
//! pool, at most [`MAX_CONCURRENT_COMPUTE`] at a time; further compute
//! requests get 503 rather than queueing. [`serve`] shuts down gracefully.
//!
//! Configuration is read once at startup: see [`config`].

pub mod alerts_api;
pub mod alpha_api;
pub mod auth;
pub mod backtests_api;
pub mod billing_api;
pub mod broker_adapters;
pub mod broker_api;
pub mod chart_drawings_api;
pub mod company_api;
pub mod config;
pub mod corporate_actions_api;
pub mod counterparty_risk_api;
pub mod credit_risk_api;
pub mod credit_spread_api;
pub mod dataset_prices;
pub mod datasets_api;
pub mod dividend_cashflows;
pub mod engine;
pub mod enterprise_api;
pub mod fundamentals;
pub mod fundamentals_api;
pub mod gap_api;
pub mod identity;
pub mod indian_broker_api;
pub mod indian_lake_api;
pub mod indicators_api;
pub mod ingest;
pub mod input_limits;
pub mod instruments_api;
pub mod jobs_api;
pub mod kill_switch;
pub mod lifecycle_api;
pub mod macro_api;
pub mod macro_cues_api;
pub mod market_intelligence_api;
pub mod notify;
pub mod observability;
pub mod openapi;
pub mod optimization_api;
mod optimization_dtos;
mod optimization_export;
mod optimization_holdouts;
mod optimization_overfitting;
mod optimization_sensitivity;
pub mod outbound;
pub mod paper_api;
pub(crate) mod pdf;
pub mod portfolio_report;
pub mod portfolio_runs_api;
pub mod portfolios_api;
pub mod pricing_api;
pub mod providers;
pub mod providers_api;
pub mod quotas;
pub mod registry_api;
pub mod reports_api;
pub mod risk_center_api;
pub mod sandbox;
pub mod scanner_daemon;
pub mod scorecard_api;
pub mod screens_api;
pub mod sessions_api;
pub mod ssrf;
pub mod strategies_api;
pub mod strategy_templates_api;
pub mod survival_api;
pub(crate) mod tear_sheet;
pub(crate) mod tear_sheet_pdf;
pub mod telemetry;
pub mod uploads_api;
pub mod user_state_api;
pub mod webhook;
pub mod webhook_api;
pub mod worker;

use std::collections::HashSet;
use std::future::Future;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use axum::body::{Body, Bytes};
use axum::extract::rejection::BytesRejection;
use axum::extract::{DefaultBodyLimit, MatchedPath, Request, State};
use axum::http::{header, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{any, delete, get, patch, post, put, MethodRouter};
use axum::Router;
use spectra_core::{Json, ENGINE_VERSION};
use spectra_db::PgPool;
use tokio::net::TcpListener;
use tokio::sync::Semaphore;
use tower_http::set_header::SetResponseHeaderLayer;
use uuid::Uuid;

pub use auth::Identity;
pub use config::{Config, ConfigError, Secret};
pub use engine::{to_text, Reply, BENCHMARK_PATH_BUDGET};

/// The sample portfolio served at `/api/v1/sample-portfolio`.
pub const SAMPLE_PORTFOLIO: &str = include_str!("../../../examples/sample_portfolio.csv");

/// Largest accepted request body (the dashboard sends portfolio CSVs up to 10 MB).
pub const MAX_BODY: usize = 12 * 1024 * 1024;

/// Engine computations (risk, stress, benchmark, telemetry sampling) run at
/// once; further ones get 503.
pub const MAX_CONCURRENT_COMPUTE: usize = 32;

/// How long `/ready` waits for the database.
pub const READY_TIMEOUT: Duration = Duration::from_secs(2);

/// A worker counts as alive in `/ready` if it sent a heartbeat this recently
/// (workers beat every few seconds).
pub const WORKER_ALIVE_WITHIN: Duration = Duration::from_secs(30);

/// Router settings.
#[derive(Debug, Clone)]
pub struct ApiConfig {
    /// Origins allowed by CORS. `*` allows any origin.
    pub cors_origins: Vec<String>,
    /// Verifies the proxy's request signatures.
    pub engine_secret: Secret,
    /// The worker's artifact store (local or S3), read for run artifacts, chart series, and uploads.
    /// `None` answers artifact routes with 503.
    pub artifacts: Option<spectra_db::artifacts::ArtifactBackend>,
    /// Default storage quota per workspace, for uploads.
    pub artifact_quota_bytes: i64,
    /// Local dataset store to chart command-line versions from, if mounted.
    pub data_dir: Option<std::path::PathBuf>,
    /// Largest resumable upload (`SPECTRA_MAX_UPLOAD_BYTES`).
    pub max_upload_bytes: u64,
    /// Uploads one workspace may make in 24 hours (`SPECTRA_UPLOADS_PER_DAY`).
    pub uploads_per_day: i64,
}

impl ApiConfig {
    /// Default CORS origins (`http://localhost:3000`), the given secret, no artifact store.
    pub fn new(engine_secret: Secret) -> Self {
        Self {
            cors_origins: vec!["http://localhost:3000".into()],
            engine_secret,
            artifacts: None,
            artifact_quota_bytes: config::DEFAULT_ARTIFACT_QUOTA_BYTES,
            data_dir: None,
            max_upload_bytes: sessions_api::DEFAULT_MAX_UPLOAD_BYTES,
            uploads_per_day: config::DEFAULT_UPLOADS_PER_DAY,
        }
    }

    fn allows(&self, origin: &str) -> bool {
        self.cors_origins.iter().any(|o| o == origin || o == "*")
    }
}

impl From<&Config> for ApiConfig {
    fn from(c: &Config) -> Self {
        Self {
            cors_origins: c.cors_origins.clone(),
            engine_secret: c.engine_secret.clone(),
            // The binary sets the backend after constructing it (S3 setup can fail).
            artifacts: None,
            artifact_quota_bytes: c.artifact_quota_bytes,
            data_dir: c.data_dir.clone(),
            max_upload_bytes: c.max_upload_bytes,
            uploads_per_day: c.uploads_per_day,
        }
    }
}

/// The request id, in each request's extensions.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RequestId(pub String);

#[derive(Debug, Clone)]
struct AppState {
    cfg: Arc<ApiConfig>,
    compute: Arc<Semaphore>,
    db: Option<PgPool>,
    /// (user, workspace) pairs this process has already mirrored; see [`mirror_identity`].
    mirrored: Arc<Mutex<HashSet<MirrorKey>>>,
    /// The last few datasets charted, decoded; see [`datasets_api::bars`].
    charted: Arc<Mutex<Vec<ChartedDataset>>>,
    pub kill_switch: kill_switch::KillSwitch,
    #[allow(dead_code)]
    pub outbound: outbound::OutboundClient,
    pub quotas: quotas::QuotaTracker,
    pub screen_store: screens_api::ScreenStore,
    pub sandbox: sandbox::WasmSandbox,
}

/// A decoded dataset kept for charts, by its checksum.
type ChartedDataset = (String, Arc<spectra_data::Dataset>);

/// A signed caller as mirrored: (user id if it is a UUID, workspace id).
type MirrorKey = (Option<Uuid>, Uuid);

/// Largest number of mirrored (user, workspace) pairs remembered before the
/// cache is cleared (a cleared pair costs one more idempotent insert).
const MIRROR_CACHE_MAX: usize = 100_000;

// ---------------------------------------------------------------------------
// Responses and the error format
// ---------------------------------------------------------------------------

/// An error waiting to be rendered. Handlers and middleware attach it to an
/// empty response; [`request_id`] renders it once the request id is known, so
/// every error, from any layer, has the same shape.
#[derive(Debug, Clone)]
struct ErrorBody {
    code: &'static str,
    message: String,
    /// Structured detail (for example every invalid field); rendered as `null` when absent.
    details: Option<Json>,
}

/// The machine-readable `code` for a status.
pub fn error_code(status: u16) -> &'static str {
    match status {
        400 => "bad_request",
        401 => "unauthenticated",
        403 => "forbidden",
        404 => "not_found",
        405 => "method_not_allowed",
        408 => "timeout",
        409 => "conflict",
        413 => "payload_too_large",
        422 => "invalid_request",
        429 => "rate_limited",
        501 => "not_implemented",
        503 => "unavailable",
        _ if status >= 500 => "internal",
        _ => "error",
    }
}

pub(crate) fn json_response(status: u16, text: String) -> Response {
    let status = StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    (status, [(header::CONTENT_TYPE, "application/json")], text).into_response()
}

fn error_response(status: u16, message: impl Into<String>) -> Response {
    let mut resp = StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR).into_response();
    resp.extensions_mut().insert(ErrorBody {
        code: error_code(status),
        message: message.into(),
        details: None,
    });
    resp
}

/// An error with a specific `code` rather than the status's default (for
/// example `no_workspace`).
fn error_with_code(status: u16, code: &'static str, message: impl Into<String>) -> Response {
    let mut resp = StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR).into_response();
    resp.extensions_mut().insert(ErrorBody { code, message: message.into(), details: None });
    resp
}

/// An error with a specific `code` and structured `details` (for example
/// where a resumable upload stands).
fn error_with_details(
    status: u16,
    code: &'static str,
    message: impl Into<String>,
    details: Json,
) -> Response {
    let mut resp = StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR).into_response();
    resp.extensions_mut().insert(ErrorBody { code, message: message.into(), details: Some(details) });
    resp
}

/// A 422 listing every invalid field at once:
/// `details: {"errors": [{"field": "settings.columns.close", "message": "required"}, ...]}`.
/// `message` joins them for people reading only that.
pub(crate) fn invalid_fields(errors: &[(String, String)]) -> Response {
    let mut list = Json::array();
    let mut parts = Vec::with_capacity(errors.len());
    for (field, message) in errors {
        let _ = list.push(
            Json::object()
                .with("field", Json::string(field.clone()))
                .with("message", Json::string(message.clone())),
        );
        parts.push(if field.is_empty() { message.clone() } else { format!("{field}: {message}") });
    }
    let mut resp = StatusCode::UNPROCESSABLE_ENTITY.into_response();
    resp.extensions_mut().insert(ErrorBody {
        code: error_code(422),
        message: parts.join("; "),
        details: Some(Json::object().with("errors", list)),
    });
    resp
}

/// Caps on free text in request bodies, in characters, so a field cannot carry
/// megabytes into a table (the body limit alone allows 12 MiB).
pub(crate) mod text_limits {
    /// Names and titles.
    pub const NAME: usize = 200;
    /// Descriptions, notes and reasons.
    pub const NOTE: usize = 2_000;
    /// Ticker symbols.
    pub const SYMBOL: usize = 32;
    /// Broker client order ids (Alpaca allows 128).
    pub const CLIENT_ORDER_ID: usize = 128;
}

/// The 422 for `value` when it is longer than `max` characters, naming `field`.
pub(crate) fn text_too_long(field: &str, value: &str, max: usize) -> Option<Response> {
    (value.chars().count() > max)
        .then(|| invalid_fields(&[(field.to_string(), format!("at most {max} characters"))]))
}

fn render_error(resp: Response, err: ErrorBody, request_id: &str) -> Response {
    let (mut parts, _) = resp.into_parts();
    let body = Json::object()
        .with("code", Json::string(err.code))
        .with("message", Json::string(err.message.clone()))
        .with("details", err.details.unwrap_or(Json::Null))
        .with("request_id", Json::string(request_id))
        // Deprecated: the old `{"detail"}` shape, kept while the /api/... aliases exist.
        .with("detail", Json::string(err.message));
    parts.headers.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json"));
    parts.headers.remove(header::CONTENT_LENGTH);
    Response::from_parts(parts, Body::from(body.dump()))
}

fn respond(reply: Reply) -> Response {
    match reply {
        Ok(j) => json_response(200, to_text(&j)),
        Err((code, msg)) => error_response(code, msg),
    }
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

fn valid_request_id(v: &str) -> bool {
    !v.is_empty() && v.len() <= 128 && v.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.:".contains(&b))
}

/// Takes `X-Request-Id` from the proxy (or makes a UUIDv7), puts it in the
/// request's extensions and on the response, and renders pending errors.
async fn request_id(mut req: Request, next: Next) -> Response {
    let id = req
        .headers()
        .get(auth::headers::REQUEST_ID)
        .and_then(|v| v.to_str().ok())
        .filter(|v| valid_request_id(v))
        .map_or_else(|| Uuid::now_v7().to_string(), str::to_string);
    req.extensions_mut().insert(RequestId(id.clone()));
    let mut resp = next.run(req).await;
    if let Some(err) = resp.extensions_mut().remove::<ErrorBody>() {
        resp = render_error(resp, err, &id);
    }
    if let Ok(v) = HeaderValue::from_str(&id) {
        resp.headers_mut().insert(auth::headers::REQUEST_ID, v);
    }
    resp
}

/// Rejects a declared `Content-Length` over [`MAX_BODY`] before reading any of
/// the body. (The body limit on the extractor only trips as bytes arrive, so a
/// client that declares a huge body and sends nothing would otherwise hang.)
async fn reject_oversized(req: Request, next: Next) -> Response {
    let declared = req
        .headers()
        .get(header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.trim().parse::<u64>().ok());
    // Uploads stream and enforce their own, larger limit.
    let limit =
        if req.uri().path() == "/api/v1/uploads" { uploads_api::MAX_UPLOAD_BYTES } else { MAX_BODY as u64 };
    if declared.is_some_and(|n| n > limit) {
        return error_response(
            413,
            if limit == MAX_BODY as u64 {
                "Request body exceeds the 12 MB limit."
            } else {
                "Uploads are limited to 100 MiB for now."
            },
        );
    }
    next.run(req).await
}

/// Records each request's latency and status for `/metrics`. The path label
/// is the matched route pattern (`/api/v1/jobs/{id}`), never the raw path, so
/// ids cannot blow up the number of series.
async fn track_metrics(req: Request, next: Next) -> Response {
    let method = req.method().as_str().to_owned();
    let path = req
        .extensions()
        .get::<MatchedPath>()
        .map_or_else(|| "unmatched".to_owned(), |m| m.as_str().to_owned());
    let start = Instant::now();
    let resp = next.run(req).await;
    observability::RequestMetrics::request_duration(
        &method,
        &path,
        resp.status().as_u16(),
        start.elapsed().as_secs_f64(),
    );
    let request_id =
        resp.headers().get(auth::headers::REQUEST_ID).and_then(|v| v.to_str().ok()).unwrap_or("missing");
    tracing::info!(
        request_id,
        method,
        route = path,
        status = resp.status().as_u16(),
        duration_ms = start.elapsed().as_secs_f64() * 1000.0,
        "http request completed"
    );
    resp
}

/// CORS: headers only for configured origins, a 403 for preflights from any
/// other origin, and 204 for every preflight that passes.
async fn cors(State(st): State<AppState>, req: Request, next: Next) -> Response {
    let origin = req.headers().get(header::ORIGIN).cloned();
    let allowed = origin.as_ref().and_then(|o| o.to_str().ok()).is_some_and(|o| st.cfg.allows(o));
    let mut resp = if req.method() == Method::OPTIONS {
        if origin.is_some() && !allowed {
            error_response(403, "Origin not allowed.")
        } else {
            StatusCode::NO_CONTENT.into_response()
        }
    } else {
        next.run(req).await
    };
    if let (true, Some(origin)) = (allowed, origin) {
        let h = resp.headers_mut();
        h.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin);
        h.append(header::VARY, HeaderValue::from_static("Origin"));
        h.insert(header::ACCESS_CONTROL_ALLOW_METHODS, HeaderValue::from_static("GET, POST, OPTIONS"));
        h.insert(header::ACCESS_CONTROL_ALLOW_HEADERS, HeaderValue::from_static("Content-Type"));
        h.insert(header::ACCESS_CONTROL_MAX_AGE, HeaderValue::from_static("600"));
    }
    resp
}

fn now_secs() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64)
}

/// Verifies the proxy's HMAC signature (see [`auth`]) and puts the caller's
/// [`Identity`] in the request's extensions. Reads the body to hash it, then
/// hands the same bytes on.
async fn require_signature(State(st): State<AppState>, req: Request, next: Next) -> Response {
    let (parts, body) = req.into_parts();
    let Ok(bytes) = axum::body::to_bytes(body, MAX_BODY).await else {
        return error_response(400, "The request body is too large or was not received in full.");
    };
    let header = |name: &str| parts.headers.get(name).and_then(|v| v.to_str().ok());
    let signed = auth::SignedRequest {
        method: parts.method.as_str(),
        path_and_query: parts.uri.path_and_query().map_or_else(|| parts.uri.path(), |p| p.as_str()),
        user: header(auth::headers::USER),
        workspace: header(auth::headers::WORKSPACE),
        request_id: header(auth::headers::REQUEST_ID),
        timestamp: header(auth::headers::TIMESTAMP),
        signature: header(auth::headers::SIGNATURE),
        body: &bytes,
    };
    match auth::verify(st.cfg.engine_secret.expose(), &signed, now_secs()) {
        Ok(identity) => {
            let verified_user_identity = header(identity::HEADER).and_then(|raw| {
                let secret_str = std::env::var("ENGINE_SHARED_SECRET").ok()?;
                let secret = identity::Secret::new(&secret_str)?;
                identity::verify(raw, &secret, parts.method.as_str(), parts.uri.path(), now_secs()).ok()
            });
            mirror_identity(&st, &identity).await;
            let mut req = Request::from_parts(parts, Body::from(bytes));
            req.extensions_mut().insert(identity);
            if let Some(uid) = verified_user_identity {
                req.extensions_mut().insert(uid);
            }
            next.run(req).await
        }
        Err(reason) => error_response(401, reason),
    }
}

/// Makes sure the engine's `users` and `workspaces` tables hold the signed
/// caller (M1 task 1): the frontend owns accounts and workspaces in its own
/// database, and every engine table references the engine's copies. Runs once
/// per (user, workspace) pair per process. A user header that is not a UUID
/// (an API token with no user) mirrors only the workspace, matching the
/// `created_by: None` such callers get.
///
/// A database error is logged and the request goes on: routes that need the
/// database report their own error, and the others don't need the rows.
async fn mirror_identity(st: &AppState, identity: &Identity) {
    let (Some(pool), Some(workspace)) = (&st.db, identity.workspace) else { return };
    let key = (Uuid::parse_str(&identity.user).ok(), workspace);
    if st.mirrored.lock().is_ok_and(|seen| seen.contains(&key)) {
        return;
    }
    match spectra_db::identity::ensure_identity(pool, key.0, key.1).await {
        Ok(()) => {
            if let Ok(mut seen) = st.mirrored.lock() {
                if seen.len() >= MIRROR_CACHE_MAX {
                    seen.clear();
                }
                seen.insert(key);
            }
        }
        Err(error) => tracing::warn!(%error, %workspace, "could not mirror the signed identity"),
    }
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/// Parses a request body that must be a JSON object.
fn body_json(body: Result<Bytes, BytesRejection>) -> Result<Json, (u16, String)> {
    let bytes = body.map_err(|r| match r.status() {
        StatusCode::PAYLOAD_TOO_LARGE => (413, "Request body exceeds the 12 MB limit.".to_string()),
        s => (s.as_u16(), r.body_text()),
    })?;
    let text =
        std::str::from_utf8(&bytes).map_err(|_| engine::unprocessable("Request body must be UTF-8 JSON."))?;
    let j = Json::parse(text)
        .map_err(|e| engine::unprocessable(format!("Request body is not valid JSON: {e}")))?;
    if j.entries().is_err() {
        return Err(engine::unprocessable("Request body must be a JSON object."));
    }
    Ok(j)
}

/// Runs synchronous engine work on the blocking pool, bounded by the compute
/// semaphore so a burst of requests cannot pile up unbounded CPU work.
async fn compute(st: &AppState, work: impl FnOnce() -> Reply + Send + 'static) -> Response {
    let Ok(permit) = Arc::clone(&st.compute).try_acquire_owned() else {
        return error_response(503, "Server busy; try again.");
    };
    let joined = tokio::task::spawn_blocking(move || {
        let _permit = permit;
        work()
    })
    .await;
    match joined {
        Ok(reply) => respond(reply),
        Err(_) => error_response(500, "The engine failed while handling this request."),
    }
}

/// Like [`compute`], for work that builds its own response (success or error).
async fn compute_with(st: &AppState, work: impl FnOnce() -> Response + Send + 'static) -> Response {
    let Ok(permit) = Arc::clone(&st.compute).try_acquire_owned() else {
        return error_response(503, "Server busy; try again.");
    };
    let joined = tokio::task::spawn_blocking(move || {
        let _permit = permit;
        work()
    })
    .await;
    match joined {
        Ok(resp) => resp,
        Err(_) => error_response(500, "The engine failed while handling this request."),
    }
}

/// A POST route: parse the JSON body, then run `route` on the blocking pool.
async fn post_json(
    st: &AppState,
    body: Result<Bytes, BytesRejection>,
    route: fn(&Json) -> Reply,
) -> Response {
    match body_json(body) {
        Ok(j) => compute(st, move || route(&j)).await,
        Err((code, msg)) => error_response(code, msg),
    }
}

#[allow(clippy::unused_async)] // axum handlers are async fns
async fn root() -> Response {
    respond(Ok(Json::object()
        .with("message", Json::string("Spectra Labs API"))
        .with("version", Json::string(ENGINE_VERSION))))
}

/// Liveness.
#[utoipa::path(get, path = "/health", tag = "probes", responses((status = 200, description = "The process is up")))]
#[allow(clippy::unused_async)] // axum handlers are async fns
async fn health() -> Response {
    respond(Ok(Json::object()
        .with("status", Json::string("healthy"))
        .with("engine", Json::string("spectra-risk"))
        .with("engine_version", Json::string(ENGINE_VERSION))
        .with("cli_exists", Json::boolean(true))))
}

/// Readiness: 200 when both the database and at least one worker answer,
/// otherwise 503. Compose starts the API and worker together after migrations.
#[utoipa::path(get, path = "/ready", tag = "probes", responses(
    (status = 200, description = "The database and a worker are available"),
    (status = 503, description = "The database or worker is unavailable or not configured"),
))]
async fn ready(State(st): State<AppState>) -> Response {
    let (database, worker) = match &st.db {
        None => ("not_configured", "not_configured"),
        Some(pool) => match tokio::time::timeout(READY_TIMEOUT, spectra_db::ping(pool)).await {
            Ok(Ok(())) => {
                let alive = tokio::time::timeout(
                    READY_TIMEOUT,
                    spectra_db::jobs::workers_alive(pool, WORKER_ALIVE_WITHIN),
                )
                .await;
                let worker = match alive {
                    Ok(Ok(n)) if n > 0 => "ok",
                    Ok(Ok(_)) => "none_alive",
                    _ => "unavailable",
                };
                ("ok", worker)
            }
            _ => ("unavailable", "unavailable"),
        },
    };
    let ok = database == "ok" && worker == "ok";
    let body = Json::object().with("status", Json::string(if ok { "ready" } else { "not_ready" })).with(
        "checks",
        Json::object().with("database", Json::string(database)).with("worker", Json::string(worker)),
    );
    json_response(if ok { 200 } else { 503 }, body.dump())
}

/// Prometheus metrics (request latency by route and status, job counts and
/// durations). Unsigned like `/health`: keep the port private.
#[allow(clippy::unused_async)] // axum handlers are async fns
async fn prometheus_metrics() -> Response {
    match observability::render_metrics() {
        Some(text) => {
            (StatusCode::OK, [(header::CONTENT_TYPE, "text/plain; version=0.0.4; charset=utf-8")], text)
                .into_response()
        }
        None => error_response(503, "Metrics are not initialised in this process."),
    }
}

/// The OpenAPI description, for generating clients.
#[allow(clippy::unused_async)] // axum handlers are async fns
async fn openapi_json() -> Response {
    json_response(200, openapi::spec_json())
}

/// Sentry observability status.
#[utoipa::path(get, path = "/api/v1/observability/sentry", tag = "system",
    responses((status = 200, description = "Sentry observability status", body = crate::observability::SentryStatus)))]
#[allow(clippy::unused_async)]
async fn sentry_status_handler() -> Response {
    json_response(200, serde_json::to_string(&observability::sentry_status()).unwrap_or_default())
}

/// Sentry test delivery verification request.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, utoipa::ToSchema)]
pub struct SentryVerifyRequest {
    pub message: Option<String>,
}

/// Sentry test delivery verification.
#[utoipa::path(post, path = "/api/v1/observability/sentry/verify", tag = "system", request_body = Option<SentryVerifyRequest>,
    responses((status = 200, description = "Sentry test delivery outcome", body = crate::observability::SentryVerifyOutcome)))]
#[allow(clippy::unused_async)]
async fn sentry_verify_handler(body: Result<Bytes, BytesRejection>) -> Response {
    let req: Option<SentryVerifyRequest> = body.ok().and_then(|b| serde_json::from_slice(&b).ok());
    let msg = req.and_then(|r| r.message);
    let outcome = observability::verify_sentry_delivery(msg.as_deref());
    json_response(200, serde_json::to_string(&outcome).unwrap_or_default())
}

/// A risk metric for a portfolio.
#[utoipa::path(post, path = "/api/v1/risk", tag = "engine", request_body = crate::openapi::RiskRequest,
    responses((status = 200, description = "Risk report"), (status = 422, body = crate::openapi::ErrorDoc)))]
async fn risk_handler(State(st): State<AppState>, body: Result<Bytes, BytesRejection>) -> Response {
    post_json(&st, body, engine::risk).await
}

/// Regime detection and regime-conditional risk.
#[utoipa::path(post, path = "/api/v1/risk/regimes", tag = "engine", request_body = crate::openapi::RiskRegimesRequest,
    responses((status = 200, description = "Regime report"), (status = 422, body = crate::openapi::ErrorDoc)))]
async fn risk_regimes_handler(State(st): State<AppState>, body: Result<Bytes, BytesRejection>) -> Response {
    post_json(&st, body, engine::regimes).await
}

/// GARCH(1,1) volatility modeling and forecast.
#[utoipa::path(post, path = "/api/v1/risk/garch", tag = "engine", request_body = crate::openapi::RiskGarchRequest,
    responses((status = 200, description = "GARCH report"), (status = 422, body = crate::openapi::ErrorDoc)))]
async fn risk_garch_handler(State(st): State<AppState>, body: Result<Bytes, BytesRejection>) -> Response {
    post_json(&st, body, engine::garch).await
}

/// EVT Peaks-Over-Threshold tail risk estimation.
#[utoipa::path(post, path = "/api/v1/risk/evt", tag = "engine", request_body = crate::openapi::RiskEvtRequest,
    responses((status = 200, description = "EVT report"), (status = 422, body = crate::openapi::ErrorDoc)))]
async fn risk_evt_handler(State(st): State<AppState>, body: Result<Bytes, BytesRejection>) -> Response {
    post_json(&st, body, engine::evt).await
}

/// VaR backtesting (Kupiec, Christoffersen, Basel traffic light).
#[utoipa::path(post, path = "/api/v1/risk/backtest", tag = "engine", request_body = crate::openapi::RiskBacktestRequest,
    responses((status = 200, description = "VaR backtest report"), (status = 422, body = crate::openapi::ErrorDoc)))]
async fn risk_backtest_handler(State(st): State<AppState>, body: Result<Bytes, BytesRejection>) -> Response {
    post_json(&st, body, engine::backtest).await
}

/// Benchmark the engine on a portfolio.
#[utoipa::path(post, path = "/api/v1/benchmark", tag = "engine", request_body = crate::openapi::BenchmarkRequest,
    responses((status = 200, description = "Benchmark report"), (status = 422, body = crate::openapi::ErrorDoc)))]
async fn benchmark_handler(State(st): State<AppState>, body: Result<Bytes, BytesRejection>) -> Response {
    post_json(&st, body, engine::benchmark_route).await
}

/// Run a stress scenario on a portfolio.
#[utoipa::path(post, path = "/api/v1/stress", tag = "engine", request_body = crate::openapi::StressRequest,
    responses((status = 200, description = "Stress report"), (status = 422, body = crate::openapi::ErrorDoc)))]
async fn stress_handler(State(st): State<AppState>, body: Result<Bytes, BytesRejection>) -> Response {
    post_json(&st, body, engine::stress).await
}

/// Which risk metric names are computable (not the Prometheus metrics).
#[utoipa::path(get, path = "/api/v1/metrics", tag = "engine", responses((status = 200, description = "Metric names")))]
#[allow(clippy::unused_async)] // axum handlers are async fns
async fn metrics_handler() -> Response {
    respond(Ok(engine::metrics_route()))
}

/// A sample portfolio CSV.
#[utoipa::path(get, path = "/api/v1/sample-portfolio", tag = "engine", responses((status = 200, description = "`{csv}`")))]
#[allow(clippy::unused_async)] // axum handlers are async fns
async fn sample_portfolio() -> Response {
    respond(Ok(Json::object().with("csv", Json::string(SAMPLE_PORTFOLIO))))
}

// Telemetry samples /proc over a 100 ms window (and may run nvidia-smi), so it
// runs on the blocking pool too.
async fn telemetry_cpu(State(st): State<AppState>) -> Response {
    compute(&st, || Ok(telemetry::cpu())).await
}

async fn telemetry_workers(State(st): State<AppState>) -> Response {
    compute(&st, || Ok(telemetry::workers())).await
}

async fn telemetry_gpu(State(st): State<AppState>) -> Response {
    compute(&st, || Ok(telemetry::gpu())).await
}

#[allow(clippy::unused_async)] // axum handlers are async fns
async fn not_found() -> Response {
    error_response(404, "Not Found")
}

#[allow(clippy::unused_async)] // axum handlers are async fns
async fn method_not_allowed() -> Response {
    error_response(405, "Method not allowed.")
}

/// A route that answers 405 to other methods.
fn only(route: MethodRouter<AppState>) -> MethodRouter<AppState> {
    route.fallback(method_not_allowed)
}

/// The engine routes under `prefix` (`/api/v1`, or the old `/api`).
fn engine_routes(prefix: &str) -> Router<AppState> {
    Router::new()
        .route(&format!("{prefix}/risk"), only(post(risk_handler)))
        .route(&format!("{prefix}/risk/regimes"), only(post(risk_regimes_handler)))
        .route(&format!("{prefix}/risk/garch"), only(post(risk_garch_handler)))
        .route(&format!("{prefix}/risk/evt"), only(post(risk_evt_handler)))
        .route(&format!("{prefix}/risk/backtest"), only(post(risk_backtest_handler)))
        .route(&format!("{prefix}/benchmark"), only(post(benchmark_handler)))
        .route(&format!("{prefix}/stress"), only(post(stress_handler)))
        .route(&format!("{prefix}/metrics"), only(get(metrics_handler)))
        .route(&format!("{prefix}/sample-portfolio"), only(get(sample_portfolio)))
        .route(&format!("{prefix}/telemetry/cpu"), only(get(telemetry_cpu)))
        .route(&format!("{prefix}/telemetry/workers"), only(get(telemetry_workers)))
        .route(&format!("{prefix}/telemetry/gpu"), only(get(telemetry_gpu)))
        .route(&format!("{prefix}/alpaca"), any(broker_api::alpaca_proxy))
        .route(&format!("{prefix}/alpaca/{{*rest}}"), any(broker_api::alpaca_proxy))
        .route(&format!("{prefix}/broker/venues/order"), only(post(broker_api::handle_venue_order)))
        .route(
            &format!("{prefix}/broker/venues/specs/{{venue}}/{{symbol}}"),
            only(get(broker_api::handle_venue_specs)),
        )
        .route(
            &format!("{prefix}/broker/venues/options-support/{{venue}}"),
            only(get(broker_api::handle_venue_options_support)),
        )
        .route(&format!("{prefix}/broker/venues/reconcile"), only(post(broker_api::handle_venue_reconcile)))
        .route(
            &format!("{prefix}/broker/venues/funding-payment"),
            only(post(broker_api::handle_venue_funding_payment)),
        )
        .route(
            &format!("{prefix}/broker/venues/options-greeks"),
            only(post(broker_api::handle_venue_options_greeks)),
        )
        .route(
            &format!("{prefix}/broker/indian/status"),
            only(get(indian_broker_api::handle_indian_broker_status)),
        )
        .route(
            &format!("{prefix}/broker/indian/account"),
            only(get(indian_broker_api::handle_indian_broker_account)),
        )
        .route(
            &format!("{prefix}/broker/indian/kill-switch"),
            only(post(indian_broker_api::handle_indian_kill_switch)),
        )
        .route(
            &format!("{prefix}/broker/indian/order/preview"),
            only(post(indian_broker_api::handle_indian_order_preview)),
        )
        .route(
            &format!("{prefix}/broker/indian/order/execute"),
            only(post(indian_broker_api::handle_indian_order_execute)),
        )
        .route(
            &format!("{prefix}/broker/indian/options/chain"),
            only(post(indian_broker_api::handle_indian_option_chain)),
        )
        .route(
            &format!("{prefix}/data/indian-lake/catalog"),
            only(get(indian_lake_api::list_indian_lake_catalog)),
        )
        .route(
            &format!("{prefix}/data/indian-lake/sync"),
            only(post(indian_lake_api::sync_indian_lake_dataset)),
        )
        .route(
            &format!("{prefix}/data/indian-lake/replay"),
            only(post(indian_lake_api::replay_indian_lake_dataset)),
        )
        .route(
            &format!("{prefix}/strategy-templates"),
            only(get(strategy_templates_api::list_strategy_templates)),
        )
        .route(
            &format!("{prefix}/strategy-templates/{{id}}"),
            only(
                get(strategy_templates_api::get_strategy_template)
                    .put(strategy_templates_api::forbid_template_mutation)
                    .delete(strategy_templates_api::forbid_template_mutation),
            ),
        )
        .route(
            &format!("{prefix}/strategy-templates/{{id}}/clone"),
            only(post(strategy_templates_api::clone_strategy_template)),
        )
        .route(
            &format!("{prefix}/strategy-templates/{{id}}/verify-customization"),
            only(post(strategy_templates_api::verify_template_customization)),
        )
}

/// The queued-job routes (`/api/v1` only; there was never an `/api` version).
fn job_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/jobs", only(get(jobs_api::list_jobs).post(jobs_api::create_job)))
        .route("/api/v1/jobs/{id}", only(get(jobs_api::get_job)))
        .route("/api/v1/jobs/{id}/cancel", only(post(jobs_api::cancel_job)))
}

fn registry_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/v1/experiments",
            only(get(registry_api::list_experiments).post(registry_api::create_experiment)),
        )
        .route(
            "/api/v1/experiments/{id}",
            only(get(registry_api::get_experiment).patch(registry_api::patch_experiment)),
        )
        .route("/api/v1/experiments/{id}/lineage", only(get(registry_api::get_lineage)))
        .route(
            "/api/v1/experiments/{id}/notes",
            only(get(registry_api::list_experiment_notes).post(registry_api::add_experiment_note)),
        )
        .route("/api/v1/experiments/{id}/runs", only(post(registry_api::create_backtest)))
        .route("/api/v1/runs", only(get(registry_api::list_runs).post(registry_api::create_run)))
        .route("/api/v1/runs/{id}", only(get(registry_api::get_run)))
        .route("/api/v1/runs/{id}/notes", only(post(registry_api::add_run_note)))
        .route("/api/v1/runs/{id}/artifacts/{kind}", only(get(registry_api::get_run_artifact)))
        .route("/api/v1/registry/verify", only(get(registry_api::verify)))
        .route("/api/v1/registry/export", only(get(registry_api::export_jsonl)))
        .route("/api/v1/registry/import", only(post(registry_api::import_jsonl)))
        .route("/api/v1/me/runs", only(get(registry_api::list_my_runs)))
        .route("/api/v1/me/runs/{id}/hide", only(post(registry_api::hide_my_run)))
}

/// Strategy Survival Lab reports and saved workspace presets.
fn survival_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/runs/{id}/survival", only(get(survival_api::list_for_run).post(survival_api::start)))
        .route("/api/v1/survival/{id}", only(get(survival_api::get)))
        .route("/api/v1/survival/{id}/text", only(get(survival_api::text)))
        .route(
            "/api/v1/survival/presets",
            only(get(survival_api::list_presets).post(survival_api::create_preset)),
        )
        .route("/api/v1/survival/presets/{id}", only(patch(survival_api::update_preset)))
}

/// Backtests, datasets, and built-in strategies (`/api/v1` only).
fn backtest_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/v1/backtests",
            only(
                get(backtests_api::list_backtests)
                    .post(backtests_api::create_backtest)
                    .delete(backtests_api::clear_backtests),
            ),
        )
        .route("/api/v1/backtests/{id}", only(get(backtests_api::get_backtest)))
        .route("/api/v1/backtests/{id}/cancel", only(post(backtests_api::cancel_backtest)))
        .route("/api/v1/backtests/{id}/series", only(get(backtests_api::backtest_series)))
        .route("/api/v1/backtests/{id}/attribution", only(get(backtests_api::backtest_attribution)))
        .route("/api/v1/backtests/{id}/tear-sheet", only(get(backtests_api::backtest_tear_sheet)))
        .route(
            "/api/v1/backtests/{id}/tear-sheet/export",
            only(get(backtests_api::backtest_tear_sheet_export)),
        )
        .route("/api/v1/backtests/{id}/monthly-returns", only(get(backtests_api::backtest_monthly_returns)))
        .route("/api/v1/backtests/{id}/monthly_returns", only(get(backtests_api::backtest_monthly_returns)))
        .route("/api/v1/backtests/{id}/artifacts/{kind}", only(get(backtests_api::backtest_artifact)))
        .route("/api/v1/datasets", only(get(backtests_api::list_datasets)))
        .route("/api/v1/datasets/preview", only(post(datasets_api::preview)))
        .route("/api/v1/datasets/ingest", only(post(datasets_api::ingest)))
        .route(
            "/api/v1/datasets/{id}",
            only(get(datasets_api::get_dataset).patch(datasets_api::update_dataset)),
        )
        .route(
            "/api/v1/datasets/versions/{id}",
            only(get(datasets_api::get_version).delete(datasets_api::delete_version)),
        )
        .route("/api/v1/datasets/versions/{id}/runs", only(get(datasets_api::version_runs)))
        .route("/api/v1/datasets/versions/{id}/bars", only(get(datasets_api::bars)))
        .route("/api/v1/datasets/versions/{id}/derive", only(post(datasets_api::derive_version)))
        .route("/api/v1/datasets/versions/{id}/export", only(get(datasets_api::export_version)))
        .route("/api/v1/calendars", only(get(datasets_api::list_calendars)))
        .route(
            "/api/v1/corporate-actions",
            only(
                get(corporate_actions_api::list_corporate_action_sets)
                    .post(corporate_actions_api::create_corporate_action_set),
            ),
        )
        .route(
            "/api/v1/corporate-actions/{id}",
            only(
                get(corporate_actions_api::get_corporate_action_set)
                    .delete(corporate_actions_api::delete_corporate_action_set),
            ),
        )
        .route(
            "/api/v1/instruments",
            only(get(instruments_api::list_instruments).post(instruments_api::create_instrument)),
        )
        .route("/api/v1/instruments/{symbol}", only(delete(instruments_api::delete_instrument)))
        .route(
            "/api/v1/base-currency",
            only(get(instruments_api::get_base_currency).put(instruments_api::put_base_currency)),
        )
        .route(
            "/api/v1/fx-rates",
            only(get(instruments_api::list_fx_rates).post(instruments_api::put_fx_rates)),
        )
        .route("/api/v1/curves", only(get(instruments_api::list_curves).post(instruments_api::put_curves)))
        .route("/api/v1/curves/{name}", only(delete(instruments_api::delete_curve)))
        .route("/api/v1/pricing/bond", only(post(pricing_api::price_bond)))
        .route("/api/v1/pricing/option", only(post(pricing_api::price_option)))
        .route("/api/v1/pricing/curve", only(post(pricing_api::build_curve)))
        .route("/api/v1/pricing/swap", only(post(pricing_api::price_swap)))
        .route(
            "/api/v1/symbol-changes",
            only(get(lifecycle_api::list_symbol_changes).post(lifecycle_api::create_symbol_change)),
        )
        .route("/api/v1/symbol-changes/{id}", only(delete(lifecycle_api::delete_symbol_change)))
        .route(
            "/api/v1/delistings",
            only(get(lifecycle_api::list_delistings).post(lifecycle_api::create_delisting)),
        )
        .route("/api/v1/delistings/{id}", only(delete(lifecycle_api::delete_delisting)))
        .route(
            "/api/v1/universes",
            only(get(lifecycle_api::list_universes).post(lifecycle_api::create_universe)),
        )
        .route(
            "/api/v1/universes/{id}",
            only(get(lifecycle_api::get_universe).delete(lifecycle_api::delete_universe)),
        )
        .route(
            "/api/v1/universes/{id}/members",
            only(get(lifecycle_api::list_universe_members).post(lifecycle_api::add_universe_member)),
        )
        .route("/api/v1/universes/{id}/as-of", only(get(lifecycle_api::resolve_universe_as_of)))
        .route(
            "/api/v1/providers/configs",
            only(get(providers_api::list_provider_configs).post(providers_api::upsert_provider_config)),
        )
        .route(
            "/api/v1/providers/configs/{id}",
            only(get(providers_api::get_provider_config).delete(providers_api::delete_provider_config)),
        )
        .route(
            "/api/v1/datasets/{id}/refresh-schedule",
            only(
                get(providers_api::get_refresh_schedule)
                    .post(providers_api::upsert_refresh_schedule)
                    .delete(providers_api::delete_refresh_schedule),
            ),
        )
        .route("/api/v1/datasets/{id}/refresh", only(post(providers_api::trigger_refresh)))
        .route("/api/v1/strategies/builtin", only(get(backtests_api::builtin_strategies)))
        .route(
            "/api/v1/strategies",
            only(get(strategies_api::list_strategies).post(strategies_api::create_strategy)),
        )
        .route("/api/v1/strategies/validate", only(post(strategies_api::validate_strategy_code)))
        .route("/api/v1/strategies/{id}", only(get(strategies_api::get_strategy)))
        .route(
            "/api/v1/strategies/{id}/draft",
            only(get(strategies_api::get_strategy_draft).put(strategies_api::save_strategy_draft)),
        )
        .route("/api/v1/strategies/{id}/diff", only(get(strategies_api::diff_strategy_versions)))
        .route("/api/v1/strategies/{id}/versions", only(post(strategies_api::save_strategy_version)))
        .route("/api/v1/strategies/versions/{id}", only(get(strategies_api::get_strategy_version)))
        .route(
            "/api/v1/strategies/{id}/versions/{version_id}/parameter_sets",
            only(get(strategies_api::list_parameter_sets).post(strategies_api::create_parameter_set)),
        )
        .route("/api/v1/strategies/parameter_sets/{id}", only(get(strategies_api::get_parameter_set)))
}

/// The upload route streams after validating its declared body hash.
fn upload_routes() -> Router<AppState> {
    Router::new().route("/api/v1/uploads", only(post(uploads_api::upload)))
}

/// Resumable upload sessions, including binary chunk writes.
fn session_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/uploads/limits", only(get(sessions_api::limits)))
        .route("/api/v1/uploads/sessions", only(post(sessions_api::create)))
        .route("/api/v1/uploads/sessions/{id}", only(get(sessions_api::get).delete(sessions_api::abort)))
        .route("/api/v1/uploads/sessions/{id}/chunk", only(put(sessions_api::chunk)))
        .route("/api/v1/uploads/sessions/{id}/complete", only(post(sessions_api::complete)))
}

/// Module 4: Parameter Sweeps, Walk-Forward Validation, Overfitting Diagnostics, Holdout Vault.
fn optimization_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/optimization/sweep", only(post(optimization_api::queue_sweep)))
        .route("/api/v1/optimization/sweeps", only(get(optimization_api::list_sweeps)))
        .route("/api/v1/optimization/sweep/{id}", only(get(optimization_api::get_sweep)))
        .route("/api/v1/optimization/sweep/{id}/export", only(get(optimization_api::export_sweep)))
        .route(
            "/api/v1/optimization/walkforward",
            only(get(optimization_api::list_walk_forwards).post(optimization_api::queue_walk_forward)),
        )
        .route("/api/v1/optimization/walkforward/{id}", only(get(optimization_api::get_walk_forward)))
        .route("/api/v1/optimization/overfitting", only(post(optimization_api::compute_overfitting)))
        .route("/api/v1/optimization/holdout", only(get(optimization_api::list_holdouts)))
        .route("/api/v1/optimization/holdout/seal", only(post(optimization_api::seal_holdout)))
        .route("/api/v1/optimization/holdout/{id}", only(get(optimization_api::get_holdout)))
        .route("/api/v1/optimization/holdout/{id}/evaluate", only(post(optimization_api::evaluate_holdout)))
}

/// Module 8: Risk Center and Enforcement.
fn risk_center_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/risk/limits", only(get(risk_center_api::get_limits).put(risk_center_api::put_limits)))
        .route("/api/v1/risk/check", only(post(risk_center_api::pre_trade_check)))
        .route(
            "/api/v1/risk/kill-switch",
            only(get(risk_center_api::get_kill_switches).post(risk_center_api::set_kill_switch)),
        )
        .route("/api/v1/risk/audit", only(get(risk_center_api::list_audit)))
        .route("/api/v1/risk/metrics", only(get(risk_center_api::get_metrics)))
        .route(
            "/api/v1/risk/positions",
            only(get(risk_center_api::get_positions).put(risk_center_api::put_position)),
        )
        .route(
            "/api/v1/risk/balance",
            only(get(risk_center_api::get_balance).put(risk_center_api::put_balance)),
        )
        .route("/api/v1/risk/exposure-history", only(get(risk_center_api::get_exposure_history)))
        .route("/api/v1/risk/alerts", only(get(risk_center_api::get_alerts)))
        .route("/api/v1/risk/alerts/dispatch", only(post(risk_center_api::dispatch_alerts)))
        .route("/api/v1/risk/replay/{decision_id}", only(post(risk_center_api::replay_decision)))
        .route("/api/v1/enterprise/status", only(get(enterprise_api::enterprise_status)))
        .route("/api/v1/enterprise/rbac/roles", only(get(enterprise_api::rbac_roles)))
        .route(
            "/api/v1/enterprise/approvals",
            only(get(enterprise_api::list_approvals).post(enterprise_api::create_approval)),
        )
        .route("/api/v1/enterprise/approvals/{id}/submit", only(post(enterprise_api::submit_approval)))
        .route("/api/v1/enterprise/approvals/{id}/decision", only(post(enterprise_api::decide_approval)))
        .route("/api/v1/enterprise/approvals/{id}/execute", only(post(enterprise_api::execute_approval)))
        .route("/api/v1/enterprise/approvals/check", only(post(enterprise_api::maker_checker_approve)))
        .route("/api/v1/enterprise/audit/siem", only(post(enterprise_api::export_siem)))
        .route("/api/v1/enterprise/model-cards/validate", only(post(enterprise_api::validate_model_card)))
        .route("/api/v1/enterprise/eod-batch/run", only(post(enterprise_api::run_eod_batch)))
        .route("/api/v1/enterprise/fix/stage", only(post(enterprise_api::stage_fix_orders)))
        .route("/api/v1/enterprise/compliance/check", only(post(enterprise_api::check_mandate_compliance)))
        .route("/api/v1/enterprise/allocations/split", only(post(enterprise_api::split_allocations)))
        .route("/api/v1/enterprise/reconcile/custody", only(post(enterprise_api::reconcile_custody)))
        .route("/api/v1/enterprise/regulatory/basel-pack", only(post(enterprise_api::basel_regulatory_pack)))
        .route("/api/v1/intelligence/providers", only(get(market_intelligence_api::providers_status)))
        .route("/api/v1/intelligence/trending", only(get(market_intelligence_api::trending_news)))
        .route("/api/v1/intelligence/stocks-in-news", only(get(market_intelligence_api::stocks_in_news)))
        .route("/api/v1/intelligence/company", only(get(market_intelligence_api::company_intelligence)))
        .route("/api/v1/intelligence/events", only(get(market_intelligence_api::corporate_events)))
        .route("/api/v1/risk/credit/analyze", only(post(credit_risk_api::analyze)))
        .route("/api/v1/risk/credit/stress", only(post(credit_risk_api::stress)))
        .route("/api/v1/risk/credit/sample", only(get(credit_risk_api::sample)))
        .route("/api/v1/risk/credit/methodology", only(get(credit_risk_api::methodology)))
        .route("/api/v1/risk/counterparty/analyze", only(post(counterparty_risk_api::analyze)))
        .route("/api/v1/risk/counterparty/stress", only(post(counterparty_risk_api::stress)))
        .route("/api/v1/risk/counterparty/sample", only(get(counterparty_risk_api::sample)))
        .route("/api/v1/risk/counterparty/methodology", only(get(counterparty_risk_api::methodology)))
        .route("/api/v1/risk/spread/analyze", only(post(credit_spread_api::analyze)))
        .route("/api/v1/risk/spread/stress", only(post(credit_spread_api::stress)))
        .route("/api/v1/risk/spread/sample", only(get(credit_spread_api::sample)))
        .route("/api/v1/risk/spread/methodology", only(get(credit_spread_api::methodology)))
        .route("/api/v1/risk/unified-overview", only(get(credit_spread_api::unified_overview)))
}

fn alerts_protected_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/v1/alerts/preferences",
            only(get(alerts_api::get_preferences).put(alerts_api::update_preferences)),
        )
        .route(
            "/api/v1/alerts/rules",
            only(get(alerts_api::list_alert_rules).post(alerts_api::create_alert_rule)),
        )
        .route(
            "/api/v1/alerts/rules/{id}",
            only(
                get(alerts_api::get_alert_rule)
                    .put(alerts_api::update_alert_rule)
                    .delete(alerts_api::delete_alert_rule),
            ),
        )
        .route("/api/v1/alerts/rules/dry-run", only(post(alerts_api::dry_run_rule_endpoint)))
        .route("/api/v1/alerts/rules/{id}/dry-run", only(post(alerts_api::dry_run_saved_rule_endpoint)))
        .route("/api/v1/alerts/rules/scan-now", only(post(alerts_api::trigger_scanner_now)))
        .route(
            "/api/v1/me/alerts/preferences",
            only(get(alerts_api::get_preferences).put(alerts_api::update_preferences)),
        )
        .route("/api/v1/alerts/history", only(get(alerts_api::get_history)))
        .route("/api/v1/me/alerts/history", only(get(alerts_api::get_history)))
        .route("/api/v1/alerts/inbox", only(get(alerts_api::get_inbox).post(alerts_api::mark_all_inbox_read)))
        .route("/api/v1/me/alerts/inbox", only(get(alerts_api::get_inbox)))
        .route("/api/v1/alerts/inbox/unread-count", only(get(alerts_api::get_inbox_unread_count)))
        .route("/api/v1/alerts/inbox/read-all", only(post(alerts_api::mark_all_inbox_read)))
        .route("/api/v1/alerts/inbox/{id}/read", only(post(alerts_api::mark_inbox_read)))
        .route("/api/v1/alerts/telegram/pair", only(post(alerts_api::pair_telegram)))
        .route("/api/v1/alerts/telegram/status", only(get(alerts_api::get_telegram_status)))
        .route("/api/v1/alerts/telegram/disconnect", only(post(alerts_api::disconnect_telegram)))
        .route("/api/v1/alerts/telegram/test", only(post(alerts_api::test_telegram)))
        .route("/api/v1/alerts/webpush/vapid-key", only(get(alerts_api::get_webpush_vapid_key)))
        .route(
            "/api/v1/alerts/webpush/subscribe",
            only(post(alerts_api::subscribe_webpush).delete(alerts_api::unsubscribe_webpush)),
        )
        .route(
            "/api/v1/alerts/webhooks",
            only(get(webhook_api::list_webhooks).post(webhook_api::create_webhook)),
        )
        .route("/api/v1/alerts/webhooks/{id}", only(delete(webhook_api::delete_webhook)))
        .route("/api/v1/alerts/webhooks/{id}/rotate", only(post(webhook_api::rotate_webhook_secret)))
        .route("/api/v1/alerts/webhooks/{id}/test", only(post(webhook_api::test_webhook_delivery)))
}

fn alerts_public_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/v1/alerts/unsubscribe",
            only(get(alerts_api::unsubscribe_get).post(alerts_api::unsubscribe_post)),
        )
        .route("/api/v1/alerts/telegram/webhook", only(post(alerts_api::telegram_bot_webhook)))
}

/// Module 9: Paper Trading.
fn user_state_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/me/state", only(get(user_state_api::get_all)))
        .route("/api/v1/me/state/import", only(post(user_state_api::import)))
        .route("/api/v1/me/state/{key}", only(put(user_state_api::put_state)))
        .route(
            "/api/v1/me/sandbox/orders",
            only(
                get(user_state_api::list_sandbox_orders)
                    .post(user_state_api::append_sandbox_order)
                    .delete(user_state_api::clear_sandbox_orders),
            ),
        )
        .route("/api/v1/me/sandbox/orders/{id}", only(patch(user_state_api::update_sandbox_order)))
        .route("/api/v1/me/sandbox/transact", only(post(user_state_api::transact_sandbox)))
}

fn paper_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/paper/account", only(get(paper_api::get_account)))
        .route("/api/v1/paper/attribution", only(get(paper_api::get_paper_attribution)))
        .route("/api/v1/paper/attribution/workspace", only(get(paper_api::get_workspace_paper_attribution)))
        .route("/api/v1/paper/strategy", only(get(paper_api::get_paper_lab_strategy)))
        .route("/api/v1/paper/account/reset", only(post(paper_api::reset_account)))
        .route("/api/v1/paper/orders", only(get(paper_api::list_orders).post(paper_api::create_order)))
        .route("/api/v1/paper/orders/{id}", only(get(paper_api::get_order)))
        .route("/api/v1/paper/step", only(post(paper_api::step_strategy)))
        .route("/api/v1/paper/sync", only(post(paper_api::sync_paper_orders)))
        .route("/api/v1/paper/reconcile", only(get(paper_api::reconcile_paper_positions)))
        .route("/api/v1/paper/gap/analyze", only(post(gap_api::handle_analyze_gap)))
        .route("/api/v1/paper/gap/reports", only(get(gap_api::handle_list_gap_reports)))
        .route("/api/v1/paper/gap/reports/{id}", only(get(gap_api::handle_get_gap_report)))
        .route("/api/v1/paper/gap/reports/{id}/export", only(get(gap_api::handle_export_gap_report)))
        .route("/api/v1/paper/gap/digest", only(get(gap_api::handle_get_gap_digest)))
        .route("/api/v1/paper/gap/digest/dispatch", only(post(gap_api::handle_dispatch_gap_digest)))
}

/// M15: saved portfolios with target weights.
fn portfolio_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/v1/portfolios",
            only(get(portfolios_api::list_portfolios).post(portfolios_api::create_portfolio)),
        )
        .route(
            "/api/v1/portfolios/{id}",
            only(
                get(portfolios_api::get_portfolio)
                    .put(portfolios_api::update_portfolio)
                    .delete(portfolios_api::delete_portfolio),
            ),
        )
        .route(
            "/api/v1/portfolios/{id}/runs",
            only(get(portfolio_runs_api::list_portfolio_runs).post(portfolio_runs_api::run_portfolio)),
        )
        .route("/api/v1/portfolios/{id}/dividends", only(get(dividend_cashflows::get_portfolio_dividends)))
        .route(
            "/api/v1/portfolios/{id}/simulate-cashflows",
            only(post(dividend_cashflows::simulate_portfolio_cashflows)),
        )
        .route("/api/v1/portfolio-runs/{id}", only(get(portfolio_runs_api::get_portfolio_run)))
        .route("/api/v1/portfolio-runs/{id}/report", only(get(portfolio_runs_api::portfolio_run_report)))
}

/// Module 16: versioned reports.
fn report_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/reports", only(get(reports_api::list_reports)))
        .route("/api/v1/reports/{report_id}/versions", only(get(reports_api::list_versions)))
        .route("/api/v1/reports/{report_id}/versions/{version}", only(get(reports_api::download_version)))
}

/// Module 12: Alpha Workbench signal tests, signal library, and gate verification.
fn alpha_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/v1/alpha/signal-tests",
            only(get(alpha_api::handle_list_signal_tests).post(alpha_api::handle_run_signal_test)),
        )
        .route("/api/v1/alpha/signal-tests/{id}", only(get(alpha_api::handle_get_signal_test)))
        .route("/api/v1/alpha/signal-tests/{id}/export", only(get(alpha_api::handle_export_signal_test)))
        .route(
            "/api/v1/alpha/signals",
            only(get(alpha_api::handle_list_signals).post(alpha_api::handle_save_signal)),
        )
        .route("/api/v1/alpha/signals/{signal_id}", only(get(alpha_api::handle_get_signal)))
        .route(
            "/api/v1/alpha/signals/{signal_id}/versions",
            only(get(alpha_api::handle_list_signal_versions)),
        )
        .route(
            "/api/v1/alpha/signals/{signal_id}/versions/{version}",
            only(get(alpha_api::handle_get_signal_version)),
        )
        .route("/api/v1/alpha/m42/sentiment", only(get(alpha_api::handle_get_m42_sentiment)))
}

fn company_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/company/profile", only(get(company_api::profile)))
        .route("/api/v1/company/peers", only(get(company_api::peers)))
        .route("/api/v1/company/valuation-history", only(get(company_api::valuation_history)))
}

fn fundamentals_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/fundamentals", only(get(fundamentals_api::facts)))
        .route("/api/v1/fundamentals/events", only(get(fundamentals_api::events)))
        .route("/api/v1/fundamentals/statement", only(get(fundamentals_api::statement)))
        .route("/api/v1/fundamentals/refresh", only(post(fundamentals_api::refresh)))
        .route("/api/v1/fundamentals/loads", only(get(fundamentals_api::list_loads)))
        .route("/api/v1/fundamentals/quarantine", only(get(fundamentals_api::list_quarantine)))
        .route(
            "/api/v1/fundamentals/schedule",
            only(
                get(fundamentals_api::get_schedule)
                    .put(fundamentals_api::put_schedule)
                    .delete(fundamentals_api::delete_schedule),
            ),
        )
}

fn indicator_routes() -> Router<AppState> {
    Router::new().route("/api/v1/indicators", only(get(indicators_api::indicators_handler)))
}

fn chart_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/v1/charts/{chart_id}/drawings",
            only(get(chart_drawings_api::list_drawings).post(chart_drawings_api::create_drawing)),
        )
        .route(
            "/api/v1/drawings/{id}",
            only(put(chart_drawings_api::update_drawing).delete(chart_drawings_api::delete_drawing)),
        )
        .route("/api/v1/charts/compare", only(get(chart_drawings_api::compare_symbols)))
        .route(
            "/api/v1/chart-templates",
            only(get(chart_drawings_api::list_templates).post(chart_drawings_api::create_template)),
        )
        .route(
            "/api/v1/chart-templates/{id}",
            only(get(chart_drawings_api::get_template).delete(chart_drawings_api::delete_template)),
        )
}

async fn admin_get_kill_switch(
    State(st): State<AppState>,
    identity: Option<axum::extract::Extension<identity::Identity>>,
) -> Response {
    // Only a verified platform identity (`identity::Identity`, from the proxy's signed
    // X-Spectra-Identity) may use these; without one the answer is 403, never a 500.
    if !identity.is_some_and(|i| i.platform_admin) {
        return error_with_code(403, "forbidden", "requires platform admin role");
    }
    let status_json = serde_json::to_string(&st.kill_switch.status()).unwrap_or_else(|_| "{}".to_string());
    json_response(200, status_json)
}

async fn admin_post_kill_switch(
    State(st): State<AppState>,
    identity: Option<axum::extract::Extension<identity::Identity>>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let Some(axum::extract::Extension(identity)) = identity.filter(|i| i.platform_admin) else {
        return error_with_code(403, "forbidden", "requires platform admin role");
    };
    let bytes = match body {
        Ok(b) => b,
        Err(e) => return error_response(400, format!("invalid request body: {e}")),
    };
    let req: kill_switch::SetKillSwitchRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("failed to parse payload: {e}")),
    };
    if let Some(r) =
        crate::text_too_long("reason", req.reason.as_deref().unwrap_or(""), crate::text_limits::NOTE)
    {
        return r;
    }
    let (webhooks, user_code) = match (req.webhooks_disabled, req.user_code_disabled) {
        (Some(w), Some(u)) => (w, u),
        _ => (req.active, req.active),
    };
    // Stored first, so every API instance and worker picks it up (kill_switch::SYNC_INTERVAL);
    // this instance applies it at once.
    if let Some(pool) = &st.db {
        let row = spectra_db::kill_switch::KillSwitchRow {
            webhooks_disabled: webhooks,
            user_code_disabled: user_code,
            reason: req.reason.clone(),
            updated_by: Some(identity.user_id.clone()),
            updated_at: None,
        };
        if let Err(e) = spectra_db::kill_switch::set(pool, &row).await {
            tracing::error!(error = %e, "kill switch: could not store the new state");
            return error_response(503, "The kill switch could not be stored; nothing was changed.");
        }
    }
    st.kill_switch.set_granular(webhooks, user_code, req.reason, Some(identity.user_id));
    let status_json = serde_json::to_string(&st.kill_switch.status()).unwrap_or_else(|_| "{}".to_string());
    json_response(200, status_json)
}

fn screens_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/screens", only(get(screens_api::list_screens).post(screens_api::create_screen)))
        .route("/api/v1/screens/{id}", only(get(screens_api::get_screen).post(screens_api::save_version)))
        .route("/api/v1/screens/{id}/versions", only(get(screens_api::list_versions)))
        .route("/api/v1/screens/{id}/versions/{version}", only(get(screens_api::get_version)))
        .route("/api/v1/screens/{id}/run", only(post(screens_api::run_screen)))
        .route("/api/v1/screens/{id}/runs", only(get(screens_api::list_runs)))
        .route("/api/v1/screens/{id}/runs/{run_id}", only(get(screens_api::get_run)))
        .route("/api/v1/screens/{id}/runs/{run_id}/csv", only(get(screens_api::export_run_csv)))
}

fn admin_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/admin/kill-switch", only(get(admin_get_kill_switch).post(admin_post_kill_switch)))
        .route("/api/v1/admin/alerts/failed", only(get(alerts_api::get_admin_failed_deliveries)))
}

fn billing_protected_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/billing/plans", only(get(billing_api::get_plans)))
        .route("/api/v1/billing/subscription", only(get(billing_api::get_subscription)))
        .route("/api/v1/billing/subscription/create", only(post(billing_api::create_subscription)))
        .route("/api/v1/billing/subscription/trial", only(post(billing_api::start_free_trial)))
        .route("/api/v1/billing/subscription/verify", only(post(billing_api::verify_subscription)))
        .route("/api/v1/billing/subscription/cancel", only(post(billing_api::cancel_subscription)))
        .route(
            "/api/v1/billing/profile",
            only(get(billing_api::get_billing_profile).post(billing_api::update_billing_profile)),
        )
        .route("/api/v1/billing/invoices", only(get(billing_api::list_invoices)))
        .route("/api/v1/billing/invoices/{id}", only(get(billing_api::get_invoice)))
}

fn billing_public_routes() -> Router<AppState> {
    Router::new().route("/api/v1/billing/webhook/razorpay", only(post(billing_api::handle_razorpay_webhook)))
}

fn macro_routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/macro/premarket-cues", only(get(macro_cues_api::get_premarket_cues)))
        .route("/api/v1/macro/series", only(get(macro_api::get_macro_series)))
        .route("/api/v1/macro/sensitivity-matrix", only(post(macro_api::post_sensitivity_matrix)))
        .route("/api/v1/macro/fred/sync", only(post(macro_api::post_sync_fred)))
        .route("/api/v1/macro/regime", only(get(macro_api::get_macro_regime)))
}

/// The application. `db` is checked by `/ready`; pass `None` where there is
/// no database (unit tests), and `/ready` reports 503.
pub fn router(cfg: ApiConfig, db: Option<PgPool>) -> Router {
    let kill_switch = kill_switch::KillSwitch::new();
    if let (Some(pool), Ok(_)) = (&db, tokio::runtime::Handle::try_current()) {
        kill_switch.keep_in_sync(pool.clone(), kill_switch::SYNC_INTERVAL);
    }
    let outbound = outbound::OutboundClient::new(kill_switch.clone()).expect("outbound client build");
    let quotas = quotas::QuotaTracker::new();
    let screen_store = screens_api::ScreenStore::new();
    let st = AppState {
        cfg: Arc::new(cfg),
        compute: Arc::new(Semaphore::new(MAX_CONCURRENT_COMPUTE)),
        db,
        mirrored: Arc::new(Mutex::new(HashSet::new())),
        charted: Arc::new(Mutex::new(Vec::new())),
        kill_switch: kill_switch.clone(),
        outbound,
        quotas,
        screen_store,
        sandbox: sandbox::WasmSandbox::new(sandbox::SandboxConfig::default(), kill_switch),
    };
    let signed = engine_routes("/api/v1")
        .merge(engine_routes("/api"))
        .merge(job_routes())
        .merge(registry_routes())
        .merge(survival_routes())
        .merge(backtest_routes())
        .merge(session_routes())
        .merge(optimization_routes())
        .merge(risk_center_routes())
        .merge(paper_routes())
        .merge(report_routes())
        .merge(portfolio_routes())
        .merge(alpha_routes())
        .merge(user_state_routes())
        .merge(indicator_routes())
        .merge(chart_routes())
        .merge(fundamentals_routes())
        .merge(company_routes())
        .merge(macro_routes())
        .merge(screens_routes())
        .merge(admin_routes())
        .merge(alerts_protected_routes())
        .merge(billing_protected_routes())
        .route("/api/v1/observability/sentry", only(get(sentry_status_handler)))
        .route("/api/v1/observability/sentry/verify", only(post(sentry_verify_handler)))
        .route_layer(middleware::from_fn_with_state(st.clone(), require_signature));
    Router::new()
        .merge(upload_routes())
        .merge(alerts_public_routes())
        .merge(billing_public_routes())
        .route("/", only(get(root)))
        .route("/health", only(get(health)))
        .route("/ready", only(get(ready)))
        .route("/metrics", only(get(prometheus_metrics)))
        .route("/api/v1/openapi.json", only(get(openapi_json)))
        .route("/api/v1/public/scorecard/analyze", only(post(scorecard_api::analyze_public_scorecard)))
        .merge(signed)
        .fallback(not_found)
        .layer(DefaultBodyLimit::max(MAX_BODY))
        .layer(middleware::from_fn(reject_oversized))
        .layer(middleware::from_fn_with_state(st.clone(), cors))
        .layer(middleware::from_fn(request_id))
        .layer(middleware::from_fn(track_metrics))
        .layer(SetResponseHeaderLayer::overriding(
            header::X_CONTENT_TYPE_OPTIONS,
            HeaderValue::from_static("nosniff"),
        ))
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            HeaderValue::from_static("no-store"),
        ))
        .with_state(st)
}

/// Serves [`router`] on `listener` until `shutdown` resolves, then stops
/// accepting connections and waits for in-flight requests to finish.
///
/// # Errors
/// An I/O error from the listener.
pub async fn serve(
    listener: TcpListener,
    cfg: ApiConfig,
    db: Option<PgPool>,
    shutdown: impl Future<Output = ()> + Send + 'static,
) -> std::io::Result<()> {
    let sampler = db.clone().map(|pool| {
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_secs(15));
            loop {
                interval.tick().await;
                observability::DatabaseMetrics::pool_stats(pool.size(), pool.num_idle());
                match spectra_db::jobs::queue_depth(&pool).await {
                    Ok((queued, running)) => observability::DatabaseMetrics::queue_depth(queued, running),
                    Err(error) => tracing::warn!(%error, "could not sample job queue depth"),
                }
            }
        })
    });
    // Resumable uploads idle for 24 hours: their rows and staging files go (this process owns the staging files).
    let sweeper = db
        .clone()
        .zip(cfg.artifacts.as_ref().map(spectra_db::artifacts::ArtifactBackend::staging_dir))
        .map(|(pool, staging)| {
            tokio::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(600));
                loop {
                    interval.tick().await;
                    match sessions_api::sweep_expired(&pool, &staging).await {
                        Ok(0) => {}
                        Ok(n) => tracing::info!("removed {n} abandoned upload(s)"),
                        Err(error) => tracing::warn!(%error, "could not sweep abandoned uploads"),
                    }
                }
            })
        });
    let result = axum::serve(listener, router(cfg, db)).with_graceful_shutdown(shutdown).await;
    if let Some(sampler) = sampler {
        sampler.abort();
    }
    if let Some(sweeper) = sweeper {
        sweeper.abort();
    }
    result
}

/// Resolves on Ctrl-C, or on SIGTERM on Unix (what `docker stop` sends).
pub async fn shutdown_signal() {
    if std::env::var("SPECTRA_NO_CTRLC").is_ok() {
        std::future::pending::<()>().await;
    }
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut s) => {
                s.recv().await;
            }
            Err(_) => std::future::pending::<()>().await,
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        () = ctrl_c => {},
        () = terminate => {},
    }
}
