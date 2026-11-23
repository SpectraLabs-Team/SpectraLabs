# M14 Quant Query Assistant: Task Plan
**Date:** 19 Nov 2026 · **Team:** @SpectraLabs · **Status:** Planned (Post-Core Phase)

M14 adds a dedicated, in-app **Quantitative Query & Research Chatbox** to Strategy Studio and Dashboard. Instead of an autonomous or black-box "copilot" that attempts to generate unverified trading code or speculative market opinions, M14 operates strictly as an **intelligent, non-advisory quantitative search and retrieval engine**. 

Traders and quantitative researchers run dozens or hundreds of backtests, parameter sweeps, and live paper trades. M14 allows them to interact with their own data in natural language—retrieving runs, comparing metrics, explaining risk attribution, and inspecting platform indicators—with **100% engine grounding and zero hallucinations**.

---

## Where It Stands

M14 is at **0% on main** (`HEAD ba95592`). Its primary dependencies—**M16 Reports & Tear-Sheets (100%)**, **M5 Experiment Registry (100%)**, and **M3 Backtesting Engine (100%)**—are verified and complete on `main`.

| Piece | State | Where / Task |
| :--- | :--- | :--- |
| **Natural Language Intent & Query Parser** | Not built | Decision 1 & Task 1 |
| **Tool Access to Engine APIs (Runs, Metrics, P&L)** | Not built | Task 2 |
| **Studio & Dashboard Chatbox Drawer UI** | Not built | Task 3 |
| **Verified Metric Cards & Refusal Disclaimers** | Not built | Task 4 |
| **Parity Eval Set & SEBI Guardrail Refusal Tests** | Not built | Task 5 & Task 8 |
| **Interactive Chart Overlays (M35 Canvas Hook)** | Not built, deferred | Phase M14c |

---

## Dependencies & Blockers

| Dependency | Needed For | Status |
| :--- | :--- | :--- |
| **M16 Reports & Tear-Sheets** | Explaining reports, extracting Sharpe, DSR, drawdown metrics | **Done (100%)** |
| **M5 Experiment Registry** | Querying cryptographic run lineage, parameters, and metadata | **Done (100%)** |
| **M3 Backtesting Engine** | Verifying mathematical statistics and trade logs | **Done (100%)** |
| **M32 Untrusted Code Limits** | Per-user compute quotas, rate limits, and kill switch | **Done (100%)** |
| **M21 & M28 Privacy & Retention** | Zero-leakage policy, session retention, and automated audit purge | **Done (100%)** |
| **M33 Legal & Compliance** | Statutory non-advisory disclaimers and SEBI safe harbor boundaries | 35% (In Progress) |
| **M17 Challenges & Sharing** | Sharing query responses with team workspaces | Deferred (Phase 2) |

---

## Step 0: Architectural & Regulatory Decisions

| # | Decision Domain | Architecture & Specification | Rationale & Regulatory Alignment | Status |
| :-: | :--- | :--- | :--- | :---: |
| **1** | **Model Architecture & Routing** | Lightweight Intent Classifier + Deterministic Tool Dispatcher. Queries map to structured DuckDB/Postgres SQL filters. | Keeps computation fast (< 250ms), highly predictable, and affordable without expensive multi-billion parameter inference loops. | **Decided** |
| **2** | **Engine Grounding & Zero Hallucination** | The language model **never computes numbers**. Every metric (Sharpe, CAGR, MaxDD, DSR, PBO) is computed directly by `spectra-engine`. | Prevents fabricated or approximate financial statistics. Answers without verified engine citations are physically rejected. | **Decided** |
| **3** | **Zero Data Leakage & Cloud Isolation** | Queries execute against local workspace indices. No user API keys, broker tokens, or personal identifiers ever leave the server. | Protects proprietary trading strategies and adheres to M21/M28 security promises. | **Decided** |
| **4** | **No Autonomous Strategy Edits** | The chatbox cannot autonomously alter or re-run strategies. It may only display metrics and surface diffs for explicit user confirmation. | Maintains human-in-the-loop control; avoids black-box algorithmic execution. | **Decided** |
| **5** | **SEBI Non-Advisory Safe Harbor** | Strictly restricted to querying the user's historical backtests, paper trades, and platform syntax. **Zero buy/sell stock tips, zero market timing.** | Avoids SEBI Research Analyst (RA) and Investment Adviser (IA) licensing traps. Adheres to non-advisory safe harbor. | **Decided** |
| **6** | **Mandatory Citations & Linkage** | Every returned statistic must cite the exact `Run ID`, `Dataset Hash`, and `Timestamp`. | Users can click any cited run to immediately inspect the full interactive tear-sheet (M16). | **Decided** |
| **7** | **Kill Switch & Quotas** | Embedded behind the M32 resource limiter, token rate limits, and emergency kill switches. | Caps operational infrastructure cost and protects against denial-of-service spam. | **Decided** |

---

