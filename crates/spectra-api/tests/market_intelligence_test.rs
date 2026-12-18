use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::Request;
use http_body_util::BodyExt;
use serde_json::Value;
use spectra_api::auth::{canonical, sign};
use spectra_api::market_intelligence_api::{
    analyze_sentiment, categorize_article, deduplicate_articles, resolve_entity_meta, EntityMention,
    NewsArticle, SentimentLabel,
};
use spectra_api::{router, ApiConfig, Secret};
use tower::ServiceExt;
use uuid::Uuid;

const SECRET: &str = "test-secret-test-secret-test-secret!";

fn test_app() -> axum::Router {
    router(ApiConfig::new(Secret::new(SECRET)), None)
}

async fn get_json(app: &axum::Router, uri: &str) -> (u16, Value) {
    let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs().to_string();
    let user = Uuid::nil().to_string();
    let ws = Uuid::nil().to_string();
    let req_id = spectra_db::new_id().to_string();
    let path_only = uri.split('?').next().unwrap_or(uri);
    let sig = sign(SECRET.as_bytes(), &canonical("GET", path_only, &ts, &user, &ws, &req_id, b""));
    let req = Request::builder()
        .method("GET")
        .uri(uri)
        .header("X-Spectra-User", user)
        .header("X-Spectra-Workspace", ws)
        .header("X-Request-Id", req_id)
        .header("X-Spectra-Timestamp", ts)
        .header("X-Spectra-Signature", sig)
        .body(Body::empty())
        .unwrap();
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status().as_u16();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

#[test]
fn entity_resolution_distinguishes_us_india_and_global() {
    let (name, exch, mkt) = resolve_entity_meta("RELIANCE.NS");
    assert_eq!(name, "Reliance Industries Ltd.");
    assert_eq!(exch, "NSE");
    assert_eq!(mkt, "India");

    let (name2, exch2, mkt2) = resolve_entity_meta("AAPL");
    assert_eq!(name2, "Apple Inc.");
    assert_eq!(exch2, "NASDAQ");
    assert_eq!(mkt2, "US");
}

#[test]
fn sentiment_handles_negation_and_scope() {
    let pos = analyze_sentiment("Apple beats quarterly earnings expectations with record profit", "", true);
    assert_eq!(pos.label, SentimentLabel::Positive);
    assert_eq!(pos.scope, "company");

    let neg = analyze_sentiment("Fed warns on inflation and rate hike pressure", "", false);
    assert_eq!(neg.scope, "macro");

    let negated = analyze_sentiment("Company did not beat revenue estimates", "", true);
    assert_ne!(negated.label, SentimentLabel::Positive);
}

#[test]
fn deduplication_filters_syndicated_duplicates() {
    let sent = analyze_sentiment("NVIDIA surges on AI demand", "", true);
    let make = |id: &str, url: &str, title: &str| NewsArticle {
        id: id.into(),
        title: title.into(),
        summary: String::new(),
        source: "Wire".into(),
        provider: "yahoo_finance".into(),
        url: url.into(),
        published_at: "2026-12-18T10:00:00Z".into(),
        retrieved_at: "2026-12-18T10:01:00Z".into(),
        category: categorize_article(title, "Equities"),
        market: "US".into(),
        entities: vec![EntityMention {
            symbol: "NVDA".into(),
            company_name: "NVIDIA Corp.".into(),
            exchange: "NASDAQ".into(),
            role: "primary".into(),
        }],
        sentiment: sent.clone(),
    };
    let (deduped, removed) = deduplicate_articles(vec![
        make("1", "https://example.com/nvda?utm=1", "NVIDIA surges on AI chip demand in Q4"),
        make("2", "https://example.com/nvda?utm=2", "NVIDIA surges on AI chip demand in Q4"),
        make("3", "https://other.com/msft", "Microsoft expands cloud capacity"),
    ]);
    assert_eq!(deduped.len(), 2);
    assert_eq!(removed, 1);
}

#[tokio::test]
async fn intelligence_providers_and_company_validation() {
    let app = test_app();

    let (st, providers) = get_json(&app, "/api/v1/intelligence/providers").await;
    assert_eq!(st, 200);
    assert_eq!(providers["delivery_mode"], "polling");
    assert!(providers["providers"].as_array().unwrap().len() >= 5);

    let (st_empty, _) = get_json(&app, "/api/v1/intelligence/company?symbol=").await;
    assert_eq!(st_empty, 422);
}
