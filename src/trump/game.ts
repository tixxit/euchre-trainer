/** Games of Trump as sequences of recorded hands, which can be replayed at any point. */
import type { Scores } from '../engine/game';
import { applyAction, isLegal, rightOf, startHand, teamOf, type Seat, type Team, type TrumpAction, type TrumpDeal, type TrumpState } from './hand';
import type { TrumpRules } from './rules';

/** Everything needed to replay one hand. */
export interface TrumpHandRecord {
  dealer: Seat;
  deal: TrumpDeal;
  /** Actions taken so far, in order. */
  actions: TrumpAction[];
  /** Scores when the hand was dealt. */
  scoresBefore: Scores;
}

/**
 * Rebuilds the state of a recorded hand after its first `steps` actions.
 * @throws if a recorded action is illegal.
 */
export function replayHand(rules: TrumpRules, record: TrumpHandRecord, steps = record.actions.length): TrumpState {
  const h = startHand(rules, record.dealer, record.deal);
  for (let i = 0; i < steps; i++) {
    if (!isLegal(h, record.actions[i])) throw new Error(`Illegal recorded action at step ${i}`);
    applyAction(h, record.actions[i]);
  }
  return h;
}

/** Scores after a finished hand; an unfinished or redealt one leaves them unchanged. */
export function scoresAfter(before: Scores, h: TrumpState): Scores {
  const out: Scores = [before[0], before[1]];
  if (h.result && h.result.winner !== null) out[h.result.winner] += h.result.points;
  return out;
}

/** The team that has reached the target, or null if the game goes on. */
export function gameWinner(rules: TrumpRules, scores: Scores): Team | null {
  if (scores[0] >= rules.target) return 0;
  if (scores[1] >= rules.target) return 1;
  return null;
}

/**
 * The dealer after a finished hand. Dealer and picker stay put while the
 * picker's side wins, and after a redeal. When it loses, the picker becomes
 * the dealer, so the next player to the right picks.
 */
export function nextDealer(h: TrumpState): Seat {
  const winner = h.result!.winner;
  return winner === null || winner === teamOf(h.picker) ? h.dealer : rightOf(h.dealer);
}