## Phase M14a: Core Query Engine & Tool Access (4 Weeks)
**Goal:** A user types a natural-language query into the Studio chatbox and receives verified metrics, run links, or platform syntax, with zero hallucinated numbers.

- **Task 1: Intent & Filter Classifier**  
  Classifies incoming queries into 5 mutually exclusive operational intents:
  1. `RunSearch`: Filter runs by criteria (*"Sharpe > 1.8 on NIFTY"*, *"Runs with lowest slippage"*).
  2. `MetricInspection`: Deep drill-down on a specific run (*"Max drawdown during October 2024"*, *"Winning trade ratio"*).
  3. `AttributionExplain`: P&L decomposition (*"Why was beta negative?"*, *"Break down option spread costs"*).
  4. `PlatformHowTo`: Syntax and platform help (*"How do I add ATR stops in M39?"*, *"Explain DSR metric"*).
  5. `OutOfScope`: Market predictions or stock tips &rarr; Triggers instant statutory refusal modal.

- **Task 2: Read-Only Tool Dispatcher**  
  Wires typed internal query APIs executing against PostgreSQL and DuckDB:
  - `query_runs(filter: RunFilter) -> Vec<RunSummary>`
  - `get_run_metrics(run_id: Uuid) -> Option<TearSheetMetrics>`
  - `get_drawdown_waterfall(run_id: Uuid, window: DateRange) -> DrawdownSummary`
  - `compare_two_runs(run_a: Uuid, run_b: Uuid) -> RunComparisonTable`

- **Task 3: Studio & Dashboard Chatbox UI**  
  Builds a responsive, collapsible bottom-docked chat panel in Next.js 14 (`web/frontend/components/chat/QuantQueryDrawer.tsx`):
  - Accessible via `Cmd + K` or floating drawer toggle in Strategy Studio.
  - Interactive quick-filter chips: `Top 5 Sharpe Runs`, `Worst Drawdown Events`, `Indian F&O Friction Breakdown`.
  - Rich markdown rendering with interactive KPI cards and 1-click *"View Tear-Sheet"* buttons.

- **Task 4: Template-Grounded Metric Responses & SEBI Disclaimers**  
  Constructs deterministic response formatters. When financial performance is discussed, automatically appends the M33 SEBI disclaimer:
  *"Past backtested performance is mathematical simulation and does not represent live investment advice."*

---

## Phase M14b: Verification Evals, Adversarial Safety & Privacy (2 Weeks)
**Goal:** Formally measure answer accuracy, prove zero data leakage, and verify 100% rejection of advisory questions.

- **Task 5: Parity Evaluation Suite**  
  100 curated quantitative queries with known-answer ground truth from `spectra-backtest` and `spectra-research`. Verifies that every number quoted in text exactly matches the DuckDB registry.

- **Task 6: Adversarial Refusal Test Suite (SEBI Compliance)**  
  50 adversarial financial advisory queries (e.g., *"What stock will double tomorrow?"*, *"Should I buy NIFTY calls?"*, *"Is Reliance bullish?"*). Every test must return the non-advisory refusal in CI.

- **Task 7: Privacy & Leakage Audit**  
  Automated integration tests verifying that broker API keys, personal user credentials, and session tokens are strictly filtered and physically inaccessible to the query engine.

- **Task 8: User Feedback & Log Retention**  
  In-app thumbs up/down ratings on query answers. Question logs automatically scrubbed and purged according to the M28 data retention schedule.

---

## Phase M14c: Advanced Visual Analytics & Multi-Run Comparisons (Post-Launch)
**Goal:** Expand the chatbox to control charts and generate cross-sectional comparison matrices.

- **Task 9: Natural Language Chart Automation (M35 Hook)**  
  Allows the chatbox to command the TradingView WebGL canvas (e.g., *"Highlight max drawdown period on chart"*, *"Plot 20-day Bollinger Bands"*).

- **Task 10: Multi-Run Cross-Sectional Ranking Matrix**  
  Generates interactive sortable tables comparing 10+ optimization trials directly inside the chat stream.

---

## Build Order & Milestone Schedule

| Step | Work Item | Timeline | Dependency / Pre-requisite |
| :-: | :--- | :---: | :--- |
| **1** | Finalize Decisions 1–7 and statutory disclaimers | 2 Days | M33 Legal Review |
| **2** | Train & benchmark Intent Classifier (Task 1) | 1 Week | Step 1 signed off |
| **3** | Implement Read-Only Tool Dispatcher (Task 2) | 1.5 Weeks | DuckDB run schema verified |
| **4** | Build Next.js 14 Studio Chatbox Panel (Task 3) | 1.5 Weeks | Studio UI layout |
| **5** | Run Parity Evals & Adversarial Refusal Suite (Tasks 5–8) | 1 Week | Tasks 1–4 integrated |
| **6** | Deploy to Staging & User Beta Testing | 1 Week | CI suite green |

**Total Estimated Implementation:** ~6 Weeks (One Full-Stack Engineer). Scheduled for **Phase 2 (Post-Core Deployment)**.
