/**
 * Exact play with all cards face up ("double dummy"), by alpha-beta search
 * over the remaining tricks. Used for hindsight in reviews and as a yardstick.
 */
import { cardPower, effectiveSuit, firstCard, suitSet, type Card, type CardSet } from '../engine/cards';
import {
  activeSeats,
  cloneHand,
  nextActive,
  playable,
  playCard,
  teamOf,
  winningIndex,
  type HandState,
} from '../engine/hand';

/**
 * Drops cards that are interchangeable with a neighbour in the same hand: two
 * cards of a suit with no other live card between them always do the same job.
 */
function distinct(legal: CardSet, live: CardSet, trump: 0 | 1 | 2 | 3): Card[] {
  const out: Card[] = [];
  for (let rest = legal; rest !== 0; rest &= rest - 1) {
    const c = firstCard(rest);
    const suit = suitSet(effectiveSuit(c, trump), trump);
    // Find the next live card above c in its suit; if it is also ours, skip c.
    let above = -1;
    let abovePower = 99;
    for (let s = live & suit; s !== 0; s &= s - 1) {
      const d = firstCard(s);
      const p = cardPower(d, trump);
      if (p > cardPower(c, trump) && p < abovePower) {
        abovePower = p;
        above = d;
      }
    }
    if (above < 0 || !((legal >>> above) & 1)) out.push(c);
  }
  return out;
}

interface Bounds {
  lower: number;
  upper: number;
}

/**
 * Tricks the calling team ends up with if everyone sees all cards and plays
 * perfectly from here on. The hand must be in the play phase or done.
 */
export function solveTricks(h: HandState): number {
  const table = new Map<number, Bounds>();
  const makers = teamOf(h.maker!);

  const search = (s: HandState, alpha: number, beta: number): number => {
    if (s.phase === 'done') return s.tricks[makers];
    const won = s.tricks[makers];
    const left = 5 - s.trickWinners.length;
    if (won >= beta) return won;
    if (won + left <= alpha) return won + left;

    const atLead = s.plays.length === s.trickStart;
    let key = 0;
    if (atLead) {
      const live = s.hands[0] | s.hands[1] | s.hands[2] | s.hands[3];
      key = live * 4 + s.turn;
      const b = table.get(key);
      if (b) {
        if (won + b.lower >= beta) return won + b.lower;
        if (won + b.upper <= alpha) return won + b.upper;
      }
    }

    const maximising = teamOf(s.turn) === makers;
    const current = atLead ? 0 : 1 << s.plays[winningIndex(s)];
    const live = s.hands[0] | s.hands[1] | s.hands[2] | s.hands[3] | current;
    const options = distinct(playable(s), live, s.trump!);
    options.sort((a, b) => cardPower(b, s.trump!) - cardPower(a, s.trump!));
    let best = maximising ? -1 : 6;
    let a = alpha;
    let b = beta;
    for (const card of options) {
      const child = step(s, card);
      const value = search(child, a, b);
      if (maximising) {
        if (value > best) best = value;
        if (best > a) a = best;
      } else {
        if (value < best) best = value;
        if (best < b) b = best;
      }
      if (a >= b) break;
    }
    if (atLead) {
      const entry = table.get(key) ?? { lower: 0, upper: left };
      if (best >= beta) entry.lower = Math.max(entry.lower, best - won);
      else if (best <= alpha) entry.upper = Math.min(entry.upper, best - won);
      else entry.lower = entry.upper = best - won;
      table.set(key, entry);
    }
    return best;
  };
  return search(h, -1, 6);
}

function step(s: HandState, card: Card): HandState {
  const next = cloneHand(s);
  playCard(next, card);
  return next;
}

/** Perfect-information value of playing each legal card, as calling-team tricks. */
export function solveOptions(h: HandState): Map<Card, number> {
  const out = new Map<Card, number>();
  for (let rest = playable(h); rest !== 0; rest &= rest - 1) {
    const c = firstCard(rest);
    out.set(c, solveTricks(step(h, c)));
  }
  return out;
}

/** Points to the calling team for taking `tricks`, negative if euchred. */
export function makerPoints(h: HandState, tricks: number): number {
  if (tricks < 3) return h.loneDefender !== null ? -4 : -2;
  return tricks === 5 ? (h.alone ? 4 : 2) : 1;
}

/** Whether a hand is far enough along for {@link solveTricks}. */
export function solvable(h: HandState): boolean {
  return h.phase === 'play' && activeSeats(h) >= 2 && nextActive(h, h.turn) !== h.turn;
}
