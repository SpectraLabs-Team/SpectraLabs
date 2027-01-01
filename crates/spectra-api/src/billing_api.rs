//! M47: India Monetization & Billing API.
//!
//! Exposes endpoints for managing Razorpay subscriptions (UPI Autopay & recurring cards),
//! GST billing profiles, tax invoices with statutory Indian tax components (CGST/SGST vs IGST),
//! and processing Razorpay webhooks.

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::Extension;
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use spectra_db::billing::{
    self, BillingInterval, PlanTier, Subscription, SubscriptionStatus, SELLER_ADDRESS, SELLER_GSTIN,
    SELLER_LEGAL_NAME, SELLER_PAN, SELLER_STATE, SELLER_STATE_CODE,
};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::jobs_api::{context, to_json};
use crate::{error_response, AppState, Identity};

/// Public plan catalog item for API documentation and client consumption.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PlanItemDoc {
    pub id: String,
    pub tier: String,
    pub name: String,
    pub description: String,
    pub monthly_price_paisa: i64,
    pub yearly_price_paisa: i64,
    pub currency: String,
    pub features: Vec<String>,
    pub recommended: bool,
}

/// Plans response payload.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PlansCatalogResponse {
    pub plans: Vec<PlanItemDoc>,
    pub seller_info: SellerInfoDoc,
}

/// Seller entity documentation.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SellerInfoDoc {
    pub legal_name: String,
    pub gstin: String,
    pub pan: String,
    pub state: String,
    pub state_code: String,
    pub address: String,
}

/// Subscription summary response.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SubscriptionSummaryResponse {
    pub id: String,
    pub plan_tier: String,
    pub plan_name: String,
    pub billing_interval: String,
    pub status: String,
    pub current_period_start: String,
    pub current_period_end: String,
    pub cancel_at_period_end: bool,
    pub features: Vec<String>,
    #[serde(default)]
    pub is_trial: bool,
    #[serde(default)]
    pub trial_eligible: bool,
}

/// Request to initiate a Razorpay subscription / mandate order.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct CreateSubscriptionRequest {
    pub plan_tier: String,
    pub billing_interval: Option<String>,
    pub customer_name: Option<String>,
    pub customer_email: Option<String>,
    pub customer_phone: Option<String>,
}

/// Request to start a 7-day free trial of Plus or Pro.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct StartFreeTrialRequest {
    pub plan_tier: Option<String>,
}

/// Request to verify and activate subscription after Razorpay payment or UPI UTR.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct VerifySubscriptionRequest {
    pub subscription_id: String,
    pub razorpay_order_id: Option<String>,
    pub razorpay_payment_id: Option<String>,
    pub razorpay_signature: Option<String>,
    pub utr_number: Option<String>,
}

/// Checkout initialization response returned to Next.js / Razorpay SDK.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct CreateSubscriptionResponse {
    pub subscription_id: String,
    pub gateway_mode: String,
    pub razorpay_key_id: String,
    pub razorpay_order_id: Option<String>,
    pub merchant_upi_id: Option<String>,
    pub merchant_name: Option<String>,
    pub upi_uri: Option<String>,
    pub plan_tier: String,
    pub plan_name: String,
    pub billing_interval: String,
    pub subtotal_paisa: i64,
    pub estimated_gst_paisa: i64,
    pub estimated_total_paisa: i64,
    pub currency: String,
    pub customer_name: String,
    pub customer_email: String,
    pub customer_phone: String,
}

/// Request to update or register a GST billing profile.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct UpdateBillingProfileRequest {
    pub business_name: String,
    pub gstin: Option<String>,
    pub pan: Option<String>,
    pub billing_address: String,
    pub city: String,
    pub state: String,
    pub state_code: Option<String>,
    pub pincode: String,
}

