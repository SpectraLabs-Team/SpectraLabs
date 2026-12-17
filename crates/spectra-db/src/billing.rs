//! M47: India Monetization & Billing Engine.
//!
//! Handles subscription management, Razorpay UPI Autopay / card recurring billing,
//! user GST billing profiles, statutory Indian tax calculation (CGST/SGST vs IGST),
//! sequential GST invoice numbering, and tier-based feature gating.

use chrono::{DateTime, Datelike, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::Error;

/// Seller legal information for SpectraLabs India.
pub const SELLER_LEGAL_NAME: &str = "SpectraLabs Quantitative Technologies Private Limited";
pub const SELLER_GSTIN: &str = "27AALCS9821M1Z5";
pub const SELLER_STATE: &str = "Maharashtra";
pub const SELLER_STATE_CODE: &str = "27";
pub const SELLER_PAN: &str = "AALCS9821M";
pub const SELLER_ADDRESS: &str =
    "Unit 402, Trade World, B-Wing, Senapati Bapat Marg, Lower Parel, Mumbai, Maharashtra 400013";
pub const HSN_SAC_CODE: &str = "998314"; // Information technology software services

/// Standard Indian GST tax rate (18.0%).
pub const GST_RATE_PERCENT: f64 = 18.0;

/// Indian subscription plan tiers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlanTier {
    Free,
    Plus,
    Pro,
    Institutional,
}

impl PlanTier {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Free => "free",
            Self::Plus => "plus",
            Self::Pro => "pro",
            Self::Institutional => "institutional",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "free" => Some(Self::Free),
            "plus" => Some(Self::Plus),
            "pro" => Some(Self::Pro),
            "institutional" => Some(Self::Institutional),
            _ => None,
        }
    }

    pub fn display_name(self) -> &'static str {
        match self {
            Self::Free => "Free Tier",
            Self::Plus => "Plus Trader",
            Self::Pro => "Pro Quant",
            Self::Institutional => "Institutional / PMS",
        }
    }
}

/// Billing recurring interval.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BillingInterval {
    Monthly,
    Yearly,
}

impl BillingInterval {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Monthly => "monthly",
            Self::Yearly => "yearly",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "monthly" => Some(Self::Monthly),
            "yearly" => Some(Self::Yearly),
            _ => None,
        }
    }
}

/// Subscription state.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SubscriptionStatus {
    Active,
    Created,
    Authenticated,
    PastDue,
    Paused,
    Canceled,
}

impl SubscriptionStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Active => "active",
            Self::Created => "created",
            Self::Authenticated => "authenticated",
            Self::PastDue => "past_due",
            Self::Paused => "paused",
            Self::Canceled => "canceled",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "active" => Some(Self::Active),
            "created" => Some(Self::Created),
            "authenticated" => Some(Self::Authenticated),
            "past_due" => Some(Self::PastDue),
            "paused" => Some(Self::Paused),
            "canceled" => Some(Self::Canceled),
            _ => None,
        }
    }
}

/// Public plan catalog item.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlanCatalogItem {
    pub id: String,
    pub tier: PlanTier,
    pub name: String,
    pub description: String,
    pub monthly_price_paisa: i64,
    pub yearly_price_paisa: i64,
    pub currency: String,
    pub features: Vec<String>,
    pub recommended: bool,
}

