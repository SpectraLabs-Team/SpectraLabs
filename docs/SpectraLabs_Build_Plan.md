# SpectraLabs — Engineering Build Plan & Implementation Guide
## Step-by-Step Technical Execution Blueprint for India-First Quantitative Architecture

**Document Version:** 1.1 (Actionable Engineering Blueprint — Recalculated)  
**Target Market:** India (NSE / BSE Equities & Derivatives) with Global Macro Sensitivity  
**Repository:** `SpectraLabs-Team/SpectraLabs` | **Base Commit:** `8c16619`  
**Current Score:** 4,090 / 5,000 Points (**81.8% Complete**) | **Pre-Launch Focus:** 8 Target Modules  

---

# Table of Contents
1. [Engineering Architecture & Crate Map](#1-engineering-architecture--crate-map)
2. [Sprint Schedule & Phase Governance](#2-sprint-schedule--phase-governance)
3. [Sprint 1: Indian Broker Routing, F&O Slippage Engine & Strategy Templates (M46 & M48)](#3-sprint-1-indian-broker-routing-fo-slippage-engine--strategy-templates-m46--m48)
   - Task 1.1: DhanHQ Free Broker API Client & WebSocket Adapter (M46)
   - Task 1.2: Indian F&O Options Slippage, STT (0.1%) & Turnover Cost Engine (M46)
   - Task 1.3: 1-Click SEBI Non-Advisory Execution Confirmation Modal (M46)
   - Task 1.4: 5 Pre-Built Indian Strategy Templates & 1-Click Cloner (M48)
4. [Sprint 2: Viral Overfitting Scorecard & Pre-Market Briefing (M50 & M18)](#4-sprint-2-viral-overfitting-scorecard--pre-market-briefing-m50--m18)
   - Task 2.1: Public `/scorecard` Drag-and-Drop Web Application (M50)
   - Task 2.2: DSR, PBO & MinTRL Audit Badge Social Generator (M50)
   - Task 2.3: Pinned 9:00 AM Pre-Market Intelligence Card (M18 & M43)
5. [Sprint 3: Real-Time Alerts & Nightly EOD Scanner Daemon (M27 & M41)](#5-sprint-3-real-time-alerts--nightly-eod-scanner-daemon-m27--m41)
   - Task 3.1: Telegram Bot Dispatch Engine (M27)
   - Task 3.2: Nightly EOD Formula Scanner Daemon (M41)
   - Task 3.3: In-App Notification Center Drawer & Toasts (M18 & M27)
6. [Phase 1: CDBE Grant Deployment & Commercial Foundations (M47, M49, M33)](#6-phase-1-cdbe-grant-deployment--commercial-foundations-m47-m49-m33)
   - Task 4.1: Razorpay UPI Autopay & GST Invoicing Engine (M47)
   - Task 4.2: 10-Year Indian 1-Min Parquet Data Lake Migration (M49)
   - Task 4.3: Legal Counsel Non-Advisory Safe Harbor Sign-Off (M33)
7. [Automated Verification, Testing & CI/CD Guardrails](#7-automated-verification-testing--cicd-guardrails)

---

# 1. Engineering Architecture & Crate Map

SpectraLabs is engineered as a high-performance polyglot monorepo:

```
SpectraLabs/
├── crates/
│   ├── spectra-core/        # Fixed-point math, base time series, and currency primitives
│   ├── spectra-engine/      # Vectorized strategy evaluation, WASM runtime, options & cost models
│   ├── spectra-backtest/    # Multi-asset bar-by-bar simulator, portfolio simulator & MPT
│   ├── spectra-parquet/     # High-throughput columnar Arrow/Parquet reader & writer
│   ├── spectra-risk/        # Regime-aware jump models (M7), VaR/CVaR, and survival engine
│   ├── spectra-research/    # Statistical validation kernel: DSR, PBO, MinTRL (M4, M26)
│   ├── spectra-data/        # Data ingestion, FRED macro connector, corporate filings
│   ├── spectra-db/          # PostgreSQL 16 schema, tenant isolation, and migrations
│   ├── spectra-registry/    # SHA-256 reproducible experiment lineage & audit trails
│   ├── spectra-api/         # Async REST gateway, WebSocket server & broker adapters
│   └── spectra-cli/         # Developer CLI for local backtesting & benchmarking
├── web/
│   └── frontend/            # Next.js 14 App Router, TypeScript, TailwindCSS, Monaco Editor
└── scripts/                 # Automated CI/CD, database backups, and local verification
```

---

# 2. Sprint Schedule & Phase Governance

```mermaid
gantt
    title SpectraLabs Sprint Build Schedule
    dateFormat  YYYY-MM-DD
    section Phase 0: Free Local Sprints (Rs. 0 Burn)
    Sprint 1 (M46 & M48): Broker Adapter, Slippage & Templates :2026-11-20, 14d
    Sprint 2 (M50 & M18): Overfitting Scorecard & 9 AM Card     :2026-12-04, 14d
    Sprint 3 (M27 & M41): Telegram Alerts & Nightly Scanner     :2026-12-18, 14d
    section Phase 1: Commercial Foundations (Post-Grant)
    Grant Disbursement & Hetzner Bare-Metal VPS Deployment      :2027-01-01, 10d
    M49: Ingest 10-Year Parquet Lake (10M bars/sec)             :2027-01-10, 10d
    M47: Razorpay UPI Autopay & GST Invoicing Engine            :2027-01-20, 10d
    M33: Legal Safe Harbor Sign-Off & MVP Public Beta           :2027-02-01, 14d
```

- **Phase 0 Rule:** Strictly ₹0.00 cash expenditure. All engineering performed on local workstations using the free DhanHQ developer API, Dockerized PostgreSQL, and local Parquet cache.
- **Phase 1 Rule:** Triggered immediately when the ₹1,00,000 CDBE grant is disbursed into the company bank account. Exactly ₹38,000 committed; ₹62,000 permanently locked in bank reserve.

---

# 3. Sprint 1: Indian Broker Routing, F&O Slippage Engine & Strategy Templates (M46 & M48)

**Sprint Duration:** 14 Days  
**Objective:** Complete Indian derivatives execution readiness, realistic post-2024 SEBI cost modeling, and eliminate the blank-editor bounce.

---

### Task 1.1: DhanHQ Free Broker API Client & WebSocket Adapter (M46)
- **Target Files:**
  - `crates/spectra-api/src/broker/dhan.rs`
  - `crates/spectra-api/src/broker/mod.rs`
  - `web/frontend/lib/broker/dhan.ts`
- **Goal:** Implement the async client for Dhan's free developer API, enabling quote streaming and order dispatch under Bring-Your-Own-Key (BYOK).

#### Implementation Details:
1. **Rust Structs (`crates/spectra-api/src/broker/dhan.rs`):**
```rust
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DhanCredentials {
    pub client_id: String,
    pub access_token: String, // Stored encrypted via M31 local keyring
}

#[derive(Debug, Serialize, Deserialize)]
pub struct DhanOrderRequest {
    pub d桿_client_id: String,
    pub transaction_type: String, // "BUY" | "SELL"
    pub exchange_segment: String, // "NSE_FNO" | "NSE_EQ" | "BSE_FNO"
    pub product_type: String,     // "INTRADAY" | "MARGIN" | "CNC"
    pub order_type: String,       // "LIMIT" | "MARKET"
    pub validity: String,         // "DAY" | "IOC"
    pub security_id: String,
    pub quantity: i32,
    pub price: f64,
    pub trigger_price: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub struct DhanOrderResponse {
    pub order_id: String,
    pub order_status: String, // "TRANSIT" | "PENDING" | "REJECTED" | "TRADED"
    pub rejection_reason: Option<String>,
}
```

2. **Endpoints Implemented:**
   - `POST https://api.dhan.co/v2/orders` (Order dispatch)
   - `GET https://api.dhan.co/v2/orders/{order_id}` (Status polling)
   - `WSS wss://api-feed.dhan.co` (Real-time Level 2 Market Depth WebSocket)
3. **Verification Command:**
   ```bash
   cargo test -p spectra-api broker::dhan::tests
   ```

---

### Task 1.2: Indian F&O Options Slippage, STT (0.1%) & Turnover Cost Engine (M46)
- **Target Files:**
  - `crates/spectra-engine/src/costs.rs`
  - `crates/spectra-engine/src/options.rs`
- **Goal:** Accurately simulate post-November 2024 SEBI transaction taxes and liquidity penalties.

#### Mathematical Cost Specification:
For an index option trade on the NSE:
- **Brokerage:** Flat ₹20 per executed order.
- **Securities Transaction Tax (STT):** **0.1% on the sale of options premium** (post-2024 SEBI hike).
- **Exchange Turnover Charges:** 0.05% of premium turnover.
- **Stamp Duty:** 0.003% on buy side premium.
- **SEBI Turnover Fee:** ₹10 per crore (0.0001%).
- **GST (Goods & Services Tax):** 18% on (Brokerage + Exchange Charges + SEBI Fee).
- **Slippage Impact:** $\text{Execution Price} = \text{Midpoint} \pm \left( \frac{\text{Spread}}{2} + \alpha \cdot \frac{\text{Order Size}}{\text{Average Daily Volume}} \right)$

#### Rust Implementation (`crates/spectra-engine/src/costs.rs`):
```rust
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct IndianTaxConfig {
    pub stt_rate_sell: f64,          // 0.0010 (0.1%)
    pub exchange_turnover_rate: f64,  // 0.0005 (0.05%)
    pub stamp_duty_buy: f64,          // 0.00003 (0.003%)
    pub sebi_turnover_rate: f64,      // 0.000001 (0.0001%)
    pub gst_rate: f64,                // 0.18 (18%)
    pub flat_brokerage: f64,          // Rs. 20.00
}

impl Default for IndianTaxConfig {
    fn default() -> Self {
        Self {
            stt_rate_sell: 0.0010,
            exchange_turnover_rate: 0.0005,
            stamp_duty_buy: 0.00003,
            sebi_turnover_rate: 0.000001,
            gst_rate: 0.18,
            flat_brokerage: 20.0,
        }
    }
}

pub fn calculate_indian_fo_friction(
    is_buy: bool,
    quantity: i32,
    premium_price: f64,
    bid_ask_spread: f64,
    cfg: &IndianTaxConfig,
) -> (f64, f64) {
    let turnover = quantity as f64 * premium_price;
    let slippage = (bid_ask_spread / 2.0) * quantity as f64;
    
    let stt = if !is_buy { turnover * cfg.stt_rate_sell } else { 0.0 };
    let stamp_duty = if is_buy { turnover * cfg.stamp_duty_buy } else { 0.0 };
    let exchange_charge = turnover * cfg.exchange_turnover_rate;
    let sebi_fee = turnover * cfg.sebi_turnover_rate;
    let gst = (cfg.flat_brokerage + exchange_charge + sebi_fee) * cfg.gst_rate;
    
    let statutory_taxes = stt + stamp_duty + exchange_charge + sebi_fee + gst + cfg.flat_brokerage;
    (slippage, statutory_taxes)
}
```
- **Verification Command:**
  ```bash
  cargo test -p spectra-engine costs::tests::test_indian_fo_friction
  ```

---

### Task 1.3: 1-Click SEBI Non-Advisory Execution Confirmation Modal (M46)
- **Target Files:**
  - `web/frontend/components/broker/OneClickExecutionModal.tsx`
  - `web/frontend/lib/stores/executionStore.ts`
- **Goal:** Display a mandatory non-discretionary execution confirmation dialog with exact tax breakdown before transmitting orders to DhanHQ or Zerodha.

#### Component UI Wireframe:
```
+-----------------------------------------------------------------------+
|  CONFIRM ORDER TRANSMISSION — 1-CLICK SAFE HARBOR                     |
+-----------------------------------------------------------------------+
|  Strategy: NIFTY 9:20 AM Short Straddle                               |
|  Symbol: NIFTY 28NOV26 24200 CE & PE                                  |
|  Action: SELL 75 Qty (1 Lot) @ Market (Limit Cap: 112.40)             |
|                                                                       |
|  Estimated Slippage:       Rs.  18.50                                 |
|  Estimated STT (0.1%):     Rs.  16.86                                 |
|  Exchange & Broker Taxes:  Rs.  28.40                                 |
|  Total Friction:           Rs.  63.76                                 |
|                                                                       |
|  [!] STATUTORY NOTICE: SpectraLabs is a non-advisory technology        |
|      provider. Order will execute directly on your personal broker.   |
|                                                                       |
|  [ CANCEL ]                     [ CONFIRM & TRANSMIT ORDER (1-CLICK) ]|
+-----------------------------------------------------------------------+
```

---

### Task 1.4: 5 Pre-Built Indian Strategy Templates & 1-Click Cloner (M48)
- **Target Files:**
  - `crates/spectra-engine/src/dsl/templates.rs`
  - `web/frontend/lib/templates/indianStrategies.json`
  - `web/frontend/components/studio/TemplateSelector.tsx`
- **Goal:** Provide 5 production-grade strategy templates ready for instant cloning and backtesting.

#### The 5 Pre-Built Templates:
1. **Nifty 9:20 AM Short Straddle:** Sell ATM Call & Put at 09:20 AM; exit leg if premium increases by 25%; intraday square-off at 15:10 PM.
2. **Weekly Iron Condor (Range-Bound Hedged):** Sell 20-Delta OTM Call & Put on Friday; buy 10-Delta wings for margin hedge; hold to expiry.
3. **India VIX Mean-Reversion Spread:** When India VIX spikes > 2.0 standard deviations above 20-day moving average, enter bull call spread on Nifty.
4. **Nifty IT / Nasdaq-100 Co-Integration Pair:** Mean-reversion statistical arbitrage trading the yield ratio between US tech and Indian IT giants.
5. **Nifty 500 Factor Momentum:** Rank top 20 momentum stocks on NSE 500 based on 12-month return minus 1-month return; weekly rebalancing.

---

# 4. Sprint 2: Viral Overfitting Scorecard & Pre-Market Briefing (M50 & M18)

**Sprint Duration:** 14 Days  
**Objective:** Launch the zero-CAC viral growth acquisition funnel and in-app daily retention card.

---

### Task 2.1: Public `/scorecard` Drag-and-Drop Web Application (M50)
- **Target Files:**
  - `web/frontend/app/scorecard/page.tsx`
  - `web/frontend/components/scorecard/CsvDropzone.tsx`
  - `web/frontend/lib/scorecard/parser.ts`
- **Goal:** Build an unauthenticated web tool allowing traders to upload CSV backtest reports (from TradingView, Streak, Python) and receive an instant statistical audit.

#### Supported Ingestion Formats:
- TradingView Strategy Report CSV (List of Trades)
- Streak Performance CSV
- Generic Date / Trade Return CSV
- PineScript v5 source snippet

---

### Task 2.2: DSR, PBO & MinTRL Audit Badge Social Generator (M50)
- **Target Files:**
  - `web/frontend/lib/scorecard/badge.ts`
  - `web/frontend/components/scorecard/ShareModal.tsx`
- **Goal:** Render a high-contrast, downloadable SVG/PNG scorecard badge with Twitter/X and Telegram sharing deep-links.

#### Shareable Card Structure:
```
+--------------------------------------------------------------------+
|  SPECTRALABS QUANT AUDIT                                           |
|  Strategy: Alpha-Momentum-V4                                       |
|--------------------------------------------------------------------|
|  Claimed Sharpe:     2.41    |  Deflated Sharpe (DSR):   0.48      |
|  Claimed Win Rate:    74%    |  PBO (Prob Overfitting):  82.4%     |
|--------------------------------------------------------------------|
|  VERDICT: HIGH OVERFITTING RISK (Selection Bias Detected)          |
|  Audited at spectralabs.io/scorecard                               |
+--------------------------------------------------------------------+
```

---

### Task 2.3: Pinned 9:00 AM Pre-Market Intelligence Card (M18 & M43) — [x] COMPLETED & MERGED (PR #382 & #383)
- **Target Files:**
  - `web/frontend/components/studio/dashboard/PreMarketIntelligenceCard.tsx`
  - `crates/spectra-api/src/macro_cues_api.rs`
  - `crates/spectra-api/tests/m18_premarket_cues_test.rs`
- **Status:** 100% Verified in CI. Renders live GIFT Nifty gap expectation, US 10Y yields (FRED API), Brent crude, and DXY macro cues.

---

# 5. Sprint 3: Real-Time Alerts & Nightly EOD Scanner Daemon (M27 & M41) — [x] COMPLETED & MERGED (PR #378, #379, #380)

**Sprint Status:** 100% Complete & Merged on `main`. Real-time mobile push dispatch, in-app navbar notification drawer, toasts, and automated technical scanning across watchlists are active.

---

### Task 3.1: Telegram Bot Dispatch Engine & In-App Drawer (M27) — [x] COMPLETED
- **Target Files:**
  - `crates/spectra-api/src/alerts_api.rs`
  - `crates/spectra-db/src/alerts.rs`
  - `web/frontend/components/alerts/NotificationDrawer.tsx`
  - `web/frontend/components/alerts/NotificationToastsContainer.tsx`
- **Status:** 100% Verified in CI. Deliver intraday trade triggers and risk drawdown warnings to users' mobile phones via the official Telegram Bot API at ₹0 cost and in-app bell drawer.

---

### Task 3.2: Nightly EOD Formula Scanner Daemon (M41) — [x] COMPLETED
- **Target Files:**
  - `crates/spectra-api/src/scanner_daemon.rs`
  - `web/frontend/components/studio/alerts/FormulaAlertModal.tsx`
  - `web/frontend/components/studio/alerts/AlertRulesTable.tsx`
- **Status:** 100% Verified in CI. Evaluates active formula alerts across target symbols and dispatches triggered alerts to In-App Bell and Telegram.

---

# 6. Phase 1: CDBE Grant Deployment & Commercial Foundations (M47, M49, M33)

**Trigger:** Official bank credit of ₹1,00,000 CDBE Grant from NITK Surathkal.  
**Capital Deployed:** Strictly ₹38,000.  
**Capital Preserved in Bank:** ₹62,000 (62% Runway Buffer).

---

### Task 4.1: Razorpay UPI Autopay & GST Invoicing Engine (M47) — [x] COMPLETED & MERGED (PR #386 & #387)
- **Target Files:**
  - `crates/spectra-api/src/billing_api.rs`
  - `crates/spectra-db/src/billing.rs`
  - `web/frontend/components/billing/GstInvoiceViewer.tsx`
  - `web/frontend/app/settings/billing/page.tsx`
- **Status:** 100% Verified in CI. Recurring UPI Autopay mandates (PhonePe, GPay), recurring card billing, and automated 18% GST tax invoice generation are fully implemented and tested.

---

### Task 4.2: 10-Year Indian 1-Min Parquet Data Lake Migration (M49)
- **Target Files:**
  - `crates/spectra-parquet/src/reader.rs`
  - `crates/spectra-parquet/src/partition.rs`
- **Goal:** Ingest the clean 10-year historical dataset (₹6,500) into NVMe storage, partitioning by `year/month/symbol.parquet` for sub-millisecond DuckDB scans.

---

### Task 4.3: Legal Counsel Non-Advisory Safe Harbor Sign-Off (M33)
- **Deliverables:**
  - Formal statutory legal review by Bangalore fintech attorney (₹2,300).
  - Terms of Service, Privacy Policy, and 1-Click Non-Advisory Safe Harbor disclaimers finalized.
  - MCA SPICe+ Private Limited incorporation and Form TM-A trademark registration filed.

---

# 7. Automated Verification, Testing & CI/CD Guardrails

Every pull request and commit must pass the rigorous automated verification suite before merging:

```bash
# 1. Quick local pre-commit check (format & clippy)
./scripts/ci-local.sh --quick

# 2. Complete local test suite across all 11 crates
./scripts/ci-local.sh

# 3. Verify Indian F&O Tax & Slippage Engine precision
cargo test -p spectra-engine costs::tests::test_indian_fo_friction

# 4. Verify Bailey & López de Prado Overfitting Math
cargo test -p spectra-research dsr::tests::test_deflated_sharpe_ratio

# 5. Verify Untrusted WASM Sandbox Fuel & RAM Quotas
cargo test -p spectra-engine wasm::tests::test_fuel_exhaustion_kill

# 6. Verify Frontend Type-Check & Component Lint
cd web/frontend && npm run build
```

---

# 8. Definition of Done (DoD) Checklist

A module or sprint task is officially marked complete only when:
- [ ] Core Rust backend logic is written with 100% fixed-point math (zero floating-point currency drift).
- [ ] Unit tests pass in `scripts/ci-local.sh` with zero clippy warnings.
- [ ] No look-ahead bias is introduced (verified by `M26` model audit).
- [ ] Frontend UI component renders cleanly in Next.js 14 with responsive mobile layout.
- [ ] All sensitive credentials are encrypted using AES-256-GCM via local keyrings (`M31`).
- [ ] Relevant documentation updated in `docs/SpectraLabs_Master_Plan.md`.