/// Invoices list query params.
#[derive(Debug, Clone, Deserialize)]
pub struct InvoicesQuery {
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

/// Razorpay Webhook request payload.
#[derive(Debug, Clone, Deserialize)]
pub struct RazorpayWebhookPayload {
    pub event: String,
    #[serde(default)]
    pub payload: serde_json::Value,
}

/// GET /api/v1/billing/plans
pub(crate) async fn get_plans() -> Response {
    let catalog = billing::get_plans_catalog();
    let plans = catalog
        .into_iter()
        .map(|p| PlanItemDoc {
            id: p.id,
            tier: p.tier.as_str().to_string(),
            name: p.name,
            description: p.description,
            monthly_price_paisa: p.monthly_price_paisa,
            yearly_price_paisa: p.yearly_price_paisa,
            currency: p.currency,
            features: p.features,
            recommended: p.recommended,
        })
        .collect();
    to_json(
        200,
        &PlansCatalogResponse {
            plans,
            seller_info: SellerInfoDoc {
                legal_name: SELLER_LEGAL_NAME.to_string(),
                gstin: SELLER_GSTIN.to_string(),
                pan: SELLER_PAN.to_string(),
                state: SELLER_STATE.to_string(),
                state_code: SELLER_STATE_CODE.to_string(),
                address: SELLER_ADDRESS.to_string(),
            },
        },
    )
}

/// GET /api/v1/billing/subscription
pub(crate) async fn get_subscription(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, workspace_id) = match context(&st, &id) {
        Ok(c) => c,
        Err(_) if st.db.is_none() => {
            let now = Utc::now();
            let plans = billing::get_plans_catalog();
            let features = plans
                .iter()
                .find(|p| p.tier == PlanTier::Free)
                .map(|p| p.features.clone())
                .unwrap_or_default();
            return to_json(
                200,
                &SubscriptionSummaryResponse {
                    id: "00000000-0000-4000-8000-000000000001".to_string(),
                    plan_tier: "free".to_string(),
                    plan_name: "Starter".to_string(),
                    billing_interval: "monthly".to_string(),
                    status: "active".to_string(),
                    current_period_start: now.to_rfc3339(),
                    current_period_end: (now + chrono::Duration::days(365)).to_rfc3339(),
                    cancel_at_period_end: false,
                    features,
                    is_trial: false,
                    trial_eligible: true,
                },
            );
        }
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to view subscription status.");
    };

    let is_admin = is_platform_admin(&pool, user_id).await;
    let sub = match billing::get_or_create_default_subscription(&pool, user_id, Some(workspace_id)).await {
        Ok(s) => s,
        Err(e) => return error_response(500, format!("Failed to load subscription: {e}")),
    };

    let is_trial = sub.razorpay_subscription_id.as_deref().is_some_and(|s| s.starts_with("trial_"));
    let trial_expired = is_trial && sub.current_period_end < Utc::now();
    // Report the *effective* entitlement: an unpaid (created), canceled, past-due or
    // expired subscription resolves to Free (D-004, D-017), matching what the gating
    // checks enforce. Trials use status `authenticated` + a future period, so they resolve
    // to their tier until they expire.
    let tier = if is_admin {
        PlanTier::Institutional
    } else {
        resolve_entitled_tier(&sub.plan_tier, &sub.status, sub.current_period_end)
    };
    let used_trial = billing::has_used_free_trial(&pool, user_id).await.unwrap_or(false);
    let trial_eligible = !is_admin && !used_trial && tier == PlanTier::Free;
    let plans = billing::get_plans_catalog();
    let features = plans.iter().find(|p| p.tier == tier).map(|p| p.features.clone()).unwrap_or_default();

    to_json(
        200,
        &SubscriptionSummaryResponse {
            id: sub.id.to_string(),
            plan_tier: tier.as_str().to_string(),
            plan_name: tier.display_name().to_string(),
            billing_interval: sub.billing_interval,
            status: if trial_expired { "expired".to_string() } else { sub.status },
            current_period_start: sub.current_period_start.to_rfc3339(),
            current_period_end: sub.current_period_end.to_rfc3339(),
            cancel_at_period_end: sub.cancel_at_period_end,
            features,
            is_trial: is_trial && !trial_expired,
            trial_eligible,
        },
    )
}