/// Returns the official active plans catalog for SpectraLabs.
pub fn get_plans_catalog() -> Vec<PlanCatalogItem> {
    vec![
        PlanCatalogItem {
            id: "plan_free".to_string(),
            tier: PlanTier::Free,
            name: "Free Tier".to_string(),
            description: "Essential screener and daily backtesting for curious traders".to_string(),
            monthly_price_paisa: 0,
            yearly_price_paisa: 0,
            currency: "INR".to_string(),
            features: vec![
                "EOD Technical & Fundamental Screener (M37)".to_string(),
                "5 Backtests per day with daily candles".to_string(),
                "Access to Standard Charting & Technical Overlays".to_string(),
                "Community Discord support".to_string(),
            ],
            recommended: false,
        },
        PlanCatalogItem {
            id: "plan_plus".to_string(),
            tier: PlanTier::Plus,
            name: "Plus Trader".to_string(),
            description: "Expanded computation limits, 15-minute intraday bars, 1,000 Monte Carlo paths, and custom indicator scripting".to_string(),
            monthly_price_paisa: 49_900, // ₹499.00
            yearly_price_paisa: 499_000, // ₹4,990.00 (~17% off / 2 months free)
            currency: "INR".to_string(),
            features: vec![
                "50 Backtests per day with 15-minute & EOD candles".to_string(),
                "3 Years historical Parquet tick & candle data".to_string(),
                "1,000 Monte Carlo simulation paths per portfolio".to_string(),
                "2 concurrent backtest execution slots".to_string(),
                "NSE & BSE Equities + Top 50 Index F&O contracts".to_string(),
                "Custom Formula Indicator Language (up to 10 saved formulas)".to_string(),
                "Live market streaming for 10 watchlist tickers".to_string(),
                "Standard email support (24-hour turnaround)".to_string(),
            ],
            recommended: false,
        },
        PlanCatalogItem {
            id: "plan_pro".to_string(),
            tier: PlanTier::Pro,
            name: "Pro Quant".to_string(),
            description: "For active traders requiring automated F&O analytics, BYOK broker execution, and real-time alerts".to_string(),
            monthly_price_paisa: 119_900, // ₹1,199.00
            yearly_price_paisa: 1_199_000, // ₹11,990.00 (2 months free)
            currency: "INR".to_string(),
            features: vec![
                "Unlimited Backtesting (10M bars/sec on 10-Yr Parquet Lake)".to_string(),
                "Bring-Your-Own-Key (BYOK) Zerodha Kite & DhanHQ routing".to_string(),
                "1-Click SEBI compliant trade confirmation".to_string(),
                "Custom Formula Indicator Language".to_string(),
                "Scheduled EOD Formula Scanner Daemon".to_string(),
                "9:00 AM IST Pre-Market Intelligence Card with GIFT Nifty".to_string(),
                "Multi-Channel Real-Time Alerts (In-App, Toasts, Web Push, Telegram)".to_string(),
            ],
            recommended: true,
        },
        PlanCatalogItem {
            id: "plan_institutional".to_string(),
            tier: PlanTier::Institutional,
            name: "Institutional / PMS".to_string(),
            description: "Advanced quantitative portfolio analytics, factor attribution, and client tear-sheets for SEBI Registered Analysts & PMS".to_string(),
            monthly_price_paisa: 799_900, // ₹7,999.00
            yearly_price_paisa: 7_999_000, // ₹79,990.00
            currency: "INR".to_string(),
            features: vec![
                "Everything in Pro Quant".to_string(),
                "High-Concurrency Parallel CPU Engine for Monte Carlo VaR & sweeps".to_string(),
                "Portfolio Lab: multi-asset baskets, risk parity & mean-variance".to_string(),
                "Dividend Corporate Actions Calendar & TDS Cashflow Projections".to_string(),
                "Global Macro Regime Classifier & Multi-Factor Sensitivity Matrix".to_string(),
                "White-labeled Institutional Client PDF Performance Tear-Sheets".to_string(),
                "Multi-seat workspace team access & priority API limits".to_string(),
            ],
            recommended: false,
        },
    ]
}

