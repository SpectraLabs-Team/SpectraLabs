# Credit Spread Risk Methodology & Assumptions (PR 3)

## Scope
This document specifies the quantitative credit spread models, sensitivity formulas, and non-double-counting boundaries implemented in `crates/spectra-risk/src/credit_spread.rs`, `crates/spectra-api/src/credit_spread_api.rs`, and `web/frontend/components/studio/CreditSpreadRiskLab.tsx`.

## Core Quantitative Formulas

1. **Spread Duration & CS01**
   $$\text{CS01}_i = \text{Market\_Value}_i \times D_{\text{spread},i} \times 0.0001$$
   - Uses observed `spread_duration` (`spread_duration_source = "observed"`) when supplied, or a par-bond maturity proxy `0.85 * maturity_years` (`spread_duration_source = "maturity_proxy"`).

2. **Convexity-Adjusted Mark-to-Market Impact**
   $$\Delta V_i(\Delta s) = -\text{CS01}_i \cdot \Delta s_{\text{bps}} + \frac{1}{2} C_i \cdot \text{MV}_i \cdot (\Delta s_{\text{dec}})^2$$

3. **Credit Spread VaR & CVaR**
   - When aligned historical OAS series ($\ge 10$ observations) are available, portfolio daily spread P&L $\sum_i \text{CS01}_i \Delta s_{i,t}$ is simulated empirically and scaled by $\sqrt{h}$ (`var_method = "historical_simulation"`).
   - Otherwise, a parametric OAS volatility estimate is used (`var_method = "parametric_oas_vol"`).

4. **Non-Double-Counting Boundary**
   - **PR 1 (Credit Risk)** measures loan/facility jump-to-default losses (EAD, ECL, Vasicek UL).
   - **PR 2 (Counterparty Credit Risk)** measures OTC derivative replacement and future netting-set exposure (RC, EPE, PFE).
   - **PR 3 (Credit Spread Risk)** measures mark-to-market bond OAS sensitivity (CS01, Spread VaR/CVaR).
   - `GET /api/v1/risk/unified-overview` reports all three orthogonal risk buckets side-by-side without summing overlapping exposures.

## Data Integrity & Limitations
- Instruments missing `market_value`, `current_oas_bps`, or both `spread_duration` and `maturity_years` are isolated in `incomplete_positions` and excluded from totals.
- Illustrative fixed-income sample data is explicitly tagged `data_origin: "illustrative_sample"`.