/// POST /api/v1/billing/subscription/create
pub(crate) async fn create_subscription(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let (pool, workspace_id) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to create subscription.");
    };

    let Ok(bytes) = body else {
        return error_response(400, "Could not read the request body.");
    };
    let req: CreateSubscriptionRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid request payload: {e}")),
    };

    let Some(tier) = PlanTier::parse(&req.plan_tier) else {
        return error_response(400, "Invalid plan_tier: must be 'plus', 'pro' or 'institutional'");
    };
    if tier == PlanTier::Free {
        return error_response(400, "Cannot subscribe to free tier via payment gateway.");
    }

    let interval =
        req.billing_interval.as_deref().and_then(BillingInterval::parse).unwrap_or(BillingInterval::Monthly);

    let plans = billing::get_plans_catalog();
    let plan = plans.iter().find(|p| p.tier == tier).cloned().unwrap();
    let subtotal_paisa = match interval {
        BillingInterval::Monthly => plan.monthly_price_paisa,
        BillingInterval::Yearly => plan.yearly_price_paisa,
    };

    // Check user profile for GST state code, fallback to inter-state default
    let state_code = match billing::get_gst_profile(&pool, user_id).await {
        Ok(Some(p)) => p.state_code,
        _ => "29".to_string(), // default inter-state
    };
    let (cgst, sgst, igst, total_paisa) = billing::calculate_gst(subtotal_paisa, &state_code);
    let gst_paisa = cgst + sgst + igst;

    // Determine payment gateway mode:
    // 1) Razorpay Orders API if RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET are configured
    // 2) Direct Merchant UPI VPA if MERCHANT_UPI_ID / SPECTRA_UPI_ID is configured
    // 3) Unconfigured (explicitly blocked on checkout until merchant keys/VPA are set)
    let rzp_key = std::env::var("RAZORPAY_KEY_ID").ok().filter(|s| !s.trim().is_empty());
    let rzp_secret = std::env::var("RAZORPAY_KEY_SECRET").ok().filter(|s| !s.trim().is_empty());
    let merchant_upi = std::env::var("MERCHANT_UPI_ID")
        .or_else(|_| std::env::var("SPECTRA_UPI_ID"))
        .ok()
        .filter(|s| !s.trim().is_empty());
    let merchant_name = std::env::var("MERCHANT_NAME").unwrap_or_else(|_| "SpectraLabs".to_string());

    let mut sub_id = format!("sub_rzp_{}_{}", tier.as_str(), &Uuid::now_v7().to_string()[..8]);
    let mut gateway_mode = "unconfigured".to_string();
    let mut razorpay_order_id: Option<String> = None;
    let mut upi_uri: Option<String> = None;

    if let (Some(key_id), Some(key_secret)) = (rzp_key.as_ref(), rzp_secret.as_ref()) {
        let client = reqwest::Client::new();
        let order_payload = json!({
            "amount": total_paisa,
            "currency": "INR",
            "receipt": sub_id,
            "notes": {
                "user_id": user_id.to_string(),
                "workspace_id": workspace_id.to_string(),
                "plan_tier": tier.as_str(),
                "billing_interval": interval.as_str(),
            }
        });
        match client
            .post("https://api.razorpay.com/v1/orders")
            .basic_auth(key_id, Some(key_secret))
            .json(&order_payload)
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                if let Ok(val) = resp.json::<serde_json::Value>().await {
                    if let Some(oid) = val.get("id").and_then(|v| v.as_str()) {
                        gateway_mode = "razorpay".to_string();
                        razorpay_order_id = Some(oid.to_string());
                        sub_id = oid.to_string();
                    }
                }
            }
            Ok(resp) => {
                let err_txt = resp.text().await.unwrap_or_default();
                tracing::error!(error = %err_txt, "Razorpay order creation failed");
                return error_response(502, "Payment provider rejected order creation. Please try again.");
            }
            Err(e) => {
                tracing::error!(error = %e, "could not reach Razorpay API");
                return error_response(502, "Payment provider is temporarily unreachable. Please try again.");
            }
        }
    } else if let Some(vpa) = merchant_upi.as_ref() {
        gateway_mode = "upi_direct".to_string();
        let amount_inr = (total_paisa as f64) / 100.0;
        let encoded_name = merchant_name.replace(' ', "%20");
        upi_uri = Some(format!(
            "upi://pay?pa={}&pn={}&am={:.2}&cu=INR&tn={}",
            vpa.trim(),
            encoded_name,
            amount_inr,
            sub_id
        ));
    }

    // Record pending subscription in database
    let now = Utc::now();
    let period_end = match interval {
        BillingInterval::Monthly => now + Duration::days(30),
        BillingInterval::Yearly => now + Duration::days(365),
    };

    if let Err(e) = billing::upsert_subscription(
        &pool,
        user_id,
        Some(workspace_id),
        tier,
        interval,
        SubscriptionStatus::Created,
        Some(&sub_id),
        Some(&plan.id),
        None,
        now,
        period_end,
    )
    .await
    {
        return error_response(500, format!("Failed to record subscription order: {e}"));
    }

    to_json(
        200,
        &CreateSubscriptionResponse {
            subscription_id: sub_id,
            gateway_mode,
            razorpay_key_id: rzp_key.unwrap_or_default(),
            razorpay_order_id,
            merchant_upi_id: merchant_upi,
            merchant_name: Some(merchant_name),
            upi_uri,
            plan_tier: tier.as_str().to_string(),
            plan_name: tier.display_name().to_string(),
            billing_interval: interval.as_str().to_string(),
            subtotal_paisa,
            estimated_gst_paisa: gst_paisa,
            estimated_total_paisa: total_paisa,
            currency: "INR".to_string(),
            customer_name: req.customer_name.unwrap_or_else(|| "SpectraLabs Trader".to_string()),
            customer_email: req.customer_email.unwrap_or_else(|| "trader@spectralabs.io".to_string()),
            customer_phone: req.customer_phone.unwrap_or_else(|| "+919876543210".to_string()),
        },
    )
}

