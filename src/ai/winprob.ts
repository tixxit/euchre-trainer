/** Chance of winning the game from any score, from how hands tend to end. */
import type { Scores } from '../engine/game';
import { teamOf, type Seat, type Team } from '../engine/hand';
import type { Rules } from '../engine/rules';
import { outcomesFor, rulesKey } from './bidding';

/** Winning chances at every score for one rule set. */
export class WinTable {
  /** `dealing[a][b]`: chance for a team on `a` points against `b`, about to deal. */
  private readonly dealing: number[][];
  readonly target: number;

  constructor(rules: Rules) {
    const n = rules.target;
    this.target = n;
    this.dealing = Array.from({ length: n }, () => new Array<number>(n).fill(0.5));
    const { points, thrownIn } = outcomesFor(rules);
    const outcomes = Object.entries(points).map(([net, p]) => ({ net: Number(net), p }));
    for (let total = 2 * n - 2; total >= 0; total--) {
      for (let a = Math.max(0, total - n + 1); a <= Math.min(n - 1, total); a++) {
        const b = total - a;
        // After any scoring hand the deal passes to the other team.
        const scored = (us: number, them: number): number =>
          outcomes.reduce((sum, o) => {
            const nextUs = us + Math.max(o.net, 0);
            const nextThem = them + Math.max(-o.net, 0);
            return sum + o.p * this.notDealing(nextUs, nextThem);
          }, 0);
        // A thrown-in hand leaves the score alone and swaps the deal, so the
        // two values at (a, b) and (b, a) depend on each other.
        const x = scored(a, b);
        const y = scored(b, a);
        this.dealing[a][b] = (x + thrownIn * (1 - (y + thrownIn))) / (1 - thrownIn * thrownIn);
      }
    }
  }

  /** Chance for a team on `us` points when it deals the next hand. */
  whenDealing(us: number, them: number): number {
    if (us >= this.target) return 1;
    if (them >= this.target) return 0;
    return this.dealing[us][them];
  }

  /** Chance for a team on `us` points when the other team deals next. */
  notDealing(us: number, them: number): number {
    return 1 - this.whenDealing(them, us);
  }

  /** Chance that `team` wins from these scores with `dealer` about to deal. */
  chance(team: Team, scores: Scores, dealer: Seat): number {
    const us = scores[team];
    const them = scores[1 - team];
    return teamOf(dealer) === team ? this.whenDealing(us, them) : this.notDealing(us, them);
  }

  /** What one point is worth to `team` at these scores, in winning chance. */
  pointValue(team: Team, scores: Scores, dealer: Seat): number {
    const plus: Scores = [scores[0], scores[1]];
    const minus: Scores = [scores[0], scores[1]];
    plus[team]++;
    minus[1 - team]++;
    return (this.chance(team, plus, dealer) - this.chance(team, minus, dealer)) / 2;
  }
}

const tables = new Map<string, WinTable>();

/** The (cached) winning chances for a rule set. */
export function winTable(rules: Rules): WinTable {
  const key = `${rulesKey(rules)}-${rules.canadianLoner}-${rules.target}`;
  let table = tables.get(key);
  if (!table) {
    table = new WinTable(rules);
    tables.set(key, table);
  }
  return table;
}