/// Validates GSTIN format and returns the 2-digit state code if valid.
/// Format: 2 digits state code + 5 chars PAN chars + 4 chars PAN digits + 1 char PAN letter + 1 entity digit + 'Z' + 1 checksum digit.
pub fn validate_gstin(gstin: &str) -> Result<String, Error> {
    let s = gstin.trim().to_uppercase();
    if s.len() != 15 {
        return Err(Error::Protocol("GSTIN must be exactly 15 characters in length".to_string()));
    }
    let chars: Vec<char> = s.chars().collect();
    // First 2 chars must be numeric (state code)
    if !chars[0].is_ascii_digit() || !chars[1].is_ascii_digit() {
        return Err(Error::Protocol(
            "GSTIN must begin with a 2-digit Indian State Code (01-38 or 97)".to_string(),
        ));
    }
    // Chars 2..7 must be alphabetic
    for i in 2..7 {
        if !chars[i].is_ascii_alphabetic() {
            return Err(Error::Protocol("GSTIN characters 3-7 must be alphabetic (PAN prefix)".to_string()));
        }
    }
    // Chars 7..11 must be digits
    for i in 7..11 {
        if !chars[i].is_ascii_digit() {
            return Err(Error::Protocol("GSTIN characters 8-11 must be numeric (PAN digits)".to_string()));
        }
    }
    // Char 11 must be alphabetic
    if !chars[11].is_ascii_alphabetic() {
        return Err(Error::Protocol("GSTIN character 12 must be an alphabetic PAN check letter".to_string()));
    }
    // Char 13 must be 'Z'
    if chars[13] != 'Z' {
        return Err(Error::Protocol("GSTIN character 14 must be default 'Z'".to_string()));
    }
    let state_code = format!("{}{}", chars[0], chars[1]);
    Ok(state_code)
}

/// Computes Indian GST tax components based on customer state code and seller location (Maharashtra - 27).
///
/// Returns `(cgst_paisa, sgst_paisa, igst_paisa, total_paisa)`:
/// - If customer is in Maharashtra (`state_code == "27"`): 9% CGST + 9% SGST, 0% IGST.
/// - If customer is outside Maharashtra (`state_code != "27"`): 0% CGST, 0% SGST, 18% IGST.
pub fn calculate_gst(subtotal_paisa: i64, customer_state_code: &str) -> (i64, i64, i64, i64) {
    if subtotal_paisa <= 0 {
        return (0, 0, 0, 0);
    }
    let is_intra_state = customer_state_code.trim() == SELLER_STATE_CODE;
    if is_intra_state {
        // 9% CGST + 9% SGST
        let cgst = (subtotal_paisa * 9 + 50) / 100;
        let sgst = (subtotal_paisa * 9 + 50) / 100;
        let total = subtotal_paisa + cgst + sgst;
        (cgst, sgst, 0, total)
    } else {
        // 18% IGST
        let igst = (subtotal_paisa * 18 + 50) / 100;
        let total = subtotal_paisa + igst;
        (0, 0, igst, total)
    }
}

/// Generates an official Indian Financial Year string (e.g. `2026-27`).
/// In India, FY runs from April 1 to March 31.
pub fn get_financial_year(dt: DateTime<Utc>) -> String {
    let year = dt.year();
    let month = dt.month();
    if month >= 4 {
        format!("{}-{:02}", year, (year + 1) % 100)
    } else {
        format!("{}-{:02}", year - 1, year % 100)
    }
}

