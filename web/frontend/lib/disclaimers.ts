/**
 * Disclaimer library (interim wording).
 *
 * One place for the past-results and no-advice wording shown next to analysis. These texts can be
 * replaced with wording approved by outside counsel; until then each entry is marked
 * `counselApproved: false`. Modules read their wording from here, never inline, so the approved
 * text lands everywhere at once.
 */

export type DisclaimerId =
  | 'company_scorecard'
  | 'backtest_hypothetical'
  | 'risk_simulation'
  | 'paper_trading'
  | 'portfolio_analytics';

export interface Disclaimer {
  /** Where it is shown. */
  id: DisclaimerId;
  /** Short mode badge so users always distinguish simulated/model output from live execution. */
  label: string;
  text: string;
  /** False until counsel signs off the wording. */
  counselApproved: boolean;
  /** Who set this wording, and when. */
  source: string;
}

export const DISCLAIMERS: Record<DisclaimerId, Disclaimer> = {
  company_scorecard: {
    id: 'company_scorecard',
    label: 'Fundamental Scorecard',
    text:
      'These results apply fixed rules to figures the company reported in past filings. Past results do not guarantee future results. This is not investment advice or a recommendation to buy or sell.',
    counselApproved: false,
    source: 'Interim wording chosen by the owner on 17 Nov 2026, pending counsel review.',
  },
  backtest_hypothetical: {
    id: 'backtest_hypothetical',
    label: 'Simulated Backtest',
    text:
      'Hypothetical backtest results are simulated on historical data with modeled costs and do not represent live trading. Past or simulated performance does not guarantee future results and is not investment advice.',
    counselApproved: false,
    source: 'Interim wording added on 16 Dec 2026, pending counsel review.',
  },
  risk_simulation: {
    id: 'risk_simulation',
    label: 'Model Risk Estimate',
    text:
      'VaR, CVaR, regime, and stress figures are statistical model estimates based on historical return assumptions and finite Monte Carlo paths. Actual tail losses may exceed model estimates. Not investment advice.',
    counselApproved: false,
    source: 'Interim wording added on 16 Dec 2026, pending counsel review.',
  },
  paper_trading: {
    id: 'paper_trading',
    label: 'Simulated Paper Execution',
    text:
      'Orders in Paper Lab execute against a simulated paper book or broker paper sandbox, not real capital. Paper fills do not reflect live market impact, partial liquidity, or real-money risk. Not investment advice.',
    counselApproved: false,
    source: 'Interim wording added on 16 Dec 2026, pending counsel review.',
  },
  portfolio_analytics: {
    id: 'portfolio_analytics',
    label: 'Analytical Model Output',
    text:
      'Portfolio weights, risk-parity allocations, and projected cash flows are quantitative research outputs only, not personalized investment, tax, or legal advice.',
    counselApproved: false,
    source: 'Interim wording added on 16 Dec 2026, pending counsel review.',
  },
};

export const disclaimer = (id: DisclaimerId): Disclaimer => DISCLAIMERS[id];
