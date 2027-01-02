/**
 * Chance of winning a game of Trump from any score, from how hands tend to
 * end. It depends on who picks next, because the picker keeps the job by winning.
 */
import type { Scores } from '../engine/game';
import facts from './facts.json';
import { teamOf, type Seat, type Team } from './hand';
import type { TrumpRules } from './rules';

/** How often hands end each way with sound play all round, as shares of all hands. */
export interface HandRates {
  /** The picker's side wins. */
  pickerWins: number;
  /** The picker's side takes the first seven tricks. */
  pickerStraight: number;
  /** The picker's side takes all thirteen, when it plays on. */
  pickerAll: number;
  /** The same two for the other side. */
  othersStraight: number;
  othersAll: number;
}

/** Measured rates, from `npm run trump-facts`. */
export const HAND_RATES: HandRates = facts.rates;

/** One way a hand can end for a side: the points it scores and how often. */
interface Outcome {
  points: number;
  chance: number;
}

/** Splits a side's wins by the points they score under the rules. */
function outcomes(rules: TrumpRules, wins: number, straight: number, all: number): Outcome[] {
  const thirteen = rules.allThirteen ? all : 0;
  const seven = rules.sevenStraight ? straight - thirteen : 0;
  return [
    { points: 3, chance: thirteen },
    { points: 2, chance: seven },
    { points: 1, chance: wins - seven - thirteen },
  ];
}

/** Winning chances at every score for one rule set. */
export class TrumpWinTable {
  /** `picking[a][b]`: chance for a team on `a` points against `b`, about to pick. */
  private readonly picking: number[][];
  readonly target: number;

  constructor(rules: TrumpRules, rates: HandRates = HAND_RATES) {
    const n = rules.target;
    this.target = n;
    this.picking = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    const ours = outcomes(rules, rates.pickerWins, rates.pickerStraight, rates.pickerAll);
    const theirs = outcomes(rules, 1 - rates.pickerWins, rates.othersStraight, rates.othersAll);
    // Every hand scores, so work back from the highest combined scores.
    for (let total = 2 * n - 2; total >= 0; total--) {
      for (let a = Math.max(0, total - n + 1); a <= Math.min(n - 1, total); a++) {
        const b = total - a;
        this.picking[a][b] =
          ours.reduce((sum, o) => sum + o.chance * this.whenPicking(a + o.points, b), 0) +
          theirs.reduce((sum, o) => sum + o.chance * (1 - this.whenPicking(b + o.points, a)), 0);
      }
    }
  }

  /** Chance for a team on `us` points when it picks trump for the next hand. */
  whenPicking(us: number, them: number): number {
    if (us >= this.target) return 1;
    if (them >= this.target) return 0;
    return this.picking[us][them];
  }

  /** Chance that `team` wins from these scores with `picker` about to pick. */
  chance(team: Team, scores: Scores, picker: Seat): number {
    const us = scores[team];
    const them = scores[1 - team];
    return teamOf(picker) === team ? this.whenPicking(us, them) : 1 - this.whenPicking(them, us);
  }
}

const tables = new Map<string, TrumpWinTable>();

/** The (cached) winning chances for a rule set. */
export function trumpWinTable(rules: TrumpRules): TrumpWinTable {
  const key = `${rules.target}-${rules.sevenStraight}-${rules.allThirteen}`;
  let table = tables.get(key);
  if (!table) {
    table = new TrumpWinTable(rules);
    tables.set(key, table);
  }
  return table;
}
