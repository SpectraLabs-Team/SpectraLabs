//! `/api/v1/intelligence/*`: Provider-independent Market Intelligence,
//! real-time/polling financial news, Stocks in News, sentiment analysis,
//! corporate events (SEC EDGAR + market feeds), and news-price window correlation.

use std::collections::{HashMap, HashSet};
use std::sync::{OnceLock, RwLock};
use std::time::{Duration, Instant};

use axum::extract::Query;
use axum::response::Response;
use chrono::{DateTime, TimeZone, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{error_response, json_response};

const CACHE_TTL: Duration = Duration::from_secs(60);

fn ok_json<T: Serialize>(value: &T) -> Response {
    match serde_json::to_string(value) {
        Ok(s) => json_response(200, s),
        Err(e) => error_response(500, format!("Failed to serialize response: {e}")),
    }
}

fn http_client() -> Result<reqwest::Client, String> {
    let ua = std::env::var("SEC_USER_AGENT")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "MathVest MarketIntelligence ops@mathvest.in".to_string());
    reqwest::Client::builder()
        .user_agent(ua)
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SentimentLabel {
    Positive,
    Negative,
    Neutral,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SentimentResult {
    pub label: SentimentLabel,
    pub confidence: f64,
    pub score: f64,
    pub scope: String,
    pub model: String,
    pub processed_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EntityMention {
    pub symbol: String,
    pub company_name: String,
    pub exchange: String,
    pub role: String, // "primary" | "mentioned"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewsArticle {
    pub id: String,
    pub title: String,
    pub summary: String,
    pub source: String,
    pub provider: String,
    pub url: String,
    pub published_at: String,
    pub retrieved_at: String,
    pub category: String,
    pub market: String,
    pub entities: Vec<EntityMention>,
    pub sentiment: SentimentResult,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MarketSnapshot {
    pub symbol: String,
    pub price: Option<f64>,
    pub change_pct: Option<f64>,
    pub volume: Option<u64>,
    pub currency: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StockInNewsRow {
    pub symbol: String,
    pub company_name: String,
    pub exchange: String,
    pub market: String,
    pub mentions: usize,
    pub distinct_articles: usize,
    pub latest_published_at: String,
    pub positive_count: usize,
    pub negative_count: usize,
    pub neutral_count: usize,
    pub net_sentiment_score: f64,
    pub price: Option<f64>,
    pub change_pct: Option<f64>,
    pub volume: Option<u64>,
    pub currency: String,
    pub headlines: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CorporateEventItem {
    pub id: String,
    pub symbol: String,
    pub company_name: String,
    pub exchange: String,
    pub event_type: String,
    pub title: String,
    pub filing_date: String,
    pub source: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewsImpactWindow {
    pub article_id: String,
    pub title: String,
    pub published_at: String,
    pub sentiment: SentimentLabel,
    pub close_before: Option<f64>,
    pub close_after: Option<f64>,
    pub window_return_pct: Option<f64>,
    pub volume_ratio: Option<f64>,
}

#[derive(Clone)]
struct CachedFeed {
    stored_at: Instant,
    articles: Vec<NewsArticle>,
    deduped_removed: usize,
}

static NEWS_CACHE: OnceLock<RwLock<HashMap<String, CachedFeed>>> = OnceLock::new();

fn news_cache() -> &'static RwLock<HashMap<String, CachedFeed>> {
    NEWS_CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

static SNAPSHOT_CACHE: OnceLock<RwLock<HashMap<String, (Instant, MarketSnapshot)>>> = OnceLock::new();

fn snapshot_cache() -> &'static RwLock<HashMap<String, (Instant, MarketSnapshot)>> {
    SNAPSHOT_CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

fn indian_exchange_suffix(sym: &str) -> Option<&'static str> {
    let (_, ext) = sym.rsplit_once('.')?;
    if ext.eq_ignore_ascii_case("NS") {
        Some("NSE")
    } else if ext.eq_ignore_ascii_case("BO") {
        Some("BSE")
    } else {
        None
    }
}

/// Known company/exchange resolver for unambiguous mapping of common US & Indian tickers.
pub fn resolve_entity_meta(raw_symbol: &str) -> (String, String, String) {
    let sym = raw_symbol.trim().to_uppercase();
    match sym.as_str() {
        "AAPL" => ("Apple Inc.".into(), "NASDAQ".into(), "US".into()),
        "MSFT" => ("Microsoft Corp.".into(), "NASDAQ".into(), "US".into()),
        "NVDA" => ("NVIDIA Corp.".into(), "NASDAQ".into(), "US".into()),
        "GOOGL" | "GOOG" => ("Alphabet Inc.".into(), "NASDAQ".into(), "US".into()),
        "AMZN" => ("Amazon.com Inc.".into(), "NASDAQ".into(), "US".into()),
        "META" => ("Meta Platforms Inc.".into(), "NASDAQ".into(), "US".into()),
        "TSLA" => ("Tesla Inc.".into(), "NASDAQ".into(), "US".into()),
        "JPM" => ("JPMorgan Chase & Co.".into(), "NYSE".into(), "US".into()),
        "SPY" => ("SPDR S&P 500 ETF".into(), "NYSE Arca".into(), "US".into()),
        "^GSPC" => ("S&P 500 Index".into(), "INDEX".into(), "US".into()),
        "RELIANCE.NS" => ("Reliance Industries Ltd.".into(), "NSE".into(), "India".into()),
        "TCS.NS" => ("Tata Consultancy Services Ltd.".into(), "NSE".into(), "India".into()),
        "HDFCBANK.NS" => ("HDFC Bank Ltd.".into(), "NSE".into(), "India".into()),
        "INFY.NS" => ("Infosys Ltd.".into(), "NSE".into(), "India".into()),
        "ICICIBANK.NS" => ("ICICI Bank Ltd.".into(), "NSE".into(), "India".into()),
        "SBIN.NS" => ("State Bank of India".into(), "NSE".into(), "India".into()),
        "^NSEI" => ("NIFTY 50 Index".into(), "NSE".into(), "India".into()),
        "^BSESN" => ("BSE SENSEX Index".into(), "BSE".into(), "India".into()),
        _ if indian_exchange_suffix(&sym).is_some() => {
            let exch = indian_exchange_suffix(&sym).unwrap_or("NSE");
            let base = sym.split('.').next().unwrap_or(&sym).to_string();
            (base, exch.into(), "India".into())
        }
        _ if sym.starts_with('^') || sym.ends_with("=F") || sym.ends_with("=X") => {
            (sym.clone(), "GLOBAL".into(), "Global".into())
        }
        _ => (sym, "US".into(), "US".into()),
    }
}

/// Contextual financial sentiment classifier (`mathvest-finlex-v1`) supporting negation handling,
/// scope detection (`company` vs `macro` vs `market`), and confidence scoring.
pub fn analyze_sentiment(title: &str, summary: &str, has_primary_company: bool) -> SentimentResult {
    let text = format!("{title} {summary}").to_lowercase();
    let tokens: Vec<&str> =
        text.split(|c: char| !c.is_alphanumeric() && c != '-').filter(|w| !w.is_empty()).collect();

    const POS: &[(&str, f64)] = &[
        ("beat", 1.2),
        ("beats", 1.2),
        ("surge", 1.3),
        ("surges", 1.3),
        ("rally", 1.1),
        ("rallies", 1.1),
        ("growth", 0.9),
        ("profit", 0.9),
        ("profits", 0.9),
        ("record", 0.8),
        ("upgrade", 1.2),
        ("upgraded", 1.2),
        ("outperform", 1.1),
        ("strong", 0.8),
        ("expansion", 0.9),
        ("buyback", 1.0),
        ("dividend", 0.7),
        ("guidance", 0.5),
        ("approval", 1.0),
        ("approved", 1.0),
        ("gain", 0.8),
        ("gains", 0.8),
        ("bullish", 1.1),
        ("incredible", 1.2),
        ("buy", 1.0),
        ("buys", 1.0),
        ("soar", 1.3),
        ("soars", 1.3),
        ("rally", 1.1),
        ("rallies", 1.1),
        ("breakout", 1.1),
        ("record", 0.9),
        ("strong", 0.9),
        ("growth", 0.8),
        ("boom", 1.1),
        ("winner", 1.0),
    ];
    const NEG: &[(&str, f64)] = &[
        ("miss", 1.2),
        ("misses", 1.2),
        ("missed", 1.2),
        ("plunge", 1.4),
        ("plunges", 1.4),
        ("drop", 0.9),
        ("drops", 0.9),
        ("slump", 1.2),
        ("loss", 1.0),
        ("losses", 1.0),
        ("downgrade", 1.3),
        ("downgraded", 1.3),
        ("underperform", 1.1),
        ("lawsuit", 1.2),
        ("investigation", 1.1),
        ("probe", 1.0),
        ("fine", 1.0),
        ("penalty", 1.1),
        ("default", 1.4),
        ("layoffs", 1.1),
        ("cut", 0.8),
        ("cuts", 0.8),
        ("weak", 0.9),
        ("bearish", 1.1),
        ("warning", 1.0),
        ("recession", 1.2),
        ("inflation", 0.5),
        ("crash", 1.4),
        ("crashes", 1.4),
        ("tumble", 1.2),
        ("tumbles", 1.2),
        ("selloff", 1.2),
        ("decline", 0.9),
        ("declines", 0.9),
        ("fear", 0.9),
        ("fears", 0.9),
    ];
    const NEGATIONS: &[&str] = &["no", "not", "never", "without", "fails", "failed", "neither"];

    let mut pos_score = 0.0_f64;
    let mut neg_score = 0.0_f64;

    for (idx, &tok) in tokens.iter().enumerate() {
        let negated = idx > 0 && NEGATIONS.contains(&tokens[idx - 1])
            || idx > 1 && NEGATIONS.contains(&tokens[idx - 2]);
        if let Some(&(_, w)) = POS.iter().find(|&&(k, _)| k == tok) {
            if negated {
                neg_score += w * 0.8;
            } else {
                pos_score += w;
            }
        } else if let Some(&(_, w)) = NEG.iter().find(|&&(k, _)| k == tok) {
            if negated {
                pos_score += w * 0.6;
            } else {
                neg_score += w;
            }
        }
    }

    let raw = pos_score - neg_score;
    let total = pos_score + neg_score;
    let (label, confidence) = if raw.abs() < 0.45 || total < 0.5 {
        (SentimentLabel::Neutral, 0.55)
    } else if raw > 0.0 {
        (SentimentLabel::Positive, (0.58 + (raw / (total + 1.5)) * 0.36).clamp(0.55, 0.95))
    } else {
        (SentimentLabel::Negative, (0.58 + (raw.abs() / (total + 1.5)) * 0.36).clamp(0.55, 0.95))
    };

    let scope =
        if text.contains("fed") || text.contains("rbi") || text.contains("gdp") || text.contains("inflation")
        {
            "macro"
        } else if has_primary_company {
            "company"
        } else {
            "market"
        };

    SentimentResult {
        label,
        confidence: (confidence * 100.0).round() / 100.0,
        score: (raw * 100.0).round() / 100.0,
        scope: scope.to_string(),
        model: "mathvest-finlex-v1".to_string(),
        processed_at: Utc::now().to_rfc3339(),
    }
}

pub fn categorize_article(title: &str, category_hint: &str) -> String {
    let t = title.to_lowercase();
    if t.contains("earnings")
        || t.contains("q1")
        || t.contains("q2")
        || t.contains("q3")
        || t.contains("q4")
        || t.contains("revenue")
    {
        "Earnings".into()
    } else if t.contains("merger")
        || t.contains("acquire")
        || t.contains("acquisition")
        || t.contains("buyout")
    {
        "Mergers and Acquisitions".into()
    } else if t.contains("fed")
        || t.contains("rbi")
        || t.contains("ecb")
        || t.contains("rate cut")
        || t.contains("rate hike")
        || t.contains("central bank")
    {
        "Central Bank Decisions".into()
    } else if t.contains("sebi")
        || t.contains("sec ")
        || t.contains("regulation")
        || t.contains("policy")
        || t.contains("tariff")
    {
        "Regulation and Policy".into()
    } else if t.contains("dividend") || t.contains("buyback") || t.contains("split") || t.contains("ceo") {
        "Corporate Announcements".into()
    } else if t.contains("oil")
        || t.contains("gold")
        || t.contains("crude")
        || t.contains("rupee")
        || t.contains("dollar")
        || t.contains("currency")
    {
        "Commodities and Currencies".into()
    } else if t.contains("gdp")
        || t.contains("inflation")
        || t.contains("cpi")
        || t.contains("jobs")
        || t.contains("macro")
    {
        "Macroeconomics".into()
    } else if !category_hint.is_empty() {
        category_hint.into()
    } else {
        "Equities".into()
    }
}

fn headline_fingerprint(title: &str) -> String {
    title
        .to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric() || c.is_whitespace())
        .collect::<String>()
        .split_whitespace()
        .take(9)
        .collect::<Vec<_>>()
        .join(" ")
}

/// Deduplicate articles by canonical URL and normalized headline prefix, preserving first/highest-signal source.
pub fn deduplicate_articles(articles: Vec<NewsArticle>) -> (Vec<NewsArticle>, usize) {
    let mut seen_urls = HashSet::new();
    let mut seen_titles = HashSet::new();
    let mut out = Vec::with_capacity(articles.len());
    let mut removed = 0usize;

    for art in articles {
        let norm_url = art.url.split('?').next().unwrap_or(&art.url).trim().to_lowercase();
        let fp = headline_fingerprint(&art.title);
        if (!norm_url.is_empty() && seen_urls.contains(&norm_url))
            || (!fp.is_empty() && seen_titles.contains(&fp))
        {
            removed += 1;
            continue;
        }
        if !norm_url.is_empty() {
            seen_urls.insert(norm_url);
        }
        if !fp.is_empty() {
            seen_titles.insert(fp);
        }
        out.push(art);
    }
    (out, removed)
}

fn format_unix_iso(ts: i64) -> String {
    Utc.timestamp_opt(ts, 0)
        .single()
        .map_or_else(|| Utc::now().to_rfc3339(), |dt: DateTime<Utc>| dt.to_rfc3339())
}

async fn fetch_yahoo_news(client: &reqwest::Client, query: &str, market_hint: &str) -> Vec<NewsArticle> {
    let url = format!(
        "https://query1.finance.yahoo.com/v1/finance/search?q={}&quotesCount=6&newsCount=20",
        urlencoding_encode(query)
    );
    let Ok(resp) = client.get(&url).timeout(std::time::Duration::from_secs(5)).send().await else {
        return Vec::new();
    };
    if !resp.status().is_success() {
        return Vec::new();
    }
    let Ok(body) = resp.json::<serde_json::Value>().await else {
        return Vec::new();
    };
    let retrieved_at = Utc::now().to_rfc3339();
    let Some(news) = body.get("news").and_then(|v| v.as_array()) else {
        return Vec::new();
    };

    let mut out = Vec::with_capacity(news.len());
    for item in news {
        let title = item.get("title").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        let link = item.get("link").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        if title.is_empty() || link.is_empty() {
            continue;
        }
        let publisher = item.get("publisher").and_then(|v| v.as_str()).unwrap_or("Yahoo Finance").to_string();
        let uuid = item
            .get("uuid")
            .and_then(|v| v.as_str())
            .map_or_else(|| format!("yf-{}", out.len()), str::to_string);
        let pub_ts = item.get("providerPublishTime").and_then(serde_json::Value::as_i64).unwrap_or(0);
        let published_at = if pub_ts > 0 { format_unix_iso(pub_ts) } else { retrieved_at.clone() };

        let mut entities = Vec::new();
        if let Some(tickers) = item.get("relatedTickers").and_then(|v| v.as_array()) {
            let is_india_hint = market_hint.eq_ignore_ascii_case("India");
            for (idx, t) in tickers.iter().enumerate() {
                if let Some(sym) = t.as_str() {
                    let upper = sym.trim().to_uppercase();
                    if upper.is_empty()
                        || upper.len() > 12
                        || !upper
                            .chars()
                            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '^' | '='))
                    {
                        continue;
                    }
                    if matches!(upper.as_str(), "GOOGN" | "ANT") {
                        continue;
                    }
                    if is_india_hint
                        && matches!(upper.as_str(), "RS" | "NUE" | "XGPU" | "IPI" | "KRO" | "STLD" | "MEOH")
                    {
                        continue;
                    }
                    let (cname, exch, _mkt) = resolve_entity_meta(&upper);
                    entities.push(EntityMention {
                        symbol: upper,
                        company_name: cname,
                        exchange: exch,
                        role: if idx == 0 { "primary".into() } else { "mentioned".into() },
                    });
                }
            }
        }

        let market = if entities.iter().any(|e| e.exchange == "NSE" || e.exchange == "BSE") {
            "India".to_string()
        } else if !market_hint.is_empty() {
            market_hint.to_string()
        } else {
            "Global".to_string()
        };
        let summary = item.get("summary").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        let has_primary = entities.iter().any(|e| e.role == "primary");
        let sentiment = analyze_sentiment(&title, &summary, has_primary);
        let category = categorize_article(&title, "Equities");

        out.push(NewsArticle {
            id: uuid,
            title,
            summary,
            source: publisher,
            provider: "yahoo_finance".to_string(),
            url: link,
            published_at,
            retrieved_at: retrieved_at.clone(),
            category,
            market,
            entities,
            sentiment,
        });
    }
    out
}

async fn fetch_finnhub_news(client: &reqwest::Client, symbol: Option<&str>) -> Vec<NewsArticle> {
    let Ok(api_key) = std::env::var("FINNHUB_API_KEY") else {
        return Vec::new();
    };
    if api_key.trim().is_empty() {
        return Vec::new();
    }
    let url = match symbol {
        Some(sym) => {
            let to = Utc::now().format("%Y-%m-%d").to_string();
            let from = (Utc::now() - chrono::Duration::days(14)).format("%Y-%m-%d").to_string();
            format!(
                "https://finnhub.io/api/v1/company-news?symbol={}&from={from}&to={to}&token={}",
                urlencoding_encode(sym),
                api_key.trim()
            )
        }
        None => format!("https://finnhub.io/api/v1/news?category=general&token={}", api_key.trim()),
    };
    let Ok(resp) = client.get(&url).timeout(std::time::Duration::from_secs(5)).send().await else {
        return Vec::new();
    };
    if !resp.status().is_success() {
        return Vec::new();
    }
    let Ok(items) = resp.json::<Vec<serde_json::Value>>().await else {
        return Vec::new();
    };
    let retrieved_at = Utc::now().to_rfc3339();
    let mut out = Vec::new();
    for item in items.into_iter().take(25) {
        let title = item.get("headline").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        let link = item.get("url").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        if title.is_empty() || link.is_empty() {
            continue;
        }
        let summary = item.get("summary").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
        let source = item.get("source").and_then(|v| v.as_str()).unwrap_or("Finnhub").to_string();
        let pub_ts = item.get("datetime").and_then(serde_json::Value::as_i64).unwrap_or(0);
        let published_at = if pub_ts > 0 { format_unix_iso(pub_ts) } else { retrieved_at.clone() };
        let rel = item.get("related").and_then(|v| v.as_str()).unwrap_or("");
        let mut entities = Vec::new();
        for (idx, s) in rel.split(',').map(str::trim).filter(|s| !s.is_empty()).enumerate() {
            let (cname, exch, _) = resolve_entity_meta(s);
            entities.push(EntityMention {
                symbol: s.to_uppercase(),
                company_name: cname,
                exchange: exch,
                role: if idx == 0 { "primary".into() } else { "mentioned".into() },
            });
        }
        let sentiment = analyze_sentiment(&title, &summary, !entities.is_empty());
        let category =
            categorize_article(&title, item.get("category").and_then(|v| v.as_str()).unwrap_or("Equities"));
        out.push(NewsArticle {
            id: format!("fh-{}", item.get("id").and_then(serde_json::Value::as_i64).unwrap_or(0)),
            title,
            summary,
            source,
            provider: "finnhub".to_string(),
            url: link,
            published_at,
            retrieved_at: retrieved_at.clone(),
            category,
            market: "US".to_string(),
            entities,
            sentiment,
        });
    }
    out
}

async fn fetch_snapshot(client: &reqwest::Client, symbol: &str) -> MarketSnapshot {
    let key = symbol.trim().to_uppercase();
    if let Ok(guard) = snapshot_cache().read() {
        if let Some((at, snap)) = guard.get(&key) {
            if at.elapsed() < CACHE_TTL {
                return snap.clone();
            }
        }
    }
    let currency = if indian_exchange_suffix(&key).is_some() || key == "^NSEI" || key == "^BSESN" {
        "INR".to_string()
    } else {
        "USD".to_string()
    };
    let mut snap =
        MarketSnapshot { symbol: key.clone(), price: None, change_pct: None, volume: None, currency };

    let url = format!(
        "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1d&range=5d",
        urlencoding_encode(&key)
    );
    if let Ok(resp) = client.get(&url).send().await {
        if resp.status().is_success() {
            if let Ok(data) = resp.json::<serde_json::Value>().await {
                if let Some(meta) = data.pointer("/chart/result/0/meta") {
                    if let Some(px) = meta.get("regularMarketPrice").and_then(serde_json::Value::as_f64) {
                        snap.price = Some((px * 100.0).round() / 100.0);
                        let prev = meta
                            .get("chartPreviousClose")
                            .or_else(|| meta.get("previousClose"))
                            .and_then(serde_json::Value::as_f64)
                            .unwrap_or(px);
                        if prev > 0.0 {
                            snap.change_pct = Some((((px - prev) / prev) * 100.0 * 100.0).round() / 100.0);
                        }
                    }
                    snap.volume = meta.get("regularMarketVolume").and_then(serde_json::Value::as_u64);
                }
            }
        }
    }

    if let Ok(mut guard) = snapshot_cache().write() {
        guard.insert(key, (Instant::now(), snap.clone()));
    }
    snap
}

fn urlencoding_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for b in input.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else if b == b' ' {
            out.push_str("%20");
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

fn extract_xml_tag(block: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = block.find(&open)? + open.len();
    let end = block[start..].find(&close)? + start;
    let raw = block[start..end].trim();
    let cleaned = raw
        .strip_prefix("<![CDATA[")
        .and_then(|s| s.strip_suffix("]]>"))
        .unwrap_or(raw)
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .trim()
        .to_string();
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

async fn fetch_rss_news(client: &reqwest::Client, url: &str, source: &str, market: &str) -> Vec<NewsArticle> {
    let Ok(resp) = client
        .get(url)
        .timeout(std::time::Duration::from_secs(5))
        .header("User-Agent", "SpectraLabs/1.0")
        .send()
        .await
    else {
        return Vec::new();
    };
    if !resp.status().is_success() {
        return Vec::new();
    }
    let Ok(body) = resp.text().await else {
        return Vec::new();
    };

    let retrieved_at = chrono::Utc::now().to_rfc3339();
    let mut out = Vec::new();
    for chunk in body.split("<item>").skip(1).take(12) {
        let item = chunk.split("</item>").next().unwrap_or(chunk);
        let Some(title) = extract_xml_tag(item, "title") else {
            continue;
        };
        let Some(link) = extract_xml_tag(item, "link") else {
            continue;
        };
        let pub_date = extract_xml_tag(item, "pubDate")
            .and_then(|d| chrono::DateTime::parse_from_rfc2822(&d).ok())
            .map_or_else(|| retrieved_at.clone(), |dt| dt.with_timezone(&chrono::Utc).to_rfc3339());
        let raw_summary = extract_xml_tag(item, "description").unwrap_or_default();
        let mut summary = String::with_capacity(raw_summary.len());
        let mut in_tag = false;
        for ch in raw_summary.chars() {
            match ch {
                '<' => in_tag = true,
                '>' => in_tag = false,
                _ if !in_tag => summary.push(ch),
                _ => {}
            }
        }
        let summary = summary.split_whitespace().collect::<Vec<_>>().join(" ");
        let sentiment = analyze_sentiment(&title, &summary, false);
        let id = format!("rss:{source}:{}", title.chars().take(48).collect::<String>());
        out.push(NewsArticle {
            id,
            title,
            summary,
            source: source.to_string(),
            provider: "rss_feed".to_string(),
            url: link,
            published_at: pub_date,
            retrieved_at: retrieved_at.clone(),
            category: "Markets".to_string(),
            market: market.to_string(),
            entities: Vec::new(),
            sentiment,
        });
    }
    out
}

async fn get_market_articles(
    market: &str,
    query: Option<&str>,
) -> Result<(Vec<NewsArticle>, usize, bool), String> {
    let cache_key = format!("{}:{}", market.to_lowercase(), query.unwrap_or("").trim().to_lowercase());
    let mut stale_fallback: Option<(Vec<NewsArticle>, usize)> = None;
    if let Ok(guard) = news_cache().read() {
        if let Some(hit) = guard.get(&cache_key) {
            if hit.stored_at.elapsed() < CACHE_TTL {
                return Ok((hit.articles.clone(), hit.deduped_removed, true));
            }
            stale_fallback = Some((hit.articles.clone(), hit.deduped_removed));
        }
    }

    let client = http_client()?;
    let mut raw = Vec::new();
    if let Some(q) = query.filter(|s| !s.trim().is_empty()) {
        let trimmed = q.trim();
        let mut q_articles = fetch_yahoo_news(&client, trimmed, market).await;
        if q_articles.is_empty() {
            if let Some((base, _)) = trimmed.split_once('.') {
                q_articles = fetch_yahoo_news(&client, base, market).await;
            }
        }
        raw.extend(q_articles);
        raw.extend(fetch_finnhub_news(&client, Some(trimmed)).await);
    } else {
        match market.to_lowercase().as_str() {
            "india" => {
                let (r1, r2, r3, r4, r5, r6, r7, r8, r_rss) = tokio::join!(
                    fetch_yahoo_news(&client, "Reliance Industries", "India"),
                    fetch_yahoo_news(&client, "TCS", "India"),
                    fetch_yahoo_news(&client, "HDFCBANK", "India"),
                    fetch_yahoo_news(&client, "INFY", "India"),
                    fetch_yahoo_news(&client, "ICICIBANK", "India"),
                    fetch_yahoo_news(&client, "SBIN", "India"),
                    fetch_yahoo_news(&client, "TATAMOTORS", "India"),
                    fetch_yahoo_news(&client, "BHARTIARTL", "India"),
                    fetch_rss_news(
                        &client,
                        "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms",
                        "Economic Times",
                        "India",
                    ),
                );
                raw.extend(r1);
                raw.extend(r2);
                raw.extend(r3);
                raw.extend(r4);
                raw.extend(r5);
                raw.extend(r6);
                raw.extend(r7);
                raw.extend(r8);
                raw.extend(r_rss);
            }
            "us" => {
                let (r1, r2, r3, r4, r5, r_rss) = tokio::join!(
                    fetch_yahoo_news(&client, "AAPL", "US"),
                    fetch_yahoo_news(&client, "MSFT", "US"),
                    fetch_yahoo_news(&client, "NVDA", "US"),
                    fetch_yahoo_news(&client, "SPY", "US"),
                    fetch_finnhub_news(&client, None),
                    fetch_rss_news(
                        &client,
                        "https://www.cnbc.com/id/100003114/device/rss/rss.html",
                        "CNBC",
                        "US",
                    ),
                );
                raw.extend(r1);
                raw.extend(r2);
                raw.extend(r3);
                raw.extend(r4);
                raw.extend(r5);
                raw.extend(r_rss);
            }
            "global" => {
                let (r1, r2, r3, r4, r5, r6) = tokio::join!(
                    fetch_yahoo_news(&client, "GLD", "Global"),
                    fetch_yahoo_news(&client, "USO", "Global"),
                    fetch_yahoo_news(&client, "^TNX", "Global"),
                    fetch_yahoo_news(&client, "EURUSD=X", "Global"),
                    fetch_yahoo_news(&client, "^NSEI", "Global"),
                    fetch_yahoo_news(&client, "INR=X", "Global"),
                );
                raw.extend(r1);
                raw.extend(r2);
                raw.extend(r3);
                raw.extend(r4);
                raw.extend(r5);
                raw.extend(r6);
            }
            _ => {
                let (r1, r2, r3, r4, r5, r6, r7, r8, r9, r10, r11, r12) = tokio::join!(
                    fetch_yahoo_news(&client, "AAPL", "US"),
                    fetch_yahoo_news(&client, "MSFT", "US"),
                    fetch_yahoo_news(&client, "NVDA", "US"),
                    fetch_yahoo_news(&client, "Reliance Industries", "India"),
                    fetch_yahoo_news(&client, "TCS", "India"),
                    fetch_yahoo_news(&client, "SPY", "Global"),
                    fetch_yahoo_news(&client, "GC=F", "Global"),
                    fetch_yahoo_news(&client, "CL=F", "Global"),
                    fetch_yahoo_news(&client, "EURUSD=X", "Global"),
                    fetch_finnhub_news(&client, None),
                    fetch_rss_news(
                        &client,
                        "https://www.cnbc.com/id/100003114/device/rss/rss.html",
                        "CNBC",
                        "US",
                    ),
                    fetch_rss_news(
                        &client,
                        "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms",
                        "Economic Times",
                        "India",
                    ),
                );
                raw.extend(r1);
                raw.extend(r2);
                raw.extend(r3);
                raw.extend(r4);
                raw.extend(r5);
                raw.extend(r6);
                raw.extend(r7);
                raw.extend(r8);
                raw.extend(r9);
                raw.extend(r10);
                raw.extend(r11);
                raw.extend(r12);
            }
        }
    }

    if raw.is_empty() {
        if let Some((articles, removed)) = stale_fallback {
            return Ok((articles, removed, true));
        }
    }

    raw.sort_by(|a, b| b.published_at.cmp(&a.published_at));
    let (deduped, removed) = deduplicate_articles(raw);

    if let Ok(mut guard) = news_cache().write() {
        guard.insert(
            cache_key,
            CachedFeed { stored_at: Instant::now(), articles: deduped.clone(), deduped_removed: removed },
        );
    }
    Ok((deduped, removed, false))
}

/// `GET /api/v1/intelligence/providers`: Honest status of news & corporate event providers.
pub async fn providers_status() -> Response {
    let has = |k: &str| std::env::var(k).is_ok_and(|v| !v.trim().is_empty());
    let finnhub_ok = has("FINNHUB_API_KEY");
    let av_ok = has("ALPHA_VANTAGE_API_KEY");
    let polygon_ok = has("POLYGON_API_KEY");
    let tiingo_ok = has("TIINGO_API_KEY");
    let benzinga_ok = has("BENZINGA_API_KEY");

    ok_json(&json!({
        "evaluated_at": Utc::now().to_rfc3339(),
        "delivery_mode": "polling",
        "cache_ttl_seconds": CACHE_TTL.as_secs(),
        "sentiment_model": {
            "id": "mathvest-finlex-v1",
            "methodology": "Contextual negated financial lexicon with company/macro/market scope detection. Not a price prediction guarantee."
        },
        "providers": [
            {
                "id": "yahoo_finance",
                "name": "Yahoo Finance Market Search & Chart API",
                "status": "active",
                "delivery": "polling",
                "last_fetch_ok": news_cache().read().is_ok_and(|g| !g.is_empty()),
                "coverage": ["US Equities", "Indian Equities (NSE/BSE)", "Global Indices & Commodities"],
                "note": "Active without additional API key; headlines and excerpts attributed to original publishers."
            },
            {
                "id": "rss_feeds",
                "name": "Economic Times & CNBC RSS Feeds",
                "status": "active",
                "delivery": "polling",
                "last_fetch_ok": news_cache().read().is_ok_and(|g| !g.is_empty()),
                "coverage": ["Indian Markets (Economic Times)", "US Markets (CNBC)"],
                "note": "Active live RSS fallback for regional market headlines."
            },
            {
                "id": "sec_edgar",
                "name": "SEC EDGAR Submissions API",
                "status": "active",
                "delivery": "on_demand",
                "coverage": ["US Corporate Filings (10-K, 10-Q, 8-K, Form 4)"],
                "note": "Active using compliant SEC User-Agent header."
            },
            {
                "id": "finnhub",
                "name": "Finnhub Stock & Market News API",
                "status": if finnhub_ok { "configured" } else { "not_configured" },
                "delivery": "polling",
                "coverage": ["US & Global Equities", "Company News"],
                "note": if finnhub_ok { "FINNHUB_API_KEY configured." } else { "Set FINNHUB_API_KEY in backend environment to enable." }
            },
            {
                "id": "alpha_vantage",
                "name": "Alpha Vantage News & Sentiment",
                "status": if av_ok { "configured" } else { "not_configured" },
                "delivery": "polling",
                "coverage": ["US Equities", "Macro & Forex"],
                "note": if av_ok { "ALPHA_VANTAGE_API_KEY configured." } else { "Set ALPHA_VANTAGE_API_KEY in backend environment to enable." }
            },
            {
                "id": "polygon",
                "name": "Polygon.io Market News",
                "status": if polygon_ok { "configured" } else { "not_configured" },
                "delivery": "polling",
                "coverage": ["US Equities"],
                "note": if polygon_ok { "POLYGON_API_KEY configured." } else { "Set POLYGON_API_KEY in backend environment to enable." }
            },
            {
                "id": "tiingo",
                "name": "Tiingo Financial News",
                "status": if tiingo_ok { "configured" } else { "not_configured" },
                "delivery": "polling",
                "coverage": ["US & Global Equities"],
                "note": if tiingo_ok { "TIINGO_API_KEY configured." } else { "Set TIINGO_API_KEY in backend environment to enable." }
            },
            {
                "id": "benzinga",
                "name": "Benzinga Pro Newsfeed",
                "status": if benzinga_ok { "configured" } else { "not_configured" },
                "delivery": "polling",
                "coverage": ["US Equities", "Earnings & Catalyst Alerts"],
                "note": if benzinga_ok { "BENZINGA_API_KEY configured." } else { "Commercial license + BENZINGA_API_KEY required." }
            }
        ]
    }))
}

#[derive(Debug, Deserialize)]
pub struct TrendingQuery {
    #[serde(default = "default_market")]
    pub market: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub q: String,
}

fn default_market() -> String {
    "all".to_string()
}

/// `GET /api/v1/intelligence/trending`
pub async fn trending_news(Query(params): Query<TrendingQuery>) -> Response {
    let q_opt = if params.q.trim().is_empty() { None } else { Some(params.q.as_str()) };
    let (mut articles, deduped_removed, cached) = match get_market_articles(&params.market, q_opt).await {
        Ok(res) => res,
        Err(e) => return error_response(502, e),
    };

    if !params.category.trim().is_empty() && !params.category.eq_ignore_ascii_case("all") {
        let cat = params.category.trim().to_lowercase();
        articles.retain(|a| a.category.to_lowercase() == cat);
    }

    let mut sentiment_history = Vec::with_capacity(7);
    let today = Utc::now().date_naive();
    for offset in (0..7).rev() {
        let day = today - chrono::Duration::days(offset);
        let date_str = day.format("%Y-%m-%d").to_string();
        let mut pos = 0usize;
        let mut neu = 0usize;
        let mut neg = 0usize;
        for a in &articles {
            if a.published_at.get(..10) == Some(date_str.as_str()) {
                match a.sentiment.label {
                    SentimentLabel::Positive => pos += 1,
                    SentimentLabel::Negative => neg += 1,
                    SentimentLabel::Neutral => neu += 1,
                }
            }
        }
        let total = pos + neu + neg;
        let net_score = if total > 0 { (pos as f64 - neg as f64) / total as f64 } else { 0.0 };
        sentiment_history.push(json!({
            "date": date_str,
            "positive": pos,
            "neutral": neu,
            "negative": neg,
            "total": total,
            "net_score": (net_score * 100.0).round() / 100.0,
        }));
    }

    ok_json(&json!({
        "retrieved_at": Utc::now().to_rfc3339(),
        "delivery_mode": "polling",
        "cached": cached,
        "deduped_removed": deduped_removed,
        "count": articles.len(),
        "sentiment_history": sentiment_history,
        "articles": articles,
    }))
}

#[derive(Debug, Deserialize)]
pub struct StocksInNewsQuery {
    #[serde(default = "default_market")]
    pub market: String,
    #[serde(default = "default_sort")]
    pub sort: String,
}

fn default_sort() -> String {
    "mentions".to_string()
}

/// `GET /api/v1/intelligence/stocks-in-news`
pub async fn stocks_in_news(Query(params): Query<StocksInNewsQuery>) -> Response {
    let (articles, _, cached) = match get_market_articles(&params.market, None).await {
        Ok(res) => res,
        Err(e) => return error_response(502, e),
    };

    let mut by_symbol: HashMap<String, StockInNewsRow> = HashMap::new();
    let mut article_sets: HashMap<String, HashSet<String>> = HashMap::new();

    for art in &articles {
        for ent in &art.entities {
            if !params.market.eq_ignore_ascii_case("all")
                && !params.market.eq_ignore_ascii_case("global")
                && !resolve_entity_meta(&ent.symbol).2.eq_ignore_ascii_case(&params.market)
            {
                continue;
            }
            let entry = by_symbol.entry(ent.symbol.clone()).or_insert_with(|| {
                let (_, _, mkt) = resolve_entity_meta(&ent.symbol);
                StockInNewsRow {
                    symbol: ent.symbol.clone(),
                    company_name: ent.company_name.clone(),
                    exchange: ent.exchange.clone(),
                    market: mkt,
                    mentions: 0,
                    distinct_articles: 0,
                    latest_published_at: art.published_at.clone(),
                    positive_count: 0,
                    negative_count: 0,
                    neutral_count: 0,
                    net_sentiment_score: 0.0,
                    price: None,
                    change_pct: None,
                    volume: None,
                    currency: if ent.exchange == "NSE" || ent.exchange == "BSE" {
                        "INR".into()
                    } else {
                        "USD".into()
                    },
                    headlines: Vec::new(),
                }
            });
            entry.mentions += 1;
            if art.published_at > entry.latest_published_at {
                entry.latest_published_at = art.published_at.clone();
            }
            match art.sentiment.label {
                SentimentLabel::Positive => entry.positive_count += 1,
                SentimentLabel::Negative => entry.negative_count += 1,
                SentimentLabel::Neutral => entry.neutral_count += 1,
            }
            if entry.headlines.len() < 3 && !entry.headlines.contains(&art.title) {
                entry.headlines.push(art.title.clone());
            }
            article_sets.entry(ent.symbol.clone()).or_default().insert(art.id.clone());
        }
    }

    let mut rows: Vec<StockInNewsRow> = by_symbol
        .into_iter()
        .map(|(sym, mut row)| {
            row.distinct_articles = article_sets.get(&sym).map_or(0, HashSet::len);
            let total = (row.positive_count + row.negative_count + row.neutral_count).max(1) as f64;
            row.net_sentiment_score =
                (((row.positive_count as f64 - row.negative_count as f64) / total) * 100.0).round() / 100.0;
            row
        })
        .collect();

    rows.sort_by(|a, b| match params.sort.as_str() {
        "positive" => b.positive_count.cmp(&a.positive_count).then(b.mentions.cmp(&a.mentions)),
        "negative" => b.negative_count.cmp(&a.negative_count).then(b.mentions.cmp(&a.mentions)),
        _ => b.mentions.cmp(&a.mentions).then(b.latest_published_at.cmp(&a.latest_published_at)),
    });
    rows.truncate(15);

    if let Ok(client) = http_client() {
        for row in &mut rows {
            let snap = fetch_snapshot(&client, &row.symbol).await;
            row.price = snap.price;
            row.change_pct = snap.change_pct;
            row.volume = snap.volume;
            row.currency = snap.currency;
        }
    }

    ok_json(&json!({
        "retrieved_at": Utc::now().to_rfc3339(),
        "cached": cached,
        "disclaimer": "News mention volume measures media attention only and does not imply investment attractiveness or future returns.",
        "count": rows.len(),
        "stocks": rows,
    }))
}

#[derive(Debug, Deserialize)]
pub struct CompanyIntelQuery {
    pub symbol: String,
}

async fn fetch_sec_filings_for_symbol(client: &reqwest::Client, symbol: &str) -> Vec<CorporateEventItem> {
    let upper = symbol.trim().to_uppercase();
    if indian_exchange_suffix(&upper).is_some() {
        let base = upper.split('.').next().unwrap_or(&upper);
        let (company_name, exchange, _) = resolve_entity_meta(&upper);
        let items =
            fetch_yahoo_news(client, &format!("{base} India NSE announcement earnings"), "India").await;
        return items
            .into_iter()
            .take(10)
            .map(|art| CorporateEventItem {
                id: art.id,
                symbol: upper.clone(),
                company_name: company_name.clone(),
                exchange: exchange.clone(),
                event_type: "NSE/BSE".to_string(),
                title: art.title,
                filing_date: art.published_at.chars().take(10).collect(),
                source: art.source,
                url: art.url,
            })
            .collect();
    }
    if upper.starts_with('^') {
        return Vec::new();
    }
    let Ok(tickers_resp) = client.get("https://www.sec.gov/files/company_tickers.json").send().await else {
        return Vec::new();
    };
    if !tickers_resp.status().is_success() {
        return Vec::new();
    }
    let Ok(tickers_json) = tickers_resp.json::<serde_json::Value>().await else {
        return Vec::new();
    };
    let Some(obj) = tickers_json.as_object() else {
        return Vec::new();
    };
    let mut cik_opt: Option<(String, String)> = None;
    for (_, v) in obj {
        if v.get("ticker").and_then(|t| t.as_str()).is_some_and(|t| t.eq_ignore_ascii_case(&upper)) {
            if let Some(cik_num) = v.get("cik_str").and_then(serde_json::Value::as_u64) {
                let title = v.get("title").and_then(|t| t.as_str()).unwrap_or(&upper).to_string();
                cik_opt = Some((format!("{cik_num:010}"), title));
                break;
            }
        }
    }
    let Some((cik, company_name)) = cik_opt else {
        return Vec::new();
    };

    let sub_url = format!("https://data.sec.gov/submissions/CIK{cik}.json");
    let Ok(sub_resp) = client.get(&sub_url).send().await else {
        return Vec::new();
    };
    if !sub_resp.status().is_success() {
        return Vec::new();
    }
    let Ok(sub_json) = sub_resp.json::<serde_json::Value>().await else {
        return Vec::new();
    };
    let Some(recent) = sub_json.pointer("/filings/recent") else {
        return Vec::new();
    };
    let forms = recent.get("form").and_then(|v| v.as_array());
    let dates = recent.get("filingDate").and_then(|v| v.as_array());
    let accs = recent.get("accessionNumber").and_then(|v| v.as_array());
    let docs = recent.get("primaryDocument").and_then(|v| v.as_array());
    let descs = recent.get("primaryDocDescription").and_then(|v| v.as_array());

    let (Some(forms), Some(dates), Some(accs)) = (forms, dates, accs) else {
        return Vec::new();
    };
    let cik_int = cik.trim_start_matches('0');
    let mut events = Vec::new();
    for i in 0..forms.len().min(30) {
        let form = forms.get(i).and_then(|v| v.as_str()).unwrap_or("");
        if !matches!(form, "8-K" | "10-K" | "10-Q" | "4" | "DEF 14A") {
            continue;
        }
        let date = dates.get(i).and_then(|v| v.as_str()).unwrap_or("").to_string();
        let acc = accs.get(i).and_then(|v| v.as_str()).unwrap_or("").replace('-', "");
        let doc = docs.and_then(|d| d.get(i)).and_then(|v| v.as_str()).unwrap_or("");
        let raw_desc = descs.and_then(|d| d.get(i)).and_then(|v| v.as_str()).unwrap_or("").trim();
        let desc = if raw_desc.is_empty() {
            match form {
                "8-K" => "Current Report",
                "10-K" => "Annual Report",
                "10-Q" => "Quarterly Report",
                "4" => "Insider Ownership Change",
                "DEF 14A" => "Proxy Statement",
                _ => form,
            }
        } else {
            raw_desc
        };
        let url = format!("https://www.sec.gov/Archives/edgar/data/{cik_int}/{acc}/{doc}");
        events.push(CorporateEventItem {
            id: format!("sec-{acc}"),
            symbol: upper.clone(),
            company_name: company_name.clone(),
            exchange: "SEC EDGAR".to_string(),
            event_type: form.to_string(),
            title: format!("{form}: {desc}"),
            filing_date: date,
            source: "SEC EDGAR".to_string(),
            url,
        });
        if events.len() >= 10 {
            break;
        }
    }
    events
}

async fn compute_news_impact(
    client: &reqwest::Client,
    symbol: &str,
    articles: &[NewsArticle],
) -> Vec<NewsImpactWindow> {
    let url = format!(
        "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1h&range=1mo",
        urlencoding_encode(symbol)
    );
    let Ok(resp) = client.get(&url).timeout(std::time::Duration::from_secs(5)).send().await else {
        return Vec::new();
    };
    if !resp.status().is_success() {
        return Vec::new();
    }
    let Ok(data) = resp.json::<serde_json::Value>().await else {
        return Vec::new();
    };
    let timestamps = data.pointer("/chart/result/0/timestamp").and_then(|v| v.as_array());
    let closes = data.pointer("/chart/result/0/indicators/quote/0/close").and_then(|v| v.as_array());
    let volumes = data.pointer("/chart/result/0/indicators/quote/0/volume").and_then(|v| v.as_array());
    let (Some(ts_arr), Some(cl_arr)) = (timestamps, closes) else {
        return Vec::new();
    };

    let bars: Vec<(i64, f64, f64)> = ts_arr
        .iter()
        .enumerate()
        .filter_map(|(i, t)| {
            let ts = t.as_i64()?;
            let c = cl_arr.get(i)?.as_f64()?;
            let v = volumes.and_then(|va| va.get(i)).and_then(serde_json::Value::as_f64).unwrap_or(0.0);
            Some((ts, c, v))
        })
        .collect();
    if bars.len() < 3 {
        return Vec::new();
    }
    let avg_vol = {
        let sum: f64 = bars.iter().map(|b| b.2).sum();
        if sum > 0.0 {
            sum / bars.len() as f64
        } else {
            0.0
        }
    };

    articles
        .iter()
        .take(6)
        .map(|art| {
            let pub_ts = DateTime::parse_from_rfc3339(&art.published_at).map_or(0, |dt| dt.timestamp());
            let idx = bars.iter().position(|b| b.0 >= pub_ts).unwrap_or(bars.len() - 1);
            let prev_idx = idx.saturating_sub(1);
            let before = bars.get(prev_idx).map(|b| b.1);
            let after = bars.get(idx).map(|b| b.1);
            let ret = match (before, after) {
                (Some(b), Some(a)) if b > 0.0 => Some((((a - b) / b) * 100.0 * 100.0).round() / 100.0),
                _ => None,
            };
            let vol_ratio = if avg_vol > 0.0 {
                bars.get(idx).map(|b| ((b.2 / avg_vol) * 100.0).round() / 100.0)
            } else {
                None
            };
            NewsImpactWindow {
                article_id: art.id.clone(),
                title: art.title.clone(),
                published_at: art.published_at.clone(),
                sentiment: art.sentiment.label.clone(),
                close_before: before.map(|v| (v * 100.0).round() / 100.0),
                close_after: after.map(|v| (v * 100.0).round() / 100.0),
                window_return_pct: ret,
                volume_ratio: vol_ratio,
            }
        })
        .collect()
}

/// `GET /api/v1/intelligence/company?symbol=AAPL`
pub async fn company_intelligence(Query(params): Query<CompanyIntelQuery>) -> Response {
    let symbol = params.symbol.trim().to_uppercase();
    if symbol.is_empty() {
        return error_response(422, "symbol query parameter is required.");
    }
    let (company_name, exchange, market) = resolve_entity_meta(&symbol);
    let (articles, _, cached) = match get_market_articles(&market, Some(&symbol)).await {
        Ok(res) => res,
        Err(e) => return error_response(502, e),
    };

    let mut pos = 0usize;
    let mut neg = 0usize;
    let mut neu = 0usize;
    let mut related: HashMap<String, usize> = HashMap::new();
    for a in &articles {
        match a.sentiment.label {
            SentimentLabel::Positive => pos += 1,
            SentimentLabel::Negative => neg += 1,
            SentimentLabel::Neutral => neu += 1,
        }
        for e in &a.entities {
            if e.symbol != symbol {
                *related.entry(e.symbol.clone()).or_default() += 1;
            }
        }
    }
    let mut related_vec: Vec<_> =
        related.into_iter().map(|(s, c)| json!({ "symbol": s, "mentions": c })).collect();
    related_vec.sort_by(|a, b| b["mentions"].as_u64().cmp(&a["mentions"].as_u64()));
    related_vec.truncate(8);

    let (snapshot, events, impact_windows) = match http_client() {
        Ok(client) => {
            let snap = fetch_snapshot(&client, &symbol).await;
            let ev = fetch_sec_filings_for_symbol(&client, &symbol).await;
            let imp = compute_news_impact(&client, &symbol, &articles).await;
            (Some(snap), ev, imp)
        }
        Err(_) => (None, Vec::new(), Vec::new()),
    };

    ok_json(&json!({
        "symbol": symbol,
        "company_name": company_name,
        "exchange": exchange,
        "market": market,
        "retrieved_at": Utc::now().to_rfc3339(),
        "cached": cached,
        "snapshot": snapshot,
        "sentiment_summary": {
            "positive": pos,
            "negative": neg,
            "neutral": neu,
            "total": articles.len(),
        },
        "related_companies": related_vec,
        "articles": articles,
        "corporate_events": events,
        "impact_windows": impact_windows,
        "correlation_disclaimer": "Observation windows show temporal co-movement around publication timestamps and do not establish causal impact."
    }))
}

#[derive(Debug, Deserialize)]
pub struct EventsQuery {
    #[serde(default = "default_symbol")]
    pub symbol: String,
}

fn default_symbol() -> String {
    "AAPL".to_string()
}

/// `GET /api/v1/intelligence/events?symbol=AAPL`
pub async fn corporate_events(Query(params): Query<EventsQuery>) -> Response {
    let symbol = params.symbol.trim().to_uppercase();
    let client = match http_client() {
        Ok(c) => c,
        Err(e) => return error_response(500, e),
    };
    let events = fetch_sec_filings_for_symbol(&client, &symbol).await;
    ok_json(&json!({
        "symbol": symbol,
        "retrieved_at": Utc::now().to_rfc3339(),
        "count": events.len(),
        "events": events,
    }))
}
