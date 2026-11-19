# SpectraLabs Master Plan (50 Modules) — India-First Institutional Roadmap

**Status Date:** 19 Nov 2026  
**Repository:** SpectraLabs-Team/SpectraLabs  
**Base Commit:** `29e8666` on `origin/main`  
**Target Market:** India (NSE / BSE Equities & Derivatives) with Global Macro Sensitivity  

**Generated PDF Files:**
- [`SpectraLabs_Master_Plan_50_Modules.pdf`](file:///Users/amoghrgowda/Documents/spectralabs/SpectraLabs_Master_Plan_50_Modules.pdf) (Repository root)
- [`SpectraLabs - Master Plan (50 Modules).pdf`](file:///Users/amoghrgowda/Downloads/SpectraLabs%20-%20Master%20Plan%20(50%20Modules).pdf) (Downloads folder)

---

## Executive Progress Summary

| Metric | Nov 8, 2026 (Baseline) | Nov 19, 2026 (50 Modules) | Change |
|:---|:---:|:---:|:---:|
| **Overall Platform Progress** | 2,805 / 4,600 (**61.0%**) | **3,870 / 5,000** (**77.4%**) | **+16.4%** (+1,065 points) |
| **Fully Complete Modules (100%)** | 15 / 46 | **29 / 50** | **+14 modules** |
| **Nearly Complete (≥ 90%)** | 21 / 46 | **34 / 50** | **+13 modules** |
| **Active Pre-Launch Gaps (< 90% & > 0%)** | 19 / 46 | **11 / 50** | **-8 modules** |
| **Deferred to Phase 2 (0%)** | 6 / 46 | **5 / 50** | **-1 module** |
| **Critical Trust / Security Gaps** | 14 modules | **0 modules** | **All 14 resolved in CI** |
| **Commercial Launch Architecture** | Generic Global | **India-First (BYOK + 10-Yr Parquet + Options + Scorecard)** | **Zero exchange data fee model** |

---

## Executive Strategy & Core Pillars

SpectraLabs is an institutional quantitative analytics, backtesting, and risk engine designed for the Indian market (NSE/BSE equities & F&O derivatives) with integrated global macro sensitivity. 

### Core Launch Pillars:
1. **BYOK Broker Routing & Realistic Options Slippage (M46):** Connects Zerodha Kite Connect & DhanHQ free broker APIs, bypassing Rs. 15L–50L/year in commercial exchange feed royalties (`DL-3`). Models Indian exchange turnover costs (STT 0.0625%, Stamp Duty, GST, exchange fees) and half-spread bid-ask impact on market orders.
2. **Pre-Built Strategy Templates & Cloner (M48):** 5 ready-to-trade Indian F&O & equity strategies (Nifty 9:20 AM straddle, VIX mean-reversion, Nifty IT/Nasdaq pair, Nifty 500 momentum, weekly iron condor) with 1-click cloner to eliminate the blank-editor bounce.
3. **Local Parquet Data Lake (M49):** Clean 10-year 1-min & EOD cache for NSE/BSE indices and equities using `spectra-parquet`. Bypasses Kite API rate limits (3 req/s) and enables 10,000,000 bars/sec local backtesting.
4. **Viral Overfitting Scorecard (M50):** Free public web tool at `spectralabs.io/scorecard` computing Bailey & López de Prado's Deflated Sharpe Ratio (DSR) and Probability of Backtest Overfitting (PBO) to drive zero-CAC viral signups.
5. **In-App Notification Center (M18 & M27):** Pinned 9:00 AM Pre-Market Card, navbar bell drawer, floating toasts, and Telegram bot (saving Rs. 1.5L/mo in WhatsApp Meta API fees).
6. **Monetization & Billing (M47):** Razorpay UPI Autopay (GPay, PhonePe) and GST invoices: Free / Pro (Rs. 1,199/mo) / Institutional (Rs. 7,999/mo).

---

## Official 50-Module Status Table

### Part 1: Core Platform & Infrastructure (Modules 1–25)

| # | Module | Status | Priority | Depends on | Milestone Status & Deliverables |
|:---:|:---|:---:|:---|:---|:---|
| **1** | **M20 Platform Ops** | **100%** | Required | None | None (Production Sentry DSN verified, DB roles per service, admin runbooks) |
| **2** | **M19 User & Security** | **95%** | Required | None | Passkeys and SSO deferred by design (`docs/gaps/m19-passkeys-sso-deferral.md`) |
| **3** | **M29 Input & File Security** | **100%** | Required | None | None (CSV injection escaping, upload quotas, nosniff headers, ingest limits, fuzzing #331–#345) |
| **4** | **M30 Account & Access Security** | **100%** | Required | None | None (Cloudflare Turnstile CAPTCHA, zero enumeration, admin/broker 2FA, SPF/DKIM/DMARC #325–#332) |
| **5** | **M28 Backup & Data Retention** | **100%** | Required | None | None (Retention policies, audit purge, integrated with M31 encrypted restore drill in CI) |
| **6** | **M26 Model Correctness Audit** | **100%** | Required (trust) | None | None (Paper costs, risk controls, limit fallbacks, zero silent defaults #221–#227) |
| **7** | **M1 Data Studio** | **100%** | Required | None | None (Dataset browser, refresh, workspace check, holdout slice hash #248, `857edc3`) |
| **8** | **M24 Multi-Asset Instruments** | **100%** | Core | None | None (Futures, options, swaps, bonds, margin controls #255). Indian F&O Greeks in M46 |
| **9** | **M25 Per-user Persistence** | **100%** | Core | None | None (User state persistence, strict CSP scope across all routes #250) |
| **10** | **M3 Backtesting Engine** | **100%** | Required | None | None (Streaming bar-by-bar progress for long runs, single currency recorded `230ee9d`) |
| **11** | **M2 Strategy Studio** | **100%** | Core | None | None (In-browser syntax checks `92a3d7d`; WASM sandbox runtime & fuel limits wired #344, #365) |
| **12** | **M5 Experiment Registry** | **100%** | Core | None | None (Lineage UI, search runs, side-by-side comparison, fork & reproduce, scheduled hash anchoring `e00cfca`) |
| **13** | **M21 Admin Console** | **100%** | Required | None | None (Role gates, purge procedures, production verification, `KNOWN_ISSUES.md` updated) |
| **14** | **M22 Learning Center** | **100%** | Core | None | None (Disambiguated keywords for 100% 1st-place search ranking `ca94a0e`) |
| **15** | **M23 Guided Onboarding** | **100%** | Core | None | None (Cross-device tour resume automated test verified `87d3da8`; tour step versioning) |
| **16** | **M18 Dashboard** | **90%** | Core | None | Dashboard complete; adding In-App 9:00 AM Pre-Market Intelligence Card (GIFT Nifty & macro cues) |
| **17** | **M35 Charting & Indicators** | **100%** | Core (research) | None | None (25 indicators engine, TradingChart overlays/sub-panes, verified zero look-ahead bias #287, #322) |
| **18** | **M36 Drawing & Templates** | **100%** | Core (research) | None | None (Trendlines, levels, Fibonacci, text notes, rebased symbol comparison, saved layouts in M25 #327) |
| **19** | **M34 Fundamentals Data** | **85%** | Core (research) | None | Point-in-time store, SEC EDGAR ingest, SIC industry done (#284, #367). Indian corporate filings integration |
| **20** | **M4 Optimization & Validation** | **100%** | Required (trust) | None | None (Mean-variance Tasks 1–7 all merged #292, #294, #371–#375; holdout run linking, PSR, DSR/PBO parity) |
| **21** | **M6 Survival Lab** | **100%** | Core | None | None (Survival presets lifecycle, queue reports, scorecard generation #54) |
| **22** | **M16 Reports & Tear-Sheets** | **100%** | Core | None | None (Tear sheets, PDF exports, 5 MiB size limits, drift metrics #257–#269). Adding PMS client tear-sheets |
| **23** | **M37 Watchlists & Screener** | **100%** | Core (research) | None | None (Versioned screen storage, worker jobs, full screener UI, technical & fundamental filters, CSV export #346, #347) |
| **24** | **M38 Company Research** | **100%** | Core (research) | None | None (Profiles, statements, tie-outs, ratios, peers, valuation history, D-2 health scorecard, CSV export #366–#368) |
| **25** | **M32 Untrusted Code Limits** | **100%** | Required | None | None (SSRF guard, unified client, kill switch, compute quotas, spend caps, WASM sandbox runtime, SafeRegex #338–#365) |

---

### Part 2: Quant Analytics & India Launch (Modules 26–50)

| # | Module | Status | Priority | Depends on | Milestone Status & Deliverables |
|:---:|:---|:---:|:---|:---|:---|
| **26** | **M27 Alerts & Notifications** | **95%** | Required | None | Backend complete; adding Navbar Bell Drawer, Floating Toasts, Web Push, and Telegram bot |
| **27** | **M39 Formula Language** | **90%** | Core (research) | None | Grammar spec, parser, indicator built-ins, parity tests, WASM runtime done (#285, #365). Custom indicator UI open |
| **28** | **M40 Visual Builder & Scanner** | **25%** | Core (research) | M39 | Research models in PR #288. Visual rule builder drag-and-drop UI and nightly scanner daemon open |
| **29** | **M41 Market & Formula Alerts** | **75%** | Core (research) | None | Alerts engine with deduplication, rate limits, price alerts, and M27 email/webhook delivery dispatch done (#289, #370). EOD daemon open |
| **30** | **M8 Risk Center** | **100%** | Core | None | None (Execution-risk controls, exposure view, decision replay #249; risk limit warnings & alerts dispatched via M27 #370) |
| **31** | **M9 Paper Trading** | **100%** | Core | None | None (Alpaca paper flow lifecycle verified, owner sign-off recorded `c6ab893`) |
| **32** | **M31 Data Protection** | **100%** | Required (launch) | None | None (Cloud KMS + local keyring, key recovery drill, secrets inventory, encrypted backups & CI restore, log scrubbing #352–#362) |
| **33** | **M33 Legal & Compliance** | **35%** | Required (launch) | None | Retention review, terms, privacy done. Formal counsel statutory review & SEBI 1-Click non-advisory disclaimers |
| **34** | **M7 Regime-Aware Risk** | **100%** | Core | None | None (3-state data-initialized HMM, Statistical Jump Model, regime-conditional VaR, NaN rejection, Monte Carlo kernel #267) |
| **35** | **M11 P&L Attribution** | **100%** | Core | None | None (Two-stage waterfall bridge, fee/borrow/interest decomposition, backtest & paper panels, CSV export #228–#245) |
| **36** | **M10 Backtest-to-Paper Gap** | **100%** | Core | None | None (Paper gap completion #240; workspace daily gap warning digest and alert delivery dispatched via M27 email #370) |
| **37** | **M13 Passport / Digital Twin** | **0%** | Core | M5, M10, M19 | Strategy passport and digital twin run recording (planned for post-core phase) |
| **38** | **M15 Portfolio Lab** | **100%** | Core | None | None (Fixed, equal, inv-vol, risk-parity, mean-variance weights, rebalancing simulator, stored reports, Studio UI #270–#275, #291, #371–#375) |
| **39** | **M42 Portfolios & Baskets** | **70%** | Core (research) | None | Baskets, rebalancing costs, and M7/M4 portfolio risk models complete (#286, #371–#375). Dividend calendar open |
| **40** | **M12 Alpha Workbench** | **95%** | Core | None | Signal evaluation (IC, decay half-life, turnover), signal library with versioning complete (#271, `9fc7740`). M2/M39 sources open |
| **41** | **M14 AI Copilot** | **0%** | Core | M16 | Studio chat assistant reading runs, reports and passports (planned for post-core phase) |
| **42** | **M17 Challenges & Sharing** | **0%** | Core | None | Owner sharing decision recorded: private only for launch. Public sharing & challenges deferred |
| **43** | **M43 Events, Macro & News** | **50%** | Core (India) | None | Research models complete (#279). Unblocked via free FRED API (US yields, crude, DXY) + GIFT Nifty overnight cues |
| **44** | **M44 Advanced Signals** | **40%** | Later | None | Signal evaluation models and pattern detection research complete (#286). Sentiment feed gated after owner thresholds |
| **45** | **M45 Real-time Quotes** | **0%** | Later | DL-2 | International streaming deferred. Indian markets served via Kite/Dhan BYOK broker adapter |
| **46** | **M46 Indian Markets & Routing** | **35%** | Core (India) | None | NSE/BSE tax engine done (#255). Build Zerodha Kite & DhanHQ BYOK adapter with 1-Click execution, F&O Greeks & Options Slippage Engine |
| **47** | **M47 India Monetization & Billing** | **0%** | Required (India) | M19 | Razorpay UPI Autopay, recurring cards, GST invoices, and tier access gating |
| **48** | **M48 Strategy Templates & Cloner** | **20%** | Core (India) | M2, M3 | DSL specs ready. Build 5 Indian market templates (NIFTY Straddle, Iron Condor, VIX spreads, IT/Nasdaq pair, Nifty 500 momentum) and 1-click cloner |
| **49** | **M49 Indian Parquet Data Lake** | **30%** | Required (India) | M1 | spectra-parquet engine ready. Host clean 10-yr 1-min & EOD NSE/BSE cache to eliminate Kite API rate-limits and enable 10M bars/sec backtesting |
| **50** | **M50 Public Overfitting Scorecard** | **40%** | Growth (India) | M4, M26 | Core math (DSR, PBO, MinTRL) 100% verified. Build public /scorecard viral upload page, PineScript/CSV parser, and shareable scorecard cards |

---

## Strategic & Operational Notes

### 1. SEBI Safe Harbor Protocol (Non-Advisory Architecture)
Under SEBI (Research Analysts) Regulations and Algorithmic Trading circulars, third-party platforms offering automated, black-box order execution without manual review face regulatory penalties. SpectraLabs operates strictly as a **non-advisory technology and analytics provider**. All orders require explicit user confirmation via a 1-Click modal on the user's personal broker terminal. No guaranteed return claims or stock tips are ever generated.

### 2. Zero Exchange Royalty & High-Throughput Data Architecture
Commercial NSE/BSE real-time redistribution licenses (DL-3) cost Rs. 15L–50L/year. By implementing the **Bring-Your-Own-Key (BYOK) model** (Zerodha Kite Connect & DhanHQ free APIs), users query live quotes under their personal accounts at zero royalty cost. To bypass Zerodha's strict 3 req/sec historical rate limit, SpectraLabs hosts an in-memory **10-year clean Parquet Data Lake**, executing backtests locally at 10,000,000 bars/sec.

### 3. Unit Economics, Monetization & Breakeven Targets
Domestic recurring billing is powered by **Razorpay UPI Autopay** (GPay, PhonePe, Paytm) and domestic cards with automated GST invoice generation. Pricing is structured across three tiers: **Free Tier** (EOD screener, 5 backtests/day), **Pro Quant** at Rs. 1,199/month (BYOK broker connection, custom formulas, intraday alerts), and **Institutional PMS/RA** at Rs. 7,999/month (Portfolio Lab, factor attribution, client PDF tear-sheets). Fixed monthly server overhead is ~Rs. 30,000; cashflow breakeven requires just **25 Pro subscribers**.

### 4. Zero-CAC Viral Distribution Moat
Customer acquisition via paid digital ads in Indian fintech costs Rs. 1,500–3,000 per user. SpectraLabs bypasses paid marketing via the **Public Backtest Overfitting Scorecard** (`spectralabs.io/scorecard`). Traders, quants, and YouTube finfluencers upload backtest CSVs to verify their strategy against Bailey & López de Prado's Deflated Sharpe Ratio (DSR) and Probability of Backtest Overfitting (PBO), sharing branded scorecard badges on social media.

---

## Phase Release Roadmap

- **Phase 1 — India Launch Core (Q1 2027):** Complete M46 BYOK broker adapter, 1-Click execution, 5 pre-built strategy templates (M48), local Parquet cache (M49), 9 AM pre-market briefing card (M18), and Razorpay UPI Autopay (M47).
- **Phase 2 — Growth & Institutional (Q2 2027):** Launch public Overfitting Scorecard tool (M50), institutional PMS client PDF tear-sheets (M16), nightly EOD formula scanner (M41), and mobile PWA.
- **Phase 3 — Scale & Advanced Quant (Q3 2027):** Strategy Passport digital twin (M13), AI Copilot (M14), multi-tenant enterprise desks, and international data adapters (M45).
