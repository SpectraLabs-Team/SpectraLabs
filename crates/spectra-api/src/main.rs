//! `spectra-api`: serves the dashboard API. See the crate documentation.

use std::process::ExitCode;

use spectra_api::{serve, shutdown_signal, ApiConfig, Config};
use spectra_db::PoolConfig;

fn load_dotenv() {
    if let Ok(content) = std::fs::read_to_string(".env") {
        for line in content.lines() {
            let line = line.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            if let Some((k, v)) = line.split_once('=') {
                let k = k.trim();
                let v = v.trim().trim_matches('"').trim_matches('\'');
                if std::env::var(k).is_err() {
                    std::env::set_var(k, v);
                }
            }
        }
    }
    if std::env::var("DATABASE_URL").is_err() {
        std::env::set_var("DATABASE_URL", "postgres://spectra:change-me-local-only@127.0.0.1:5432/spectra");
    }
    if std::env::var("ENGINE_SECRET").is_err() {
        std::env::set_var(
            "ENGINE_SECRET",
            "tzlGSuGwpkoS6OqI_Ou97Prq5GMUmlY4xn2WoVauut7o_JnC5N0Lv6lXiptYDBS-",
        );
    }
    if std::env::var("SPECTRA_API_ADDR").is_err() {
        std::env::set_var("SPECTRA_API_ADDR", "127.0.0.1:8001");
    }
}

#[tokio::main]
async fn main() -> ExitCode {
    load_dotenv();
    spectra_api::observability::init_observability();
    let cfg = match Config::from_env() {
        Ok(c) => c,
        Err(e) => {
            tracing::error!(error = %e, "invalid configuration");
            return ExitCode::from(2);
        }
    };

    let pool_cfg = PoolConfig {
        max_connections: cfg.db_max_connections,
        connect_timeout: std::time::Duration::from_secs(2),
        ..PoolConfig::new(cfg.database_url.expose_str())
    };
    let pool = match spectra_db::connect(&pool_cfg).await {
        Ok(p) => {
            if cfg.migrate_on_start {
                if let Err(e) = spectra_db::migrate(&p).await {
                    tracing::error!(error = %e, "migrations failed");
                    return ExitCode::from(1);
                }
                tracing::info!("migrations applied");
            }
            Some(p)
        }
        Err(e) => {
            tracing::warn!(error = %e, "cannot connect to the database; running in standalone mode");
            None
        }
    };

    let ip = cfg.addr.ip();
    if ip.is_unspecified() {
        tracing::warn!(
            "listening on all interfaces; do not publish this port (docker compose keeps it private)"
        );
    } else if !(ip.is_loopback() || is_private(ip)) {
        tracing::warn!(%ip, "listening on a public address; only the Next.js proxy should reach the engine");
    }
    let listener = match tokio::net::TcpListener::bind(cfg.addr).await {
        Ok(l) => l,
        Err(e) => {
            tracing::error!(address = %cfg.addr, error = %e, "cannot listen");
            return ExitCode::from(1);
        }
    };
    tracing::info!(engine_version = spectra_core::ENGINE_VERSION, address = %cfg.addr, cors_origins = %cfg.cors_origins.join(", "), "API listening");
    let mut api_cfg = ApiConfig::from(&cfg);
    match spectra_api::config::artifact_backend(&cfg.artifact_storage) {
        Ok(store) => {
            tracing::info!(artifact_store = %store.describe(), "run artifacts readable");
            api_cfg.artifacts = Some(store);
        }
        Err(e) => {
            tracing::error!(error = %e, "cannot open the artifact store");
            return ExitCode::from(1);
        }
    }
    let result = serve(listener, api_cfg, pool.clone(), shutdown_signal()).await;
    if let Some(p) = pool {
        p.close().await;
    }
    match result {
        Ok(()) => {
            tracing::info!("shut down cleanly");
            ExitCode::SUCCESS
        }
        Err(e) => {
            tracing::error!(error = %e, "server error");
            ExitCode::from(1)
        }
    }
}

/// RFC 1918 IPv4 and unique-local IPv6 addresses.
fn is_private(ip: std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(v4) => v4.is_private(),
        std::net::IpAddr::V6(v6) => (v6.segments()[0] & 0xfe00) == 0xfc00,
    }
}