/// POST /api/v1/billing/subscription/cancel
pub(crate) async fn cancel_subscription(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to cancel subscription.");
    };

    let result = sqlx::query(
        r"
        UPDATE subscriptions
        SET cancel_at_period_end = true, updated_at = now()
        WHERE user_id = $1 AND status = 'active'
        ",
    )
    .bind(user_id)
    .execute(&pool)
    .await;

    match result {
        Ok(r) if r.rows_affected() > 0 => to_json(
            200,
            &json!({
                "status": "success",
                "message": "Subscription set to cancel at end of current billing period. Full access remains active until then."
            }),
        ),
        Ok(_) => error_response(404, "No active subscription found to cancel."),
        Err(e) => error_response(500, format!("Failed to cancel subscription: {e}")),
    }
}

/// POST /api/v1/billing/subscription/verify
pub(crate) async fn verify_subscription(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let (pool, workspace_id) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to verify subscription.");
    };

    let Ok(bytes) = body else {
        return error_response(400, "Could not read the request body.");
    };
    let req: VerifySubscriptionRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid verification request: {e}")),
    };

    let sub = match sqlx::query_as::<_, Subscription>(
        r"
        SELECT * FROM subscriptions
        WHERE razorpay_subscription_id = $1 AND user_id = $2
        ",
    )
    .bind(&req.subscription_id)
    .bind(user_id)
    .fetch_optional(&pool)
    .await
    {
        Ok(Some(s)) => s,
        Ok(None) => return error_response(404, "Subscription order not found."),
        Err(e) => return error_response(500, format!("Database query failed: {e}")),
    };

    let tier = PlanTier::parse(&sub.plan_tier).unwrap_or(PlanTier::Plus);
    let interval = BillingInterval::parse(&sub.billing_interval).unwrap_or(BillingInterval::Monthly);

    let plans = billing::get_plans_catalog();
    let plan = plans.iter().find(|p| p.tier == tier).cloned().unwrap();
    let subtotal_paisa = match interval {
        BillingInterval::Monthly => plan.monthly_price_paisa,
        BillingInterval::Yearly => plan.yearly_price_paisa,
    };

    let profile = billing::get_gst_profile(&pool, user_id).await.ok().flatten();
    let customer_gstin = profile.as_ref().and_then(|p| p.gstin.clone());
    let (customer_name, customer_state, customer_state_code) = match profile.as_ref() {
        Some(p) => (p.business_name.clone(), p.state.clone(), p.state_code.clone()),
        None => ("SpectraLabs Trader".to_string(), "Maharashtra".to_string(), "27".to_string()),
    };

    let (_cgst, _sgst, _igst, total_paisa) = billing::calculate_gst(subtotal_paisa, &customer_state_code);

    // Strictly verify real payment proof (Razorpay HMAC signature OR Direct UPI 12-digit UTR)
    let rzp_secret = std::env::var("RAZORPAY_KEY_SECRET").ok().filter(|s| !s.trim().is_empty());
    let merchant_upi = std::env::var("MERCHANT_UPI_ID")
        .or_else(|_| std::env::var("SPECTRA_UPI_ID"))
        .ok()
        .filter(|s| !s.trim().is_empty());

    let mut is_upi_manual = false;
    let payment_id = if let Some(secret) = rzp_secret.as_ref() {
        let Some(order_id) = req.razorpay_order_id.as_deref().filter(|s| !s.trim().is_empty()) else {
            return error_response(400, "Missing razorpay_order_id for payment verification.");
        };
        let Some(pay_id) = req.razorpay_payment_id.as_deref().filter(|s| !s.trim().is_empty()) else {
            return error_response(400, "Missing razorpay_payment_id for payment verification.");
        };
        let Some(sig) = req.razorpay_signature.as_deref().filter(|s| !s.trim().is_empty()) else {
            return error_response(400, "Missing razorpay_signature for payment verification.");
        };
        match sub.razorpay_subscription_id.as_deref() {
            Some(expected_order) if expected_order == order_id => {}
            _ => return error_response(400, "razorpay_order_id does not match this subscription order."),
        }
        let payload = format!("{order_id}|{pay_id}");
        let expected_sig =
            spectra_core::sha256::to_hex(&crate::auth::hmac_sha256(secret.as_bytes(), payload.as_bytes()));
        if !crate::auth::constant_time_eq(
            expected_sig.to_ascii_lowercase().as_bytes(),
            sig.trim().to_ascii_lowercase().as_bytes(),
        ) {
            return error_response(400, "Invalid Razorpay payment signature. Payment not verified.");
        }
        let replayed: Option<(i64,)> =
            sqlx::query_as("SELECT 1 FROM invoices WHERE razorpay_payment_id = $1 LIMIT 1")
                .bind(pay_id)
                .fetch_optional(&pool)
                .await
                .unwrap_or(None);
        if replayed.is_some() {
            return error_response(409, "This payment_id has already been redeemed.");
        }
        pay_id.to_string()
    } else if merchant_upi.is_some() {
        let Some(utr) = req.utr_number.as_deref().map(str::trim).filter(|s| s.len() >= 12) else {
            return error_response(
                400,
                "Please enter a valid 12-digit UPI Transaction Reference (UTR) after scanning and paying.",
            );
        };
        if !utr.chars().all(|c| c.is_ascii_alphanumeric()) {
            return error_response(400, "UTR must contain only alphanumeric characters.");
        }
        is_upi_manual = true;
        format!("UPI_UTR_{utr}")
    } else {
        return error_response(
            503,
            "Payment gateway is not configured (set RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET, or MERCHANT_UPI_ID in environment).",
        );
    };

    if is_upi_manual {
        let already_used: Option<(i64,)> =
            sqlx::query_as("SELECT 1 FROM invoices WHERE razorpay_payment_id = $1 LIMIT 1")
                .bind(&payment_id)
                .fetch_optional(&pool)
                .await
                .unwrap_or(None);
        if already_used.is_some() {
            return error_response(409, "This UPI UTR has already been submitted.");
        }
        let _ = sqlx::query(
            r"
            UPDATE subscriptions
            SET status = 'pending_manual_review', updated_at = now()
            WHERE id = $1
            ",
        )
        .bind(sub.id)
        .execute(&pool)
        .await;
        return to_json(
            202,
            &json!({
                "status": "pending_manual_review",
                "subscription_id": req.subscription_id,
                "plan_tier": tier.as_str(),
                "plan_name": tier.display_name(),
                "billing_interval": interval.as_str(),
                "payment_id": payment_id,
                "total_paisa": total_paisa,
                "message": "UPI UTR received and queued for manual verification.",
            }),
        );
    }

    let now = Utc::now();

    // Generate statutory tax invoice
    let invoice = match billing::create_invoice(
        &pool,
        user_id,
        Some(workspace_id),
        Some(sub.id),
        tier,
        interval,
        subtotal_paisa,
        &customer_name,
        customer_gstin.as_deref(),
        &customer_state,
        &customer_state_code,
        Some(&payment_id),
        req.razorpay_signature.as_deref(),
        now,
    )
    .await
    {
        Ok(inv) => inv,
        Err(e) => return error_response(500, format!("Failed to generate invoice: {e}")),
    };

    // Activate subscription
    let now = Utc::now();
    let period_end = match interval {
        BillingInterval::Monthly => now + Duration::days(30),
        BillingInterval::Yearly => now + Duration::days(365),
    };

    let _ = sqlx::query(
        r"
        UPDATE subscriptions
        SET status = 'active', current_period_start = $1, current_period_end = $2, updated_at = now()
        WHERE id = $3
        ",
    )
    .bind(now)
    .bind(period_end)
    .bind(sub.id)
    .execute(&pool)
    .await;

    to_json(
        200,
        &json!({
            "status": "active",
            "subscription_id": req.subscription_id,
            "plan_tier": tier.as_str(),
            "plan_name": tier.display_name(),
            "billing_interval": interval.as_str(),
            "invoice_id": invoice.id,
            "invoice_number": invoice.invoice_number,
            "payment_id": payment_id,
            "total_paisa": total_paisa,
        }),
    )
}

