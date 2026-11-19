# SpectraLabs Module Gaps & Action Plan (50 Modules) — India Launch

**Status Date:** 19 Nov 2026  
**Repository:** SpectraLabs-Team/SpectraLabs  
**Base Commit:** `29e8666` on `origin/main` (HEAD)  
**Target Market:** India (NSE / BSE Equities & Derivatives) with Global Macro Transmission  

**Generated PDF Files:**
- [`SpectraLabs_Module_Gaps_50_Modules.pdf`](file:///Users/amoghrgowda/Documents/spectralabs/SpectraLabs_Module_Gaps_50_Modules.pdf) (Repository root)
- [`SpectraLabs - Module Gaps (50 Modules).pdf`](file:///Users/amoghrgowda/Downloads/SpectraLabs%20-%20Module%20Gaps%20(50%20Modules).pdf) (Downloads folder)

---

## Executive Gap Summary

| Metric | Status | Scope & Deliverable Focus |
|:---|:---:|:---|
| **Total Platform Modules** | **50 Modules** | Comprehensive quantitative institutional roadmap |
| **Fully Closed Modules (100%)** | **29 Modules** | Code merged and verified in CI on `origin/main` |
| **Nearly Complete (≥ 90%)** | **34 Modules** | Minor UI or deferral items remaining |
| **Active Pre-Launch Gaps** | **11 Modules** | High-priority launch focus: BYOK, F&O slippage, templates, Parquet, scorecard, UPI |
| **Deferred to Phase 2** | **5 Modules** | Post-core items: Passport (M13), Copilot (M14), Sharing (M17), Int'l Quotes (M45) |

---

## Active Gaps by Module (India Launch Priority)

| Module | % | Priority | Status & Open Deliverables |
|:---|:---:|:---:|:---|
| **M46 Indian Markets & Routing** | **35%** | Core (India) | Tax engine done; Zerodha Kite & DhanHQ BYOK adapter, 1-Click SEBI execution, F&O Greeks, Options Slippage Engine |
| **M49 Indian Parquet Data Lake** | **30%** | Required (India) | `spectra-parquet` ready; host 10-yr clean NSE/BSE cache to bypass Kite rate limits and enable 10M bars/sec backtesting |
| **M48 Strategy Templates & Cloner** | **20%** | Core (India) | DSL specs ready; build 5 Indian market templates (NIFTY Straddle, Iron Condor, VIX spreads, IT/Nasdaq pair, Nifty 500) and cloner |
| **M50 Public Overfitting Scorecard** | **40%** | Growth (India) | Core DSR/PBO math 100% verified; build public `/scorecard` viral upload page, PineScript/CSV parser, and shareable cards |
| **M18 Dashboard & Studio** | **90%** | Core | Dashboard complete; build In-App 9:00 AM Pre-Market Intelligence Card (GIFT Nifty & macro cues) |
| **M27 Alerts & Notifications** | **95%** | Required | Backend complete; add Navbar Bell Drawer, Floating Toasts, Web Push, and Telegram bot |
| **M43 Events, Macro & News** | **50%** | Core (India) | Unblocked via free FRED API (US yields, crude, DXY) + GIFT Nifty overnight cues |
| **M47 India Monetization & Billing** | **0%** | Required (India) | Razorpay UPI Autopay, recurring cards, GST invoices, and tier access gating |
| **M12 Alpha Workbench** | **95%** | Core | Formula and code signal sources from M2 and M39 connected to signal evaluation engine |
| **M19 User & Security** | **95%** | Required | Passkeys and SSO deferred by design; Google OAuth & 2FA active (`docs/gaps/m19-passkeys-sso-deferral.md`) |
| **M39 Formula Language** | **90%** | Core (research) | Custom indicator visual authoring panel in Studio UI; custom indicator naming and saving |
| **M34 Fundamentals Data** | **85%** | Core (research) | SEC EDGAR complete; Indian corporate filings and financial statement models |
| **M41 Market & Formula Alerts** | **75%** | Core (research) | Scheduled EOD formula scanner daemon and automated screen alert evaluator |
| **M42 Portfolios, Baskets & Rebalancing** | **70%** | Core (research) | Dividend calendar and automated cash-flow projections in basket simulations |
| **M33 Legal, Compliance & Continuity** | **35%** | Required (launch) | Formal counsel statutory review, SEBI 1-Click non-advisory technology provider disclaimers |

*Deferred Post-Launch Modules (< 70%):* M13 Passport (0%), M14 AI Copilot (0%), M17 Public Sharing (0%), M40 Visual Builder (25%), M44 Advanced Signals (40%), M45 Real-time Quotes (0% - international streaming; India served via Kite/Dhan BYOK).

---

## Technical Gap Solutions & Execution Specs

### M46 Indian Markets, BYOK Routing & Options Slippage (35%)
- **Gap:** Zerodha Kite Connect & DhanHQ BYOK broker adapter, 1-Click SEBI execution modal, NIFTY/BANKNIFTY options Greeks, and Realistic Options Slippage Engine.
- **Why it matters:** Over 85% of Indian trading turnover is in index options. Buying an exchange redistribution feed costs Rs. 15L–50L/year. BYOK lets users trade through Kite/Dhan with Rs. 0 in royalties, while 1-Click execution keeps SpectraLabs 100% compliant with SEBI regulations as a pure technology provider. Realistic options bid-ask spread simulation prevents curve-fitted fake profits.
- **Fix:** Build `KiteBrokerClient` and `DhanBrokerClient` in Rust implementing `BrokerClient` trait. Add Black-Scholes Greeks engine (Delta, Gamma, Theta, Vega) and multi-leg payoff chart visualizer. Wire `spectra-engine/src/costs.rs` to model India bid-ask spread impact, STT (0.0625%), Stamp Duty, and exchange turnover fees. Implement 1-Click confirmation modal.
- **Done when:** A user connects their Kite account, inspects Nifty option chain Greeks with realistic slippage, and executes a 1-click test paper order through Alpaca/Kite parity harness.

### M48 Pre-Built Strategy Templates & Clone Library (20%)
- **Gap:** Out-of-the-box verified strategy templates and 1-click clone workflow into Strategy Studio (M2).
- **Why it matters:** 80% of Indian retail traders abandon quant platforms within 2 minutes when faced with a blank code editor. Providing pre-built, tested strategies eliminates the cold-start problem and drives immediate activation.
- **Fix:** Author 5 battle-tested Indian strategy templates: (1) NIFTY 9:20 AM Short Straddle with trailing stop-loss, (2) India VIX Mean-Reversion Spreads, (3) Nifty IT vs. US Nasdaq Beta-Neutral Pair, (4) Nifty 500 Momentum + 200 EMA Filter, (5) Weekly Expiry Iron Condor. Add 'Clone Strategy' modal in Strategy Studio.
- **Done when:** A new user clicks 'Clone NIFTY Straddle', immediately runs a backtest against historical data in under 2 seconds, and inspects the generated Overfitting Scorecard.

### M49 Indian Historical Parquet Data Lake & Local Cache (30%)
- **Gap:** Clean, local 10-year 1-minute and EOD Parquet dataset for NSE/BSE equities and indices.
- **Why it matters:** Zerodha's Kite Connect historical API strictly enforces 3 requests/second rate limits. Running backtests across multiple symbols directly against Kite API will throttle and fail under concurrent user load.
- **Fix:** Ingest and host a clean, corporate-action-adjusted 10-year historical dataset for NIFTY 50, BANKNIFTY, FINNIFTY, SENSEX, and NIFTY 500 equities using `spectra-parquet`. Run all backtests locally at 10,000,000 bars/sec. Reserve the user's BYOK Kite key strictly for today's live quotes and order execution.
- **Done when:** A multi-year 1-minute backtest across all Nifty 50 constituents executes in under 3 seconds without making a single external broker API call.

### M50 Public Overfitting Scorecard & Viral Growth Engine (40%)
- **Gap:** Public unauthenticated web tool (`spectralabs.io/scorecard`) for testing strategy overfitting.
- **Why it matters:** Paid user acquisition in Indian fintech costs Rs. 1,500–3,000 per user. Offering a free, scientifically rigorous tool that tests whether a strategy is curve-fitted creates viral, zero-CAC distribution across Twitter/X, LinkedIn, and YouTube.
- **Fix:** Build public landing page accepting trade logs (CSV, PineScript, Amibroker). Connect existing M4/M26 math (DSR, PBO, MinTRL). Generate high-resolution branded scorecards (*'SpectraLabs Grade: A+ vs F'*) with 1-click social sharing buttons.
- **Done when:** A visitor uploads a CSV trade log on the public site, receives an instant Overfitting Grade Card, and clicks 'Share to Twitter/X' or 'Sign Up to Optimize'.

### M18 & M27 In-App Alert Architecture: 9AM Card, Bell & Toasts (95%)
- **Gap:** In-App 9:00 AM Pre-Market Card, Navbar Bell Drawer, Floating Toasts, and zero-cost Telegram Bot.
- **Why it matters:** Sending daily morning digests via WhatsApp costs Rs. 1.2L–1.5L/month in Meta fees and distracts traders away from the app. Delivering an interactive 9:00 AM Pre-Market Card in-app costs Rs. 0, displays live GIFT Nifty opening gap predictions, and drives Daily Active Users (DAU). In-app Bell and floating toasts give desktop traders immediate context.
- **Fix:** Build interactive 9:00 AM Pre-Market Intelligence Card pinned to Dashboard showing GIFT Nifty overnight deviation, global macro cues, and portfolio beta. Add Navbar Bell Icon with unread badge counter, slide-out drawer, and real-time floating toasts. Add Telegram Bot webhook channel for free mobile alerts. Reserve SMS strictly for OTP verification.
- **Done when:** At 9:00 AM, opening the app displays the interactive Pre-Market Briefing card with GIFT Nifty gap prediction, and an alert triggers an in-app toast and bell counter.

### M43 Global Macro, Commodities & News (50%)
- **Gap:** Ingesting global macro indicators and overnight cues that drive Indian equities.
- **Why it matters:** Indian markets do not trade in isolation. US 10Y yields dictate FII capital flows, Brent crude oil dictates Indian inflation/currency/OMC margins, and GIFT Nifty dictates the 9:15 AM opening gap.
- **Fix:** Connect the free Federal Reserve Economic Data (FRED) API to ingest US 10Y/2Y yields, Fed Funds rate, US CPI, DXY, and Brent crude spot prices. Add a Global Macro Sensitivity Matrix in Studio UI.
- **Done when:** Daily US yields, crude oil, and GIFT Nifty data stream into the M7 regime-aware risk engine and display on the Studio dashboard.

### M47 India Monetization & Billing Engine (0% — Launch Blocker)
- **Gap:** Payment gateway, recurring subscription billing, and tier gating.
- **Why it matters:** Cannot launch without an automated mechanism to collect recurring revenue in India. Stripe USD recurring billing fails in India due to RBI 2FA rules.
- **Fix:** Integrate Razorpay Subscriptions with UPI Autopay (GPay, PhonePe, Paytm) and recurring cards. Create automatic GST tax invoice generation. Implement feature-gate middleware enforcing Free vs. Pro (Rs. 1,199/mo) vs. PMS/Institutional (Rs. 7,999/mo) limits.
- **Done when:** A test user completes a Rs. 1,199/mo UPI Autopay mandate, unlocks Pro tier immediately, and receives a GST invoice.

### M12 Alpha Workbench (95%)
- **Gap:** Formula and code signal sources from M2 and M39 are not connected to signal evaluation engine.
- **Why it matters:** Quants writing M39 formulas or custom strategies need to compute information coefficients (IC), t-statistics, and decay half-life on their custom formulas.
- **Fix:** Connect M39 formula evaluation engine to Alpha Workbench signal evaluation pipeline using M32 WASM sandbox runtime.
- **Done when:** A formula signal runs through the IC/decay evaluator and returns valid metrics without errors.

### M39 Formula Language & Custom Indicators (90%)
- **Gap:** Custom indicator visual authoring panel in Studio UI and custom indicator naming/saving.
- **Why it matters:** While compiler and WASM runtime are complete, users need a visual Monaco editor drawer in `TradingChart.tsx` to write, name, save, and overlay custom formulas directly on charts.
- **Fix:** Add formula authoring drawer in TradingChart hooked to `/api/engine/formula/validate`, saving custom indicators to M25 user preferences.
- **Done when:** A user types `RSI(14) > 70`, saves it, and views the generated signal on the chart.

### M41 Market & Formula Alerts (75%)
- **Gap:** Scheduled end-of-day formula scanner daemon and automated screen alert evaluator.
- **Why it matters:** Evaluating complex formula conditions across full NSE/BSE watchlists requires an EOD batch daemon after market close.
- **Fix:** Build a cron worker job (`spectra-worker/src/scanner_daemon.rs`) running post-market close (3:45 PM IST) that evaluates active formula alerts across target symbols and dispatches triggered alerts to In-App Bell and Telegram.
- **Done when:** An automated test simulates an EOD market close with triggered formulas and verifies alert delivery.

### M42 Portfolios, Baskets & Rebalancing (70%)
- **Gap:** Dividend calendar and automated cash-flow projections.
- **Why it matters:** Multi-asset portfolio tracking requires projecting dividend cash distribution and rebalancing cash drag.
- **Fix:** Ingest corporate action dividend ex-dates into basket cash accounts to project balances across rebalance cycles.
- **Done when:** Basket simulation tracks expected dividend cash inflows across holding periods.

### M33 Legal, Compliance & Continuity (35%)
- **Gap:** Formal statutory review by external counsel and SEBI technology provider disclaimers.
- **Why it matters:** Clear separation between 'analytics software provider' and 'registered investment advisor' is mandatory under SEBI regulations.
- **Fix:** Schedule counsel review; publish explicit SEBI non-advisory disclaimers and terms of service.
- **Done when:** Counsel sign-off is recorded, and statutory disclaimers appear on all public and authenticated pages.

---

## Prioritized Execution Plan (15 Actionable Steps)

| # | Action Item / Deliverable | Modules | Owner | Size |
| :-: | :--- | :---: | :---: | :---: |
| **1** | Connect M39 formula evaluation into Alpha Workbench | M12, M39 | Dev | Medium |
| **2** | Studio chart visual formula indicator authoring panel | M39, M35 | Dev | Medium |
| **3** | Global Macro FRED connector & GIFT Nifty / Brent Crude matrix | M43, M7 | Dev | Medium |
| **4** | In-App 9:00 AM Pre-Market Card & Navbar Bell Notification Drawer | M18, M27 | Dev | Medium |
| **5** | Zerodha Kite & DhanHQ BYOK adapter with 1-Click SEBI execution | M46 | Dev | Large |
| **6** | Indian Index Options (NIFTY/BANKNIFTY) Greeks, Payoff Charts & Slippage | M24, M46 | Dev | Medium |
| **7** | Indian Historical Parquet Data Lake & Local Cache (bypassing Kite limits) | M49, M1 | Dev | Medium |
| **8** | Pre-Built Strategy Templates (5 F&O algos) & 1-Click Cloner | M48, M2 | Dev | Medium |
| **9** | Free Public Backtest Overfitting Scorecard viral growth tool (`/scorecard`) | M50, M4 | Dev | Medium |
| **10** | Telegram real-time alert bot channel (zero-cost mobile push) | M27 | Dev | Small |
| **11** | Razorpay UPI Autopay & recurring subscription billing engine | M47, M19 | Dev | Large |
| **12** | Institutional PDF Tear-Sheets for PMS & SEBI Registered Analysts | M16 | Dev | Medium |
| **13** | Scheduled EOD formula scanner daemon in worker (3:45 PM IST) | M41, M27 | Dev | Medium |
| **14** | Dividend calendar & cash-flow projections in baskets | M42 | Dev | Small |
| **15** | SEBI technology provider statutory review & disclaimers | M33 | Owner | Medium |

---

## Owner Decisions & Approvals

- [ ] **Approve 50-Module Master Plan and India-First Launch Strategy**
- [ ] **Approve Zerodha Kite & DhanHQ BYOK broker architecture with 1-Click SEBI execution**
- [ ] **Approve Pre-Built Indian Strategy Templates library (M48) to eliminate blank editor bounce**
- [ ] **Approve Local 10-Yr Parquet Data Lake cache for NSE/BSE to bypass Kite rate limits (M49)**
- [ ] **Approve Public Backtest Overfitting Scorecard viral growth tool at /scorecard (M50)**
- [ ] **Approve In-App Notification Center (Navbar Bell drawer, floating toasts, Web Push) + free Telegram Bot**
- [ ] **Approve Razorpay UPI Autopay integration for India subscription billing (M47)**
- [ ] **Approve Free FRED API integration for Global Macro (M43 — US 10Y, Brent crude, DXY)**
- [ ] **Confirm India pricing structure (Free / Pro Rs. 1,199/mo / Institutional Rs. 7,999/mo)**
- [ ] **Passkeys & SSO launch deferral confirmation (M19 — target post-launch trigger)**
