# M48 Strategy Templates and Cloner: task plan

19 Nov 2026 · @SpectraLabs

M48 builds on Strategy Studio (M2), the strategy versioning API (`crates/spectra-api/src/strategies_api.rs`), the quantitative DSL parser and AST evaluator (`crates/spectra-engine/src/dsl/`), and the backtesting engine (M3). It introduces 5 production-grade, battle-tested Indian market algorithmic strategy templates, an out-of-the-box Strategy Cloner workflow, and the SEBI mandatory parameter customization gate. Templates are published as open academic and research baselines, eliminating the cold-start barrier for quantitative traders while maintaining strict non-advisory regulatory safe harbor. It sits in Phase E5 of the Indian launch roadmap, alongside M46 and M50.

## Where it stands

M48 is at 20% on main (`HEAD 29e8666`). The underlying strategy storage engine, versioning schema, Monaco code editor, DSL parser/evaluator, and backtest runner are 100% complete and verified on main. The template catalog data model, cloner API endpoints, template library browser UI, and the 5 specific Indian F&O strategy template implementations were not found on main.

| Piece | State | Where |
| :--- | :--- | :--- |
| Strategy persistence and versions | Done | `crates/spectra-api/src/strategies_api.rs`, migration `20261021000001_strategies.sql` |
| DSL lexer, parser, and AST evaluator | Done | `crates/spectra-engine/src/dsl/` |
| Backtest execution and order queue | Done | `crates/spectra-engine/src/backtest.rs` |
| Strategy Studio Monaco screen | Exists | `web/frontend/components/studio/StrategyStudio.tsx` |
| Template catalog data model & migration | Not built | `crates/spectra-db/src/strategy_templates.rs` |
| The 5 Indian F&O Strategy Templates | Not built | `crates/spectra-engine/src/templates/` |
| Cloner API endpoints (`/api/v1/strategy-templates`) | Not built | `crates/spectra-api/src/strategy_templates_api.rs` |
| Template Gallery & Clone Modal UI | Not built | `web/frontend/components/studio/TemplateGalleryModal.tsx` |
| Parameter schema & visual slider panel | Not built | `web/frontend/components/studio/ParameterSliderPanel.tsx` |
| Mandatory parameter customization gate (SEBI) | Not built | Backend validation hook on execution arming |

## Dependencies and blockers

| Dependency | Needed for | Status |
| :--- | :--- | :--- |
| M2 Strategy Studio | The Monaco editor, strategy creation, and versioning | Done (100%) |
| M3 Backtesting Engine | Multi-asset bar runner, order queue, and metrics | Done (100%) |
| M46 Indian Markets & Costs | NIFTY/BANKNIFTY lot sizes, weekly expiries, and 0.1% STT tax engine | Check tracker (35%) |
| M32 Untrusted Code Limits | WASM runtime and CPU cycle fuel limits for custom DSL | Done (100%) |
| M33 Disclaimers | Academic baseline wording and non-advisory disclaimers | Gate under M33 (35%) |
| M50 Strategy X-Ray | 1-Click link to audit cloned strategy overfitting | Check tracker (40%) |

## Step 0: decisions

| # | Decision | Recommendation | Why |
| :-: | :--- | :--- | :--- |
| 1 | Template classification & legal status | Designated as "Open Academic & Community Research Baselines" with M33 disclaimer | Avoids unregistered investment adviser (SEBI IA/RA) liability |
| 2 | Mandatory Parameter Customization Rule | Users must modify at least one baseline parameter (e.g., stop loss %, strike offset, lookback) before arming live execution | Proves sole client algorithmic authorship under SEBI guidelines |
| 3 | Template immutability & storage | System templates stored in a dedicated seed table with immutable UUIDs and read-only access | Guarantees version lineage across clones |
| 4 | The 5 Core Indian Templates | (1) NIFTY 9:20 AM Short Straddle; (2) Weekly Expiry Iron Condor; (3) India VIX Mean-Reversion Spreads; (4) Nifty IT vs. US Nasdaq Beta-Neutral Pair; (5) Nifty 500 Momentum + 200 EMA Filter | Matches Indian market liquidity and structural trading volume |
| 5 | Clone workflow | "Clone Strategy" duplicates the template's code and parameters into the user's private workspace as a new Strategy Version 1 | Prevents accidental mutation of system baselines |
| 6 | Benchmark metrics on template cards | Display verified pre-calculated 3-year performance metrics (CAGR, MaxDD, Sharpe, DSR) from clean historical NSE data | Sets realistic expectations and showcases platform rigor |
| 7 | Wording | Zero "guaranteed returns", "90% win-rate", or "buy/sell signals" phrasing. All templates use neutral terms ("Entry Condition", "Exit Rule", "Risk Envelope") | Strictly complies with SEBI technology provider regulations |

