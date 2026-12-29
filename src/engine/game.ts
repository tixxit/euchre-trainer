/** Games as sequences of recorded hands, which can be replayed at any point. */
import {
  applyAction,
  isLegal,
  leftOf,
  startHand,
  type Action,
  type Deal,
  type HandState,
  type Seat,
  type Team,
} from './hand';
import type { Rules } from './rules';

/** Points of each team, indexed by {@link Team}. */
export type Scores = [number, number];

/** Everything needed to replay one hand. */
export interface HandRecord {
  dealer: Seat;
  deal: Deal;
  /** Actions taken so far, in order. */
  actions: Action[];
  /** Scores when the hand was dealt. */
  scoresBefore: Scores;
}

/** Rebuilds the state of a recorded hand after its first `steps` actions. */
export function replayHand(rules: Rules, record: HandRecord, steps = record.actions.length): HandState {
  const h = startHand(rules, record.dealer, record.deal);
  for (let i = 0; i < steps; i++) {
    if (!isLegal(h, record.actions[i])) throw new Error(`Illegal recorded action at step ${i}`);
    applyAction(h, record.actions[i]);
  }
  return h;
}

/** Scores after a finished hand; an unfinished one leaves them unchanged. */
export function scoresAfter(before: Scores, h: HandState): Scores {
  const out: Scores = [before[0], before[1]];
  if (h.result && h.result.winner !== null) out[h.result.winner] += h.result.points;
  return out;
}

/** The team that has reached the target, or null if the game goes on. */
export function gameWinner(rules: Rules, scores: Scores): Team | null {
  if (scores[0] >= rules.target) return 0;
  if (scores[1] >= rules.target) return 1;
  return null;
}

/** The dealer of the hand after one dealt by `dealer`. */
export function nextDealer(dealer: Seat): Seat {
  return leftOf(dealer);
}
