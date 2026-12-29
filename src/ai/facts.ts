/** Figures measured by `scripts/facts.ts` and quoted in the strategy guide. */
import json from './facts.json';

/** Average results of ordering up with a given number of trump. */
export interface CallFact {
  hands: number;
  call: number;
  pass: number;
  euchred: number;
}

/** Average results of a trump holding played alone and with a partner. */
export interface LoneFact {
  holding: string;
  hands: number;
  sweep: number;
  alone: number;
  partner: number;
}

/** All measured figures, for the default rules. */
export interface Facts {
  /** First-round order-ups, by position (0 = left of dealer) and number of trump. */
  callByTrump: CallFact[][];
  /** Share of hands called from each position in round one, then round two. */
  callers: number[];
  /** The dealer's strong holdings, alone and with a partner. */
  lone: LoneFact[];
  euchred: number;
  swept: number;
  alone: number;
  /** Share of hands on which the dealer's team scores. */
  dealerScores: number;
}

/** The measured figures. */
export const facts = json as unknown as Facts;