/// Database model for a user/workspace subscription.
#[derive(Debug, Clone, FromRow, Serialize, Deserialize)]
pub struct Subscription {
    pub id: Uuid,
    pub user_id: Uuid,
    pub workspace_id: Option<Uuid>,
    pub plan_tier: String,
    pub billing_interval: String,
    pub status: String,
    pub razorpay_subscription_id: Option<String>,
    pub razorpay_plan_id: Option<String>,
    pub razorpay_customer_id: Option<String>,
    pub current_period_start: DateTime<Utc>,
    pub current_period_end: DateTime<Utc>,
    pub cancel_at_period_end: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Database model for user GST billing profile.
#[derive(Debug, Clone, FromRow, Serialize, Deserialize)]
pub struct GstBillingProfile {
    pub id: Uuid,
    pub user_id: Uuid,
    pub business_name: String,
    pub gstin: Option<String>,
    pub pan: Option<String>,
    pub billing_address: String,
    pub city: String,
    pub state: String,
    pub state_code: String,
    pub pincode: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Database model for an official GST tax invoice.
#[derive(Debug, Clone, FromRow, Serialize, Deserialize)]
pub struct Invoice {
    pub id: Uuid,
    pub invoice_number: String,
    pub user_id: Uuid,
    pub workspace_id: Option<Uuid>,
    pub subscription_id: Option<Uuid>,
    pub plan_tier: String,
    pub billing_interval: String,
    pub hsn_sac: String,
    pub subtotal_paisa: i64,
    pub cgst_paisa: i64,
    pub sgst_paisa: i64,
    pub igst_paisa: i64,
    pub total_paisa: i64,
    pub tax_rate_percent: f64,
    pub currency: String,
    pub seller_gstin: String,
    pub customer_gstin: Option<String>,
    pub customer_business_name: String,
    pub customer_state: String,
    pub customer_state_code: String,
    pub status: String,
    pub razorpay_payment_id: Option<String>,
    pub razorpay_signature: Option<String>,
    pub paid_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
}

/// Retrieves or initializes the default Free tier subscription for a user.
pub async fn get_or_create_default_subscription(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Option<Uuid>,
) -> Result<Subscription, Error> {
    if let Some(sub) = sqlx::query_as::<_, Subscription>(
        r"
        SELECT id, user_id, workspace_id, plan_tier, billing_interval, status,
               razorpay_subscription_id, razorpay_plan_id, razorpay_customer_id,
               current_period_start, current_period_end, cancel_at_period_end,
               created_at, updated_at
        FROM subscriptions
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 1
        ",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await?
    {
        return Ok(sub);
    }

    let sub = sqlx::query_as::<_, Subscription>(
        r"
        INSERT INTO subscriptions (
            user_id, workspace_id, plan_tier, billing_interval, status,
            current_period_start, current_period_end, cancel_at_period_end
        )
        VALUES ($1, $2, 'free', 'monthly', 'active', now(), now() + interval '365 days', false)
        RETURNING id, user_id, workspace_id, plan_tier, billing_interval, status,
                  razorpay_subscription_id, razorpay_plan_id, razorpay_customer_id,
                  current_period_start, current_period_end, cancel_at_period_end,
                  created_at, updated_at
        ",
    )
    .bind(user_id)
    .bind(workspace_id)
    .fetch_one(pool)
    .await?;

    Ok(sub)
}

/// Updates or records an active subscription transition.
pub async fn upsert_subscription(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Option<Uuid>,
    plan_tier: PlanTier,
    billing_interval: BillingInterval,
    status: SubscriptionStatus,
    razorpay_subscription_id: Option<&str>,
    razorpay_plan_id: Option<&str>,
    razorpay_customer_id: Option<&str>,
    period_start: DateTime<Utc>,
    period_end: DateTime<Utc>,
) -> Result<Subscription, Error> {
    let sub = sqlx::query_as::<_, Subscription>(
        r"
        INSERT INTO subscriptions (
            user_id, workspace_id, plan_tier, billing_interval, status,
            razorpay_subscription_id, razorpay_plan_id, razorpay_customer_id,
            current_period_start, current_period_end, cancel_at_period_end, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, false, now())
        ON CONFLICT (razorpay_subscription_id) WHERE razorpay_subscription_id IS NOT NULL
        DO UPDATE SET
            plan_tier = EXCLUDED.plan_tier,
            billing_interval = EXCLUDED.billing_interval,
            status = EXCLUDED.status,
            current_period_start = EXCLUDED.current_period_start,
            current_period_end = EXCLUDED.current_period_end,
            updated_at = now()
        RETURNING id, user_id, workspace_id, plan_tier, billing_interval, status,
                  razorpay_subscription_id, razorpay_plan_id, razorpay_customer_id,
                  current_period_start, current_period_end, cancel_at_period_end,
                  created_at, updated_at
        ",
    )
    .bind(user_id)
    .bind(workspace_id)
    .bind(plan_tier.as_str())
    .bind(billing_interval.as_str())
    .bind(status.as_str())
    .bind(razorpay_subscription_id)
    .bind(razorpay_plan_id)
    .bind(razorpay_customer_id)
    .bind(period_start)
    .bind(period_end)
    .fetch_one(pool)
    .await?;

    Ok(sub)
}

/// Checks whether a user has already used their one-time free trial.
pub async fn has_used_free_trial(pool: &PgPool, user_id: Uuid) -> Result<bool, Error> {
    let count: i64 = sqlx::query_scalar(
        r"
        SELECT COUNT(*)
        FROM subscriptions
        WHERE user_id = $1
          AND razorpay_subscription_id LIKE 'trial_%'
        ",
    )
    .bind(user_id)
    .fetch_one(pool)
    .await?;

    Ok(count > 0)
}

/// Activates a one-time free trial for `tier` lasting `days` days.
pub async fn start_free_trial(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Option<Uuid>,
    tier: PlanTier,
    days: i64,
) -> Result<Subscription, Error> {
    let now = Utc::now();
    let period_end = now + chrono::Duration::days(days);
    let trial_id = format!("trial_{}", user_id.simple());
    let plan_id = format!("plan_{}_trial", tier.as_str());

    upsert_subscription(
        pool,
        user_id,
        workspace_id,
        tier,
        BillingInterval::Monthly,
        SubscriptionStatus::Authenticated,
        Some(&trial_id),
        Some(&plan_id),
        None,
        now,
        period_end,
    )
    .await
}

/// Fetches the user's GST billing profile.
pub async fn get_gst_profile(pool: &PgPool, user_id: Uuid) -> Result<Option<GstBillingProfile>, Error> {
    let profile = sqlx::query_as::<_, GstBillingProfile>(
        r"
        SELECT id, user_id, business_name, gstin, pan, billing_address,
               city, state, state_code, pincode, created_at, updated_at
        FROM gst_billing_profiles
        WHERE user_id = $1
        ",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await?;

    Ok(profile)
}

/// Creates or updates a user's GST billing profile.
pub async fn upsert_gst_profile(
    pool: &PgPool,
    user_id: Uuid,
    business_name: &str,
    gstin: Option<&str>,
    pan: Option<&str>,
    billing_address: &str,
    city: &str,
    state: &str,
    state_code: &str,
    pincode: &str,
) -> Result<GstBillingProfile, Error> {
    let profile = sqlx::query_as::<_, GstBillingProfile>(
        r"
        INSERT INTO gst_billing_profiles (
            user_id, business_name, gstin, pan, billing_address,
            city, state, state_code, pincode, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
        ON CONFLICT (user_id)
        DO UPDATE SET
            business_name = EXCLUDED.business_name,
            gstin = EXCLUDED.gstin,
            pan = EXCLUDED.pan,
            billing_address = EXCLUDED.billing_address,
            city = EXCLUDED.city,
            state = EXCLUDED.state,
            state_code = EXCLUDED.state_code,
            pincode = EXCLUDED.pincode,
            updated_at = now()
        RETURNING id, user_id, business_name, gstin, pan, billing_address,
                  city, state, state_code, pincode, created_at, updated_at
        ",
    )
    .bind(user_id)
    .bind(business_name)
    .bind(gstin)
    .bind(pan)
    .bind(billing_address)
    .bind(city)
    .bind(state)
    .bind(state_code)
    .bind(pincode)
    .fetch_one(pool)
    .await?;

    Ok(profile)
}

/// Generates the next sequential invoice number for a given timestamp (e.g. `SL/2026-27/0001`).
pub async fn generate_next_invoice_number(pool: &PgPool, paid_at: DateTime<Utc>) -> Result<String, Error> {
    let fy = get_financial_year(paid_at);
    let row: (i32,) = sqlx::query_as(
        r"
        INSERT INTO invoice_sequences (financial_year, current_seq)
        VALUES ($1, 1)
        ON CONFLICT (financial_year)
        DO UPDATE SET current_seq = invoice_sequences.current_seq + 1
        RETURNING current_seq
        ",
    )
    .bind(&fy)
    .fetch_one(pool)
    .await?;

    Ok(format!("SL/{}/{:04}", fy, row.0))
}

/// Creates and records an official GST tax invoice.
pub async fn create_invoice(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Option<Uuid>,
    subscription_id: Option<Uuid>,
    plan_tier: PlanTier,
    billing_interval: BillingInterval,
    subtotal_paisa: i64,
    customer_business_name: &str,
    customer_gstin: Option<&str>,
    customer_state: &str,
    customer_state_code: &str,
    razorpay_payment_id: Option<&str>,
    razorpay_signature: Option<&str>,
    paid_at: DateTime<Utc>,
) -> Result<Invoice, Error> {
    let (cgst, sgst, igst, total) = calculate_gst(subtotal_paisa, customer_state_code);
    let invoice_num = generate_next_invoice_number(pool, paid_at).await?;

    let invoice = sqlx::query_as::<_, Invoice>(
        r"
        INSERT INTO invoices (
            invoice_number, user_id, workspace_id, subscription_id, plan_tier,
            billing_interval, hsn_sac, subtotal_paisa, cgst_paisa, sgst_paisa, igst_paisa,
            total_paisa, tax_rate_percent, currency, seller_gstin, customer_gstin,
            customer_business_name, customer_state, customer_state_code, status,
            razorpay_payment_id, razorpay_signature, paid_at, created_at
        )
        VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'INR', $14,
            $15, $16, $17, $18, 'paid', $19, $20, $21, now()
        )
        RETURNING id, invoice_number, user_id, workspace_id, subscription_id, plan_tier,
                  billing_interval, hsn_sac, subtotal_paisa, cgst_paisa, sgst_paisa, igst_paisa,
                  total_paisa, tax_rate_percent, currency, seller_gstin, customer_gstin,
                  customer_business_name, customer_state, customer_state_code, status,
                  razorpay_payment_id, razorpay_signature, paid_at, created_at
        ",
    )
    .bind(invoice_num)
    .bind(user_id)
    .bind(workspace_id)
    .bind(subscription_id)
    .bind(plan_tier.as_str())
    .bind(billing_interval.as_str())
    .bind(HSN_SAC_CODE)
    .bind(subtotal_paisa)
    .bind(cgst)
    .bind(sgst)
    .bind(igst)
    .bind(total)
    .bind(GST_RATE_PERCENT)
    .bind(SELLER_GSTIN)
    .bind(customer_gstin)
    .bind(customer_business_name)
    .bind(customer_state)
    .bind(customer_state_code)
    .bind(razorpay_payment_id)
    .bind(razorpay_signature)
    .bind(paid_at)
    .fetch_one(pool)
    .await?;

    Ok(invoice)
}

/// Lists tax invoices for a user.
pub async fn list_invoices(
    pool: &PgPool,
    user_id: Uuid,
    limit: i64,
    offset: i64,
) -> Result<Vec<Invoice>, Error> {
    let lim = limit.clamp(1, 100);
    let off = offset.max(0);

    let invoices = sqlx::query_as::<_, Invoice>(
        r"
        SELECT id, invoice_number, user_id, workspace_id, subscription_id, plan_tier,
               billing_interval, hsn_sac, subtotal_paisa, cgst_paisa, sgst_paisa, igst_paisa,
               total_paisa, tax_rate_percent, currency, seller_gstin, customer_gstin,
               customer_business_name, customer_state, customer_state_code, status,
               razorpay_payment_id, razorpay_signature, paid_at, created_at
        FROM invoices
        WHERE user_id = $1
        ORDER BY paid_at DESC
        LIMIT $2 OFFSET $3
        ",
    )
    .bind(user_id)
    .bind(lim)
    .bind(off)
    .fetch_all(pool)
    .await?;

    Ok(invoices)
}

/// Fetches a specific invoice by ID.
pub async fn get_invoice_by_id(
    pool: &PgPool,
    invoice_id: Uuid,
    user_id: Uuid,
) -> Result<Option<Invoice>, Error> {
    let invoice = sqlx::query_as::<_, Invoice>(
        r"
        SELECT id, invoice_number, user_id, workspace_id, subscription_id, plan_tier,
               billing_interval, hsn_sac, subtotal_paisa, cgst_paisa, sgst_paisa, igst_paisa,
               total_paisa, tax_rate_percent, currency, seller_gstin, customer_gstin,
               customer_business_name, customer_state, customer_state_code, status,
               razorpay_payment_id, razorpay_signature, paid_at, created_at
        FROM invoices
        WHERE id = $1 AND user_id = $2
        ",
    )
    .bind(invoice_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;

    Ok(invoice)
}
