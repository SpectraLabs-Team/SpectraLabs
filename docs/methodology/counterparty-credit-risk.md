# Counterparty Credit Risk (CCR) Methodology & Assumptions (PR 2)

## Scope
This document specifies the quantitative counterparty exposure models, collateral/netting rules, and limitations implemented in `crates/spectra-risk/src/counterparty.rs`, `crates/spectra-api/src/counterparty_risk_api.rs`, and `web/frontend/components/studio/CounterpartyRiskLab.tsx`.

## Core Quantitative Formulas

1. **Current Exposure (CE) & Replacement Cost (RC)**
   - Gross Current Exposure: $\sum_i \max(V_i, 0)$
   - Netted Current Exposure (ISDA Master Agreement): $\max\!\left(\sum_{i \in \text{NS}} V_i, 0\right)$
   - Replacement Cost: $\text{RC} = \max(\text{Net\_MtM} - \text{Collateral}_{\text{eff}}, 0)$

2. **Future Exposure Profile Simulation**
   - Across time buckets $t \in [0, T]$, each trade's MtM is diffused with a mean-reverting Brownian-bridge volatility factor $\sigma_{\text{trade}}(t) = \text{Notional} \cdot \sigma_{\text{ann}} \cdot \sqrt{t(1 - 0.5 t / M)}$.
   - **Expected Exposure**: $\text{EE}(t) = \mathbb{E}[\max(V_{\text{coll}}(t), 0)]$
   - **Effective EE**: $\text{EffEE}(t) = \max_{s \le t} \text{EE}(s)$
   - **Potential Future Exposure**: $\text{PFE}_\alpha(t) = \text{Quantile}_\alpha(\max(V_{\text{coll}}(t), 0))$
   - **Expected Positive Exposure (EPE)**: $\text{EPE} = \frac{1}{T}\int_0^T \text{EE}(t)\,dt$
   - **Expected Negative Exposure (ENE)**: $\text{ENE}(t) = \mathbb{E}[\min(V_{\text{net}}(t), 0)]$

3. **Wrong-Way Risk (WWR)**
   - For positive correlation $\rho$ between counterparty credit deterioration and portfolio exposure, EPE is adjusted via $\text{EPE}_{\text{WWR}} = \text{EPE} \cdot (1 + 0.45\,\rho\,\Phi^{-1}(0.95))$.

## Data Integrity & Limitations
- Trades missing `notional`, `mtm`, `annualized_volatility`, or `maturity_years` are isolated in `incomplete_trades` and excluded from simulation.
- Illustrative OTC sample data is explicitly tagged `data_origin: "illustrative_sample"`.