/// GET /api/v1/billing/profile
pub(crate) async fn get_billing_profile(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(_) if st.db.is_none() => return to_json(200, &json!(null)),
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to view billing profile.");
    };

    match billing::get_gst_profile(&pool, user_id).await {
        Ok(Some(p)) => to_json(200, &p),
        Ok(None) => to_json(200, &json!(null)),
        Err(e) => error_response(500, format!("Failed to fetch GST profile: {e}")),
    }
}

/// POST /api/v1/billing/profile
pub(crate) async fn update_billing_profile(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to update billing profile.");
    };

    let Ok(bytes) = body else {
        return error_response(400, "Could not read the request body.");
    };
    let req: UpdateBillingProfileRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid billing profile request: {e}")),
    };

    let state_code = if let Some(ref gstin) = req.gstin {
        match billing::validate_gstin(gstin) {
            Ok(code) => code,
            Err(e) => return error_response(400, format!("Invalid GSTIN: {e}")),
        }
    } else if let Some(code) = req.state_code {
        if code.len() != 2 || !code.chars().all(|c| c.is_ascii_digit()) {
            return error_response(400, "State code must be a 2-digit number (e.g. '27' for Maharashtra)");
        }
        code
    } else {
        "27".to_string() // fallback
    };

    let profile = match billing::upsert_gst_profile(
        &pool,
        user_id,
        &req.business_name,
        req.gstin.as_deref(),
        req.pan.as_deref(),
        &req.billing_address,
        &req.city,
        &req.state,
        &state_code,
        &req.pincode,
    )
    .await
    {
        Ok(p) => p,
        Err(e) => return error_response(500, format!("Failed to save billing profile: {e}")),
    };

    to_json(200, &profile)
}

