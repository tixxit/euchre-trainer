/** Figures measured by `scripts/facts.ts` and quoted in the strategy guide. */
import type { Rules } from '../engine/rules';
import json from './facts.json';

/** Average results of ordering up with a given number of trump: alone if the rules demand it, otherwise with a partner. */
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

/** All figures measured under one set of rules. */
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

/** Figures for each set of rules measured. */
export interface FactSets {
  /** Plain stick-the-dealer rules. */
  baseline: Facts;
  /** The same, but ordering up your partner means going alone. */
  canadian: Facts;
}

const sets = json as unknown as FactSets;

/** The measured figures that fit the rules best: only the Canadian loner rule is told apart. */
export function factsFor(rules: Rules): Facts {
  return rules.canadianLoner ? sets.canadian : sets.baseline;
}
