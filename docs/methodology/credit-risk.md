# Institutional Credit Risk Methodology & Assumptions (PR 1)

## Scope
This document specifies the quantitative models, data integrity rules, and limitations implemented in `crates/spectra-risk/src/credit.rs`, `crates/spectra-api/src/credit_risk_api.rs`, and `web/frontend/components/studio/CreditRiskLab.tsx`.

## Core Quantitative Formulas

1. **Exposure at Default (EAD)**
   $$\text{EAD} = \text{Drawn} + \text{CCF} \times \text{Undrawn}$$
   - When an explicit `ead` is provided, it is recorded with `ead_source = "observed_ead"`.
   - Otherwise, `drawn_amount + ccf * undrawn_commitment` is computed (`ead_source = "drawn_plus_ccf_undrawn"`).

2. **12-Month Expected Credit Loss ($\text{ECL}_{12m}$)**
   $$\text{ECL}_{12m} = \text{EAD} \times \text{PD}_{12m} \times \text{LGD}$$

3. **Lifetime Expected Credit Loss ($\text{ECL}_{\text{lifetime}}$)**
   $$\text{ECL}_{\text{lifetime}} = \sum_{t=1}^{\lceil M \rceil} \frac{\text{EAD} \times \text{LGD} \times (\text{PD}_{\text{cum}}(t) - \text{PD}_{\text{cum}}(t-1))}{(1 + r)^t}$$
   - Uses observed `pd_lifetime` (`pd_lifetime_source = "observed"`) when supplied.
   - Otherwise derives cumulative PD via constant annual hazard rate $\text{PD}_{\text{cum}}(t) = 1 - (1 - \text{PD}_{12m})^t$ (`pd_lifetime_source = "hazard_model"`).
   - Active IFRS 9 / CECL stage selection: Stage 1 uses $\text{ECL}_{12m}$; Stage 2 and Stage 3 use $\text{ECL}_{\text{lifetime}}$.

4. **Unexpected Loss (UL) & Vasicek Credit VaR**
   - Standalone analytical standard deviation: $\text{UL}_{\text{standalone}} = \text{EAD} \times \text{LGD} \times \sqrt{\text{PD}(1 - \text{PD})}$.
   - Single-factor Gaussian copula (Vasicek / Basel IRB ASRF) conditional PD at confidence $\alpha$:
     $$\text{PD}_{\text{cond}}(\alpha) = \Phi\!\left(\frac{\Phi^{-1}(\text{PD}) + \sqrt{R}\,\Phi^{-1}(\alpha)}{\sqrt{1 - R}}\right)$$
     where Basel corporate asset correlation $R(\text{PD}) \in [0.12, 0.24]$ is:
     $$R(\text{PD}) = 0.12 \frac{1 - e^{-50 \cdot \text{PD}}}{1 - e^{-50}} + 0.24 \left(1 - \frac{1 - e^{-50 \cdot \text{PD}}}{1 - e^{-50}}\right)$$
   - $\text{CreditVaR}(\alpha) = \text{EAD} \times \text{LGD} \times \text{PD}_{\text{cond}}(\alpha)$ and $\text{UL}_{\text{Vasicek}} = \text{CreditVaR}(\alpha) - \text{ECL}_{12m}$.

5. **Concentration & Rating Migration**
   - Herfindahl-Hirschman Index: $\text{HHI} = \sum_i s_i^2$ across borrower, sector, and geographic EAD shares.
   - Multi-year rating migration: $T^{\text{horizon}}$ via binary matrix exponentiation on an 8×8 row-stochastic transition matrix (`AAA` through `D`).

## Data Integrity & Limitations
- Facilities missing valid `ead` (or `drawn`/`undrawn`/`ccf`), `pd_12m`, or `lgd` are never populated with arbitrary defaults; they are isolated in `incomplete_facilities` and excluded from portfolio totals.
- Illustrative sample datasets returned by `GET /api/v1/risk/credit/sample` are explicitly tagged `data_origin: "illustrative_sample"`.
- Vasicek ASRF assumes an infinitely granular portfolio; single-name concentration is monitored separately via Borrower HHI.
