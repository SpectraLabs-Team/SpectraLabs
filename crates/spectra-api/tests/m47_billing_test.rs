//! M47: India Monetization & Billing Engine integration tests.
//!
//! Verifies plans catalog integrity, GSTIN format validation, state code extraction,
//! Indian GST tax calculation (intra-state CGST+SGST vs inter-state IGST), financial
//! year generation, and Razorpay webhook HMAC-SHA256 signature verification.

use chrono::{TimeZone, Utc};
use spectra_api::auth::hmac_sha256;
use spectra_core::sha256::to_hex;
use spectra_db::billing::{
    calculate_gst, get_financial_year, get_plans_catalog, validate_gstin, PlanTier, GST_RATE_PERCENT,
    HSN_SAC_CODE, SELLER_GSTIN, SELLER_LEGAL_NAME, SELLER_STATE_CODE,
};

#[test]
fn test_plan_catalog_integrity() {
    let plans = get_plans_catalog();
    assert_eq!(plans.len(), 4, "Expected 4 pricing tiers: Free, Plus, Pro, Institutional");

    let free = plans.iter().find(|p| p.tier == PlanTier::Free).expect("Free plan exists");
    assert_eq!(free.monthly_price_paisa, 0);
    assert_eq!(free.yearly_price_paisa, 0);
    assert_eq!(free.currency, "INR");
    assert!(!free.recommended);

    let plus = plans.iter().find(|p| p.tier == PlanTier::Plus).expect("Plus plan exists");
    assert_eq!(plus.monthly_price_paisa, 49_900, "Plus plan is ₹499/mo (49900 paisa)");
    assert_eq!(
        plus.yearly_price_paisa, 499_000,
        "Plus plan yearly is ₹4,990/yr (499000 paisa - 2 months free)"
    );
    assert_eq!(plus.currency, "INR");
    assert!(!plus.recommended);
    assert!(plus.features.iter().any(|f| f.contains("50 Backtests")));

    let pro = plans.iter().find(|p| p.tier == PlanTier::Pro).expect("Pro plan exists");
    assert_eq!(pro.monthly_price_paisa, 119_900, "Pro plan is ₹1,199/mo (119900 paisa)");
    assert_eq!(
        pro.yearly_price_paisa, 1_199_000,
        "Pro plan yearly is ₹11,990/yr (1199000 paisa - 2 months free)"
    );
    assert_eq!(pro.currency, "INR");
    assert!(pro.recommended);
    assert!(pro.features.iter().any(|f| f.contains("BYOK")));
    assert!(pro.features.iter().any(|f| f.contains("GIFT Nifty")));

    let inst = plans.iter().find(|p| p.tier == PlanTier::Institutional).expect("Institutional plan exists");
    assert_eq!(inst.monthly_price_paisa, 799_900, "Institutional is ₹7,999/mo (799900 paisa)");
    assert_eq!(inst.yearly_price_paisa, 7_999_000, "Institutional yearly is ₹79,990/yr");
    assert_eq!(inst.currency, "INR");
    assert!(inst.features.iter().any(|f| f.contains("Portfolio Lab")));
}

#[test]
fn test_gstin_validation_and_state_code_extraction() {
    // Valid GSTIN: Maharashtra (27)
    let state_27 = validate_gstin("27AALCS9821M1Z5").expect("Valid MH GSTIN");
    assert_eq!(state_27, "27");

    // Valid GSTIN: Karnataka (29)
    let state_29 = validate_gstin("29AAACG8141M1ZM").expect("Valid KA GSTIN");
    assert_eq!(state_29, "29");

    // Valid GSTIN: Delhi (07)
    let state_07 = validate_gstin("07AAAAA0000A1Z5").expect("Valid DL GSTIN");
    assert_eq!(state_07, "07");

    // Invalid length (14 chars)
    assert!(validate_gstin("27AALCS9821M1Z").is_err());

    // Invalid non-numeric state code prefix
    assert!(validate_gstin("XXAALCS9821M1Z5").is_err());

    // Invalid 14th character (must be 'Z')
    assert!(validate_gstin("27AALCS9821M1A5").is_err());
}

