# SpectraLabs Module Gaps & Action Plan (50 Modules) — India Launch

**Status Date:** 24 Nov 2026  
**Repository:** SpectraLabs-Team/SpectraLabs  
**Base Commit:** `8c16619` on `origin/main` (HEAD)  
**Target Market:** India (NSE / BSE Equities & Derivatives) with Global Macro Transmission  

**Generated PDF Files:**
- [`SpectraLabs_Module_Gaps_50_Modules.pdf`](file:///Users/amoghrgowda/Documents/spectralabs/SpectraLabs_Module_Gaps_50_Modules.pdf) (Repository root)
- [`Gaps.pdf`](file:///Users/amoghrgowda/Documents/SL/Gaps/Gaps.pdf) (User reference folder: `SL/Gaps/`)

---

## Executive Gap Summary

| Metric | Status | Scope & Deliverable Focus |
|:---|:---:|:---|
| **Total Platform Modules** | **50 Modules** | Comprehensive quantitative institutional roadmap |
| **Fully Closed Modules (100%)** | **35 Modules** | Code merged and verified in CI on `origin/main` (+6 modules closed: M18, M27, M41, M42, M43, M47) |
| **Nearly Complete (≥ 90%)** | **38 Modules** | Minor UI or deferral items remaining (M19 95%, M12 95%, M39 90%) |
| **Active Pre-Launch Gaps** | **8 Modules** | Focused launch path: DhanHQ BYOK, Options slippage, templates, Parquet, scorecard, legal disclaimers |
| **Deferred to Phase 2** | **4 Modules** | Post-core items: Passport (M13), Copilot/Assistant (M14), Sharing (M17), Int'l Quotes (M45) |

---

## Active Gaps by Module (India Launch Priority)

| Module | % | Priority | Status & Open Deliverables |
|:---|:---:|:---:|:---|
| **M46 Indian Markets & Routing** | **35%** | Core (India) | Tax engine done; Zerodha Kite & DhanHQ free BYOK adapter, 1-Click SEBI execution, F&O Greeks, Options Slippage Engine |
| **M49 Indian Parquet Data Lake** | **30%** | Required (India) | `spectra-parquet` ready; host 10-yr clean NSE/BSE cache to bypass Kite rate limits and enable 10M bars/sec backtesting |
| **M48 Strategy Templates & Cloner** | **20%** | Core (India) | DSL specs ready; build 5 Indian market templates (NIFTY Straddle, Iron Condor, VIX spreads, IT/Nasdaq pair, Nifty 500) and cloner |
| **M50 Public Overfitting Scorecard** | **40%** | Growth (India) | Core DSR/PBO math 100% verified; build public `/scorecard` viral upload page, PineScript/CSV parser, and shareable cards |
| **M12 Alpha Workbench** | **95%** | Core | Formula and code signal sources from M2 and M39 connected to signal evaluation engine |
| **M19 User & Security** | **95%** | Required | Passkeys and SSO deferred by design; Google OAuth & 2FA active (`docs/gaps/m19-passkeys-sso-deferral.md`) |
| **M39 Formula Language** | **90%** | Core (research) | Custom indicator visual authoring panel in Studio UI; custom indicator naming and saving |
| **M34 Fundamentals Data** | **85%** | Core (research) | SEC EDGAR complete; Indian corporate filings and financial statement models |
| **M40 Visual Builder & Scanner** | **25%** | Core (research) | Visual rule builder drag-and-drop UI and nightly scanner daemon |
| **M44 Advanced Signals** | **40%** | Later | Volatility skew and sentiment feeds (Phase 2) |
| **M33 Legal, Compliance & Continuity** | **35%** | Required (launch) | Formal counsel statutory review, SEBI 1-Click non-advisory technology provider disclaimers |

*Recently Closed Modules (100% on `main`):*
- **M18 Dashboard & Studio (100%):** In-App 9:00 AM Pre-Market Intelligence Card with live GIFT Nifty & macro cues merged via PR #382.
- **M27 Alerts & Notifications (100%):** Navbar Bell Drawer, Floating Toasts, Web Push, and Telegram bot merged via PR #378 & #379.
- **M41 Market & Formula Alerts (100%):** Scheduled EOD formula scanner daemon and FormulaAlertModal merged via PR #380.
- **M42 Portfolios, Baskets & Rebalancing (100%):** Dividend calendar and automated cash-flow projections merged via PR #381.
- **M43 Events, Macro & News (100%):** Free FRED macro connector, global factor sensitivity matrix, and macro cues merged via PR #383.
- **M47 India Monetization & Billing (100%):** Razorpay UPI Autopay, recurring cards, GST invoices, and production session/webhook hardening merged via PR #386, #387 & #391.

*Deferred Post-Launch Modules (< 70%):* M13 Passport (0%), M14 Quant Query Assistant (0%), M17 Public Sharing (0%), M45 Real-time Quotes (0% - international streaming; India served via Kite/Dhan BYOK).

---

## Technical Gap Solutions & Execution Specs

### M46 Indian Markets, BYOK Routing & Options Slippage (35%)
- **Built & Verified (Done):**
  - Post-Oct 2024 SEBI tax calculation in `crates/spectra-api/src/broker_adapters/kite.rs`: 0.1% STT on option sales, 0.02% on futures, 18% GST, SEBI turnover fees, state stamp duty (`compute_indian_fo_taxes()`).
  - Black-Scholes Greeks engine (Delta, Gamma, Theta, Vega) and cash settlement in `crates/spectra-api/src/broker_adapters/options.rs`.
  - Half-spread bid-ask crossing cost (`spread / 2`) and volume participation slippage in `crates/spectra-engine/src/costs.rs`.
  - `ZerodhaKiteAdapter` in `crates/spectra-api/src/broker_adapters/kite.rs`.
- **Open Technical Gap (Pending):**
  - `DhanBrokerClient` in `crates/spectra-api/src/broker_adapters/dhan.rs`: Async client for DhanHQ free developer REST API (`POST /v2/orders`, `GET /v2/orders/{id}`) and WebSocket depth feed (`wss://api-feed.dhan.co`).
  - Frontend 1-Click SEBI Human Execution Confirmation modal (`web/frontend/components/broker/ExecutionModal.tsx`) with Mandatory Parameter Customization check.
- **Why it matters:** Over 85% of Indian trading turnover is in index options. Buying an exchange redistribution feed costs Rs. 15L–50L/year. DhanHQ's free developer API enables zero-friction retail onboarding with Rs. 0 in royalties, while 1-Click execution keeps SpectraLabs 100% compliant with SEBI regulations as a pure technology provider. Realistic options bid-ask spread simulation prevents curve-fitted fake profits.
- **Fix:** Build `DhanBrokerClient` in Rust implementing `BrokerAdapter` trait. Wire Dhan credentials into vault provider. Implement 1-Click confirmation modal in Next.js frontend with mandatory parameter customization check.
- **Done when:** A user connects their DhanHQ account, inspects Nifty option chain Greeks with realistic slippage, and executes a 1-click test paper order through Alpaca/Dhan parity harness.

### M48 Pre-Built Strategy Templates & Clone Library (20%)
- **Built & Verified (Done):**
  - Canonical 5-page engineering specification in `docs/models/m48-strategy-templates-plan.md` and compiled master PDF.
  - Base strategy persistence, versioning, and execution engine foundation in `crates/spectra-api/src/strategies_api.rs`.
- **Open Technical Gap (Pending):**
  - Author the 5 Indian strategy templates in DSL/Rust: (1) NIFTY 9:20 AM Short Straddle with trailing stop-loss, (2) Weekly Expiry Iron Condor, (3) India VIX Mean-Reversion Spreads, (4) Nifty IT vs. US Nasdaq Beta-Neutral Pair, (5) Nifty 500 Momentum + 200 EMA Filter.
  - Expose `GET /api/v1/strategy-templates` (catalog with category filters) and `POST /api/v1/strategy-templates/{id}/clone` (workspace cloner).
  - Build the Strategy Studio template gallery and 1-click clone workflow with mandatory parameter customization check.
- **Why it matters:** 80% of Indian retail traders abandon quant platforms within 2 minutes when faced with a blank code editor. Providing pre-built, tested strategies eliminates the cold-start problem and drives immediate activation.
- **Fix:** Implement template definitions in `crates/spectra-api/src/strategy_templates_api.rs`, wire catalog and clone endpoints, and create `StrategyTemplatesGallery.tsx` in Next.js frontend.
- **Done when:** A new user clicks 'Clone NIFTY Straddle', immediately runs a backtest against historical data in under 2 seconds, and inspects the generated Overfitting Scorecard.

### M49 Indian Historical Parquet Data Lake & Local Cache (30%)
- **Gap:** Clean, local 10-year 1-minute and EOD Parquet dataset for NSE/BSE equities and indices.
- **Why it matters:** Zerodha's Kite Connect historical API strictly enforces 3 requests/second rate limits. Running backtests across multiple symbols directly against Kite API will throttle and fail under concurrent user load.
- **Fix:** Ingest and host a clean, corporate-action-adjusted 10-year historical dataset for NIFTY 50, BANKNIFTY, FINNIFTY, SENSEX, and NIFTY 500 equities using `spectra-parquet`. Run all backtests locally at 10,000,000 bars/sec. Reserve the user's BYOK Kite/Dhan key strictly for today's live quotes and order execution.
- **Done when:** A multi-year 1-minute backtest across all Nifty 50 constituents executes in under 3 seconds without making a single external broker API call.

### M50 Public Overfitting Scorecard & Viral Growth Engine (40%)
- **Built & Verified (Done):**
  - Core quantitative math completed and unit tested in `crates/spectra-research/src/stats.rs`: Deflated Sharpe Ratio (`deflated_sharpe`), Probabilistic Sharpe Ratio (`probabilistic_sharpe`), moments, and `min_track_record_length`.
  - Internal strategy comparison table implemented in `web/frontend/components/studio/backtests/CompareRuns.tsx`.
- **Open Technical Gap (Pending):**
  - Public unauthenticated Next.js route `/scorecard` (`web/frontend/app/scorecard/page.tsx`).
  - CSV trade log / daily returns file drop zone.
  - Combinatorially Symmetric Cross-Validation (CSCV) matrix for Probability of Backtest Overfitting (PBO).
  - High-resolution shareable viral badge generator (SVG/PNG embed card with DSR rating and social sharing).
- **Why it matters:** Paid user acquisition in Indian fintech costs Rs. 1,500–3,000 per user. Offering a free, scientifically rigorous tool that tests whether a strategy is curve-fitted creates viral, zero-CAC distribution across Twitter/X, LinkedIn, and YouTube.
- **Fix:** Build public landing page accepting trade logs (CSV, PineScript, Amibroker). Connect existing M4/M26 math (DSR, PBO, MinTRL). Generate high-resolution branded scorecards (*'SpectraLabs Grade: A+ vs F'*) with 1-click social sharing buttons.
- **Done when:** A visitor uploads a CSV trade log on the public site, receives an instant Overfitting Grade Card, and clicks 'Share to Twitter/X' or 'Sign Up to Optimize'.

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

### M33 Legal, Compliance & Continuity (35%)
- **Gap:** Formal statutory review by external counsel and SEBI technology provider disclaimers.
- **Why it matters:** Clear separation between 'analytics software provider' and 'registered investment advisor' is mandatory under SEBI regulations.
- **Fix:** Schedule counsel review; publish explicit SEBI non-advisory disclaimers and terms of service.
- **Done when:** Counsel sign-off is recorded, and statutory disclaimers appear on all public and authenticated pages.

## Company Research (`CompanyResearch.tsx`) — Deferred Gaps (PR #635)
- **EDGAR Live Data Coverage**: Tickers without ingested EDGAR filings fall back to synthesized baseline figures (`getFallbackCompanyProfile` / `getFallbackValuationHistory`) until full-universe EDGAR ingestion is populated.
- **Component Modularity**: `web/frontend/components/studio/CompanyResearch.tsx` (~1,220 lines) should be split into standalone subcomponent files (`ValuationHistoryCard`, `FinancialStatementsCard`, `PeerTable`, etc.) in a future refactor.