/// GET /api/v1/billing/invoices
pub(crate) async fn list_invoices(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Query(q): Query<InvoicesQuery>,
) -> Response {
    let limit = q.limit.unwrap_or(20);
    let offset = q.offset.unwrap_or(0);

    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(_) if st.db.is_none() => {
            return to_json(
                200,
                &json!({
                    "invoices": [],
                    "limit": limit,
                    "offset": offset,
                }),
            );
        }
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to list invoices.");
    };

    let limit = q.limit.unwrap_or(20);
    let offset = q.offset.unwrap_or(0);

    match billing::list_invoices(&pool, user_id, limit, offset).await {
        Ok(invoices) => to_json(
            200,
            &json!({
                "invoices": invoices,
                "limit": limit,
                "offset": offset,
            }),
        ),
        Err(e) => error_response(500, format!("Failed to list invoices: {e}")),
    }
}

/// GET /api/v1/billing/invoices/{id}
pub(crate) async fn get_invoice(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Path(invoice_id): Path<Uuid>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to view invoice.");
    };

    match billing::get_invoice_by_id(&pool, invoice_id, user_id).await {
        Ok(Some(inv)) => to_json(200, &inv),
        Ok(None) => error_response(404, "Invoice not found."),
        Err(e) => error_response(500, format!("Failed to retrieve invoice: {e}")),
    }
}

/// POST /api/v1/billing/webhook/razorpay
///
/// Public webhook receiver that verifies `X-Razorpay-Signature` with HMAC-SHA256
/// and processes subscription lifecycle events.
pub(crate) async fn handle_razorpay_webhook(
    State(st): State<AppState>,
    headers: HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let Ok(bytes) = body else {
        return error_response(400, "Could not read webhook body.");
    };

    let Some(pool) = st.db.clone() else {
        return error_response(503, "Database unavailable.");
    };

    // Verify webhook signature (fail closed if secret is unset or too short)
    let webhook_secret = match std::env::var("RAZORPAY_WEBHOOK_SECRET") {
        Ok(s) if s.trim().len() >= 32 => s,
        _ => return error_response(503, "Razorpay webhook secret is not configured."),
    };
    let sig_header = headers.get("x-razorpay-signature").and_then(|v| v.to_str().ok()).unwrap_or_default();

    let computed = spectra_core::sha256::to_hex(&crate::auth::hmac_sha256(webhook_secret.as_bytes(), &bytes));
    if !crate::auth::constant_time_eq(
        computed.to_ascii_lowercase().as_bytes(),
        sig_header.trim().to_ascii_lowercase().as_bytes(),
    ) {
        // Log rejection
        return error_response(401, "Invalid Razorpay webhook signature.");
    }

    let payload: RazorpayWebhookPayload = match serde_json::from_slice(&bytes) {
        Ok(p) => p,
        Err(e) => return error_response(400, format!("Invalid webhook JSON: {e}")),
    };

    let now = Utc::now();
    match payload.event.as_str() {
        "subscription.authenticated" | "subscription.activated" => {
            if let Some(sub_id) = payload.payload["subscription"]["entity"]["id"].as_str() {
                if let Err(e) = sqlx::query(
                    r"
                    UPDATE subscriptions
                    SET status = 'active', updated_at = now()
                    WHERE razorpay_subscription_id = $1
                    ",
                )
                .bind(sub_id)
                .execute(&pool)
                .await
                {
                    tracing::error!(error = %e, sub_id, "webhook failed to activate subscription");
                    return error_response(500, "Failed to update subscription status.");
                }
            }
        }
        "subscription.charged" | "payment.captured" => {
            let sub_id = payload.payload["subscription"]["entity"]["id"].as_str();
            let payment_id = payload.payload["payment"]["entity"]["id"].as_str();

            if let Some(sub_id) = sub_id {
                if let Ok(Some(sub)) = sqlx::query_as::<_, Subscription>(
                    "SELECT * FROM subscriptions WHERE razorpay_subscription_id = $1",
                )
                .bind(sub_id)
                .fetch_optional(&pool)
                .await
                {
                    let tier = PlanTier::parse(&sub.plan_tier).unwrap_or(PlanTier::Pro);
                    let interval =
                        BillingInterval::parse(&sub.billing_interval).unwrap_or(BillingInterval::Monthly);
                    let plans = billing::get_plans_catalog();
                    let Some(plan) = plans.iter().find(|p| p.tier == tier).cloned() else {
                        return error_response(500, "Unknown plan tier in subscription record.");
                    };
                    let subtotal = match interval {
                        BillingInterval::Monthly => plan.monthly_price_paisa,
                        BillingInterval::Yearly => plan.yearly_price_paisa,
                    };

                    let (cust_name, cust_state, cust_code, cust_gstin) =
                        match billing::get_gst_profile(&pool, sub.user_id).await {
                            Ok(Some(p)) => (p.business_name, p.state, p.state_code, p.gstin),
                            _ => (
                                "SpectraLabs User".to_string(),
                                "Maharashtra".to_string(),
                                "27".to_string(),
                                None,
                            ),
                        };

                    if let Err(e) = billing::create_invoice(
                        &pool,
                        sub.user_id,
                        sub.workspace_id,
                        Some(sub.id),
                        tier,
                        interval,
                        subtotal,
                        &cust_name,
                        cust_gstin.as_deref(),
                        &cust_state,
                        &cust_code,
                        payment_id,
                        Some(sig_header),
                        now,
                    )
                    .await
                    {
                        tracing::error!(error = %e, sub_id, "webhook failed to create invoice");
                        return error_response(500, "Failed to record billing invoice.");
                    }
                }
            }
        }
        "subscription.cancelled" => {
            if let Some(sub_id) = payload.payload["subscription"]["entity"]["id"].as_str() {
                if let Err(e) = sqlx::query(
                    r"
                    UPDATE subscriptions
                    SET status = 'canceled', cancel_at_period_end = true, updated_at = now()
                    WHERE razorpay_subscription_id = $1
                    ",
                )
                .bind(sub_id)
                .execute(&pool)
                .await
                {
                    tracing::error!(error = %e, sub_id, "webhook failed to cancel subscription");
                    return error_response(500, "Failed to cancel subscription.");
                }
            }
        }
        _ => {}
    }

    to_json(200, &json!({ "status": "received", "event": payload.event }))
}