Before Step 1: read `StrategyStudio.tsx` and `strategies_api.rs` and record how strategies are loaded and edited, so the cloner integrates seamlessly into the existing workflow.

Decision 8, parameter schema & slider controls: Each template defines a typed JSON schema (`min`, `max`, `default`, `step`, `unit`) enabling non-coding traders to adjust parameters via UI sliders without syntax errors.

Decision 9, lot size and strike grid alignment: All options templates automatically snap order quantities to NSE lot sizes (NIFTY 25, BANKNIFTY 15) and strike intervals (50 / 100 pts) based on the latest contract master.

Decision 10, backtest-to-scorecard bridge: Every backtest run of a cloned template includes a 1-click button to launch M50 Strategy X-Ray, letting users inspect their true net return after STT and overfitting probability.

## Phase M48a: The 5 Indian strategy templates and registry

Goal: author and verify 5 production-grade Indian market templates in DSL/Rust with typed parameter schemas. Estimate: 2.5 weeks.

- [ ] **Task 1. Template data model & database migration.** Creates `strategy_templates` table with fields for `id`, `slug`, `name`, `category`, `description`, `code`, `default_params`, `parameter_schema`, `benchmark_metrics`, and `tags`. Done when system seed migration populates the database and survives rollback drills.
- [ ] **Task 2. Template 1: NIFTY 9:20 AM Short Straddle.** Implements intraday straddle: enters ATM CE and PE sell at 9:20 AM, sets individual 25% stop-loss per leg with trailing trigger, and squares off at 15:15 PM. Done when a backtest on 2024 NSE data executes with valid exit fills and cost deductions.
- [ ] **Task 2b. Template 2: Weekly Expiry Iron Condor.** Delta-neutral defined-risk options structure: sells 20-delta Call and Put, buys 5-delta protective wings, and optimizes margin benefit. Done when multi-leg execution verifies negative delta sensitivity and bounded max loss in `spectra-engine`.
- [ ] **Task 2c. Template 3: India VIX Mean-Reversion Spreads.** Volatility regime strategy: detects India VIX spikes above 20, enters OTM credit spreads, and exits as volatility mean-reverts. Done when regime trigger fires only in elevated VIX regimes verified by M7.
- [ ] **Task 3. Template 4: Nifty IT vs. US Nasdaq Beta-Neutral Pair.** Cross-market statistical arbitrage: tests Engle-Granger cointegration between Nifty IT index and overnight Nasdaq-100 cues, trading z-score spread divergence. Done when hedge ratio dynamically updates and pairs trade executes without cash overdraft.
- [ ] **Task 3b. Template 5: Nifty 500 Momentum + 200 EMA Filter.** Multi-asset trend-following rotation: ranks Nifty 500 equities by 6-month momentum, filters by 200-day EMA trend, and rebalances monthly into top 20 symbols. Done when universe filter selects correct constituents across monthly rebalances.
- [ ] **Task 4. Template validation and benchmark harness.** Automated tests in `crates/spectra-backtest` running each of the 5 templates against historical fixtures. Done when all 5 templates execute in under 2.0 seconds and return valid metrics with zero NaN values.

Done when: all 5 templates execute against historical data fixtures, produce verified equity curves, and pass automated CI sanity checks.

## Phase M48b: Cloner API and Strategy Studio UI

Goal: a user browses the template library, previews parameters, and clones a template into their workspace with one click. Estimate: 2 weeks.