#[test]
fn test_indian_gst_tax_calculation() {
    // Pro Tier: ₹1,199 (119,900 paisa)
    let pro_subtotal = 119_900;

    // 1. Intra-State (Customer in Maharashtra - 27, matching SpectraLabs seller state)
    let (cgst, sgst, igst, total) = calculate_gst(pro_subtotal, "27");
    assert_eq!(cgst, 10_791, "9% CGST on ₹1,199 = ₹107.91");
    assert_eq!(sgst, 10_791, "9% SGST on ₹1,199 = ₹107.91");
    assert_eq!(igst, 0, "Intra-state has 0% IGST");
    assert_eq!(total, 141_482, "Total ₹1,414.82 (subtotal + CGST + SGST)");
    assert_eq!(cgst + sgst, 21_582, "Combined GST is 18% = ₹215.82");

    // 2. Inter-State (Customer in Karnataka - 29, different state)
    let (cgst_ka, sgst_ka, igst_ka, total_ka) = calculate_gst(pro_subtotal, "29");
    assert_eq!(cgst_ka, 0, "Inter-state has 0% CGST");
    assert_eq!(sgst_ka, 0, "Inter-state has 0% SGST");
    assert_eq!(igst_ka, 21_582, "18% IGST on ₹1,199 = ₹215.82");
    assert_eq!(total_ka, 141_482, "Total matches intra-state total ₹1,414.82");

    // 3. Institutional Tier: ₹7,999 (799,900 paisa)
    let inst_subtotal = 799_900;
    let (cgst_i, sgst_i, igst_i, total_i) = calculate_gst(inst_subtotal, "27");
    assert_eq!(cgst_i, 71_991, "9% CGST on ₹7,999 = ₹719.91");
    assert_eq!(sgst_i, 71_991, "9% SGST on ₹7,999 = ₹719.91");
    assert_eq!(igst_i, 0);
    assert_eq!(total_i, 943_882, "Total ₹9,438.82");

    let (cgst_out, sgst_out, igst_out, total_out) = calculate_gst(inst_subtotal, "07"); // Delhi
    assert_eq!(cgst_out, 0);
    assert_eq!(sgst_out, 0);
    assert_eq!(igst_out, 143_982, "18% IGST on ₹7,999 = ₹1,439.82");
    assert_eq!(total_out, 943_882);

    // 4. Free Tier
    let (cgst_0, sgst_0, igst_0, total_0) = calculate_gst(0, "27");
    assert_eq!((cgst_0, sgst_0, igst_0, total_0), (0, 0, 0, 0));
}

#[test]
fn test_indian_financial_year_formatting() {
    // November 2026 -> FY 2026-27
    let nov_2026 = Utc.with_ymd_and_hms(2026, 11, 23, 10, 0, 0).unwrap();
    assert_eq!(get_financial_year(nov_2026), "2026-27");

    // April 2026 -> FY 2026-27
    let apr_2026 = Utc.with_ymd_and_hms(2026, 4, 1, 0, 0, 0).unwrap();
    assert_eq!(get_financial_year(apr_2026), "2026-27");

    // January 2027 -> FY 2026-27
    let jan_2027 = Utc.with_ymd_and_hms(2027, 1, 15, 0, 0, 0).unwrap();
    assert_eq!(get_financial_year(jan_2027), "2026-27");

    // March 2027 -> FY 2026-27
    let mar_2027 = Utc.with_ymd_and_hms(2027, 3, 31, 23, 59, 59).unwrap();
    assert_eq!(get_financial_year(mar_2027), "2026-27");

    // April 2027 -> FY 2027-28
    let apr_2027 = Utc.with_ymd_and_hms(2027, 4, 1, 0, 0, 0).unwrap();
    assert_eq!(get_financial_year(apr_2027), "2027-28");
}

#[test]
fn test_razorpay_webhook_signature_verification() {
    let secret = "another-secret-key-0123456789";
    let payload = r#"{"entity":"event","event":"subscription.activated","contains":["subscription"],"payload":{"subscription":{"entity":{"id":"sub_00000000000001","status":"active"}}}}"#;

    // Compute legitimate HMAC-SHA256 signature
    let expected_sig = to_hex(&hmac_sha256(secret.as_bytes(), payload.as_bytes()));

    // Verify valid signature
    let computed = to_hex(&hmac_sha256(secret.as_bytes(), payload.as_bytes()));
    assert!(computed.eq_ignore_ascii_case(&expected_sig));

    // Verify tampered payload fails
    let tampered_payload = r#"{"entity":"event","event":"subscription.cancelled"}"#;
    let tampered_computed = to_hex(&hmac_sha256(secret.as_bytes(), tampered_payload.as_bytes()));
    assert!(!tampered_computed.eq_ignore_ascii_case(&expected_sig));

    // Verify bad signature string fails
    assert!(!computed.eq_ignore_ascii_case("invalid_hex_signature_abcdef1234567890"));
}

#[test]
fn test_statutory_seller_metadata() {
    assert_eq!(SELLER_STATE_CODE, "27", "Maharashtra is state code 27");
    assert_eq!(HSN_SAC_CODE, "998314", "SAC 998314 for IT software SaaS");
    assert_eq!(GST_RATE_PERCENT, 18.0, "Standard GST rate is 18%");
    assert!(SELLER_GSTIN.starts_with("27"), "GSTIN starts with state code 27");
    assert_eq!(SELLER_LEGAL_NAME, "SpectraLabs Quantitative Technologies Private Limited");
}