/// POST /api/v1/billing/subscription/trial
/// Activates a one-time 7-day free trial of Plus or Pro (default Pro) without requiring payment.
pub(crate) async fn start_free_trial(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let (pool, workspace_id) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to start a free trial.");
    };

    let req: StartFreeTrialRequest = body
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or(StartFreeTrialRequest { plan_tier: None });

    let tier = match req.plan_tier.as_deref().unwrap_or("pro") {
        "plus" => PlanTier::Plus,
        "pro" => PlanTier::Pro,
        _ => return error_response(400, "Free trial is available for 'plus' or 'pro' plans."),
    };

    match billing::has_used_free_trial(&pool, user_id).await {
        Ok(true) => {
            return error_response(400, "Your one-time 7-day free trial has already been used.");
        }
        Ok(false) => {}
        Err(e) => return error_response(500, format!("Failed to check trial eligibility: {e}")),
    }

    let sub = match billing::start_free_trial(&pool, user_id, Some(workspace_id), tier, 7).await {
        Ok(s) => s,
        Err(e) => return error_response(500, format!("Failed to activate free trial: {e}")),
    };

    let plans = billing::get_plans_catalog();
    let features = plans.iter().find(|p| p.tier == tier).map(|p| p.features.clone()).unwrap_or_default();

    to_json(
        200,
        &SubscriptionSummaryResponse {
            id: sub.id.to_string(),
            plan_tier: tier.as_str().to_string(),
            plan_name: format!("{} (7-Day Trial)", tier.display_name()),
            billing_interval: sub.billing_interval,
            status: sub.status,
            current_period_start: sub.current_period_start.to_rfc3339(),
            current_period_end: sub.current_period_end.to_rfc3339(),
            cancel_at_period_end: false,
            features,
            is_trial: true,
            trial_eligible: false,
        },
    )
}

#[allow(dead_code)]
fn tier_weight(tier: PlanTier) -> u8 {
    match tier {
        PlanTier::Free => 0,
        PlanTier::Plus => 1,
        PlanTier::Pro => 2,
        PlanTier::Institutional => 3,
    }
}

async fn is_platform_admin(pool: &sqlx::PgPool, user_id: Uuid) -> bool {
    sqlx::query_scalar::<_, String>("SELECT role FROM users WHERE id = $1")
        .bind(user_id)
        .fetch_optional(pool)
        .await
        .ok()
        .flatten()
        .is_some_and(|r| r == "admin")
}

