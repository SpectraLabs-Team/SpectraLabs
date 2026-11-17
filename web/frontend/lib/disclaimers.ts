/**
 * Disclaimer library (M33 Task 8, interim).
 *
 * One place for the past-results and no-advice wording shown next to analysis. M33 will replace
 * these texts with wording approved by outside counsel; until then each entry is marked
 * `counselApproved: false`. Modules read their wording from here, never inline, so the approved
 * text lands everywhere at once.
 */

export interface Disclaimer {
  /** Where it is shown. */
  id: 'company_scorecard';
  text: string;
  /** False until counsel signs off the wording (M33 Decision 3). */
  counselApproved: boolean;
  /** Who set this wording, and when. */
  source: string;
}

export const DISCLAIMERS: Record<Disclaimer['id'], Disclaimer> = {
  company_scorecard: {
    id: 'company_scorecard',
    text:
      'These results apply fixed rules to figures the company reported in past filings. Past results do not guarantee future results. This is not investment advice or a recommendation to buy or sell.',
    counselApproved: false,
    source: 'Interim wording chosen by the owner on 17 Nov 2026, pending M33 counsel review.',
  },
};

export const disclaimer = (id: Disclaimer['id']): Disclaimer => DISCLAIMERS[id];