- [ ] **Task 5. Template catalog and cloner API.** Endpoints `GET /api/v1/strategy-templates` (lists available templates with category filters) and `POST /api/v1/strategy-templates/{id}/clone` (creates a new strategy in the user's workspace with `origin_template_id`). Done when cloning a template creates a valid Strategy Version 1 in the caller's workspace.
- [ ] **Task 5b. Workspace isolation & read-only protection.** System templates are immutable and cannot be edited, overwritten, or deleted by any tenant. Done when an authenticated user attempting a PUT/DELETE on a system template receives a 403 Forbidden.
- [ ] **Task 6. Template Gallery modal & drawer.** Responsive UI modal in Strategy Studio (`web/frontend/components/studio/TemplateGalleryModal.tsx`) featuring category tabs (`Intraday F&O`, `Positional Options`, `Statistical Arbitrage`, `Equity Momentum`), search, and preview cards. Done when opening the gallery displays all 5 templates with tags and descriptions.
- [ ] **Task 6b. Benchmark metrics display.** Each template card displays pre-calculated benchmark metrics: 3-Year CAGR, Max Drawdown, Sharpe Ratio, and Overfitting Grade. Done when cards render verified metrics with date range clearly stated.
- [ ] **Task 7. Interactive Parameter Slider Panel.** Renders UI slider and input controls in Strategy Studio based on the template's `parameter_schema`. Done when adjusting a slider updates the strategy parameter state without requiring manual code edits.
- [ ] **Task 7b. "Clone to Studio" 1-click action.** Clicking "Clone" on a card copies the strategy, closes the modal, populates the Monaco editor, and highlights the "Run Backtest" button. Done when a user clicks clone and can run a backtest in under 3 seconds.

Done when: a user can browse templates in Studio, clone any of the 5 strategies into their workspace, adjust parameters via sliders, and run a backtest.

## Phase M48c: SEBI Safe Harbor gates and compliance checks

Goal: enforce the mandatory customization rule, review all wording for regulatory safety, and ensure multi-tenant security. Estimate: 1.5 weeks.

- [ ] **Task 8. Mandatory Parameter Customization Gate.** Order arming validator checks whether the strategy's active parameters are identical to the baseline system defaults. If unchanged, the execution modal prevents arming and prompts: *"SEBI Compliance: Customize at least one parameter (e.g. Stop Loss % or Strike Offset) before live arming."* Done when an unedited template cannot be armed for execution and an edited clone succeeds.
- [ ] **Task 8b. Parameter mutation audit trail.** The system logs which parameters were modified by the user, providing an immutable audit record of client algorithmic authorship. Done when the execution payload records the parameter diff against the system baseline.
- [ ] **Task 9. Non-advisory wording review.** Exhaustive review of all template titles, descriptions, code comments, and UI text to ensure zero promissory or advisory wording (Decision 7). Done when the review finds zero instances of "guaranteed", "buy signal", "target profit", or "recommended trade".
- [ ] **Task 9b. Statutory disclaimer modal.** Every template clone action and backtest view displays the M33 statutory notice: *"Strategy templates are open academic and research baselines provided for quantitative modeling purposes only. SpectraLabs does not provide investment advice."* Done when the disclaimer appears on all template touchpoints.
- [ ] **Task 10. Multi-tenant access and security tests.** Automated CI integration tests verifying that Workspace A cannot access Workspace B's cloned strategies, and non-admin users cannot alter system templates. Done when access control tests pass in CI.

Done when: the mandatory customization gate is strictly enforced, non-advisory disclaimers are verified, and multi-tenant security tests pass.

## Build order and estimates

| Step | Work | Estimate | Starts after |
| :-: | :--- | :--- | :--- |
| 1 | Decisions 1 to 10 confirmed | half a day | M46 cost model in progress |
| 2 | Phase M48a, tasks 1 to 4, including 2b, 2c, 3b | 2.5 weeks | Step 1; M2 & M3 engine verified |
| 3 | Phase M48b, tasks 5 to 7, including 5b, 6b, 7b | 2 weeks | Step 2; StrategyStudio screen |
| 4 | Phase M48c, tasks 8 to 10, including 8b, 9b | 1.5 weeks | Step 3; M33 disclaimer gate |

Estimates are for one developer and are to confirm after Step 2. The market research plan puts M48 in Phase E5, alongside M46 and M50.