/// Resolves the caller's active subscription tier from PostgreSQL and rejects with
/// 403 Forbidden if below `required`. Platform admins (`users.role = 'admin'`)
/// automatically receive `PlanTier::Institutional`. When running without DB or with
/// non-UUID test identities, skips enforcement so stateless unit tests remain unaffected.
/// Resolve the entitled plan tier from a subscription's tier, status and period end.
///
/// Entitlement requires a *paid/active* subscription within its paid period. A `created`
/// (unpaid checkout), `past_due`, `paused` or `canceled` subscription, or one whose
/// current period has ended, confers no entitlement (D-004, D-017). Trials are created
/// with status `authenticated` and a future period end, so they remain covered until they
/// expire.
fn resolve_entitled_tier(
    plan_tier_str: &str,
    status_str: &str,
    period_end: chrono::DateTime<Utc>,
) -> PlanTier {
    if period_end < Utc::now() {
        return PlanTier::Free;
    }
    match status_str {
        "active" | "authenticated" => PlanTier::parse(plan_tier_str).unwrap_or(PlanTier::Free),
        _ => PlanTier::Free,
    }
}

#[allow(clippy::result_large_err)]
pub(crate) async fn require_plan_tier(
    st: &AppState,
    id: &Identity,
    required: PlanTier,
) -> Result<PlanTier, Response> {
    let Some(pool) = st.db.as_ref() else {
        return Ok(required);
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return Ok(required);
    };
    if is_platform_admin(pool, user_id).await {
        return Ok(PlanTier::Institutional);
    }
    let row: Option<(String, String, chrono::DateTime<Utc>)> = sqlx::query_as(
        r"
        SELECT plan_tier, status, current_period_end
        FROM subscriptions
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 1
        ",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await
    .ok()
    .flatten();

    let current = match row {
        Some((plan_tier_str, status_str, period_end)) => {
            resolve_entitled_tier(&plan_tier_str, &status_str, period_end)
        }
        None => PlanTier::Free,
    };
    if tier_weight(current) < tier_weight(required) {
        return Err(to_json(
            403,
            &json!({
                "error": "plan_upgrade_required",
                "code": "PLAN_UPGRADE_REQUIRED",
                "message": format!(
                    "This feature requires the {} plan or higher. Your current plan is {}.",
                    required.display_name(),
                    current.display_name()
                ),
                "current_tier": current.as_str(),
                "required_tier": required.as_str(),
            }),
        ));
    }
    Ok(current)
}

/// Enforces the daily backtest simulation quota for the caller's subscription tier:
/// Free = 5/day, Plus = 50/day, Pro / Institutional = unlimited.
#[allow(clippy::result_large_err)]
pub(crate) async fn enforce_daily_backtest_quota(st: &AppState, id: &Identity) -> Result<(), Response> {
    let Some(pool) = st.db.as_ref() else {
        return Ok(());
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return Ok(());
    };
    if is_platform_admin(pool, user_id).await {
        return Ok(());
    }
    let row: Option<(String, String, chrono::DateTime<Utc>)> = sqlx::query_as(
        r"
        SELECT plan_tier, status, current_period_end
        FROM subscriptions
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 1
        ",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await
    .ok()
    .flatten();

    let current = match row {
        Some((plan_tier_str, status_str, period_end)) => {
            resolve_entitled_tier(&plan_tier_str, &status_str, period_end)
        }
        None => PlanTier::Free,
    };
    let daily_limit: i64 = match current {
        PlanTier::Free => 5,
        PlanTier::Plus => 50,
        PlanTier::Pro | PlanTier::Institutional => return Ok(()),
    };
    let Some(ws) = id.workspace else {
        return Ok(());
    };
    // D-017: count backtests actually queued today from the job queue (written
    // synchronously at submit time). The previous query read a non-existent
    // `backtest_runs` table and `.unwrap_or(0)` swallowed the error, so the limit never
    // fired. `jobs` is the source of truth and covers every submit path.
    let count: i64 = sqlx::query_scalar(
        r"
        SELECT COUNT(*)
        FROM jobs
        WHERE workspace_id = $1
          AND kind = 'backtest'
          AND run_after >= date_trunc('day', now() AT TIME ZONE 'UTC')
        ",
    )
    .bind(ws)
    .fetch_one(pool)
    .await
    .unwrap_or(0);

    if count >= daily_limit {
        return Err(to_json(
            403,
            &json!({
                "error": "daily_quota_exceeded",
                "code": "DAILY_QUOTA_EXCEEDED",
                "message": format!(
                    "Daily simulation limit reached ({daily_limit}/day on {}). Upgrade your plan for higher daily capacity.",
                    current.display_name()
                ),
                "current_tier": current.as_str(),
                "daily_limit": daily_limit,
                "used_today": count,
            }),
        ));
    }
    Ok(())
}
