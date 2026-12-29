/**
 * Hand valuation for bidding. Each bidding situation has a small linear model,
 * fitted by `scripts/train.ts` to the results of simulated hands, that
 * predicts how many points calling, calling alone or passing is worth.
 */
import {
  ACE,
  cardPower,
  count,
  firstCard,
  JOKER,
  KING,
  leftBower,
  makeCard,
  rightBower,
  sameColor,
  suitSet,
  SUITS,
  type Card,
  type CardSet,
  type Suit,
} from '../engine/cards';
import { positionOf, type HandState, type Seat } from '../engine/hand';
import type { Rules } from '../engine/rules';
import weightsJson from './weights.json';

/** Names of the inputs to the calling models, in order. */
export const CALL_FEATURES = [
  'base',
  'joker',
  'right',
  'left',
  'ace',
  'king',
  'lowTrump',
  'threeTrump',
  'fourTrump',
  'bothBowers',
  'offAce',
  'offKing',
  'void',
  'upcardStrength',
  'upcardBower',
  'next',
] as const;

/** Number of inputs to the calling models. */
export const CALL_SIZE = CALL_FEATURES.length;

/**
 * Share of simulated lone sweeps that would survive better defence. Replaying
 * lone hands with engine-strength defenders stopped about one sweep in ten, so
 * bidding values count that share as an ordinary one-point hand.
 */
export const LONE_SWEEPS_KEPT = 0.9;

/** Number of bidding situations: four positions in each of two rounds. */
export const SITUATIONS = 8;

/** Fitted models for one combination of rules, indexed by situation. */
export interface BiddingModel {
  /** Weights predicting points from calling with a partner. */
  call: number[][];
  /** Weights predicting points from calling alone. */
  alone: number[][];
  /** Weights on [1, best call now, best call next round], predicting points from passing. */
  pass: number[][];
}

/** How a hand tends to end, from the dealing team's point of view. */
export interface OutcomeRates {
  /** Probability of each net score for the dealing team, keyed by points. */
  points: Record<string, number>;
  /** Probability that the hand is thrown in. */
  thrownIn: number;
}

/** Everything learned for one combination of rules. */
export interface TrainedRules {
  model: BiddingModel;
  outcomes: OutcomeRates;
  /** How hands end when ordering up your partner means going alone. */
  canadianOutcomes: OutcomeRates;
}

/** Trained parameters by {@link rulesKey}. */
export const trained = weightsJson as Record<string, TrainedRules>;

/** Which trained parameters apply to a rule set. The Canadian loner rule shares its bidding models with the rest. */
export function rulesKey(rules: Rules): string {
  return `${rules.joker ? 'joker' : 'plain'}-${rules.stickTheDealer ? 'stick' : 'pass'}`;
}

/** The trained parameters for a rule set. */
export function trainedFor(rules: Rules): TrainedRules {
  return trained[rulesKey(rules)];
}

/** How hands tend to end under a rule set. */
export function outcomesFor(rules: Rules): OutcomeRates {
  const { outcomes, canadianOutcomes } = trainedFor(rules);
  return rules.canadianLoner ? canadianOutcomes : outcomes;
}

/** Index of the bidding situation for a round (1 or 2) and position (0-3). */
export function situation(round: number, position: number): number {
  return (round - 1) * 4 + position;
}

/** What a bidder knows about the upcard when valuing a suit. */
export interface UpcardContext {
  /** The upcard, if it would join the dealer's hand; null if that is moot. */
  joins: Card | null;
  /** Whether the suit is the same colour as the one turned down. */
  next: boolean;
}

/**
 * Writes the model inputs for calling `trump` with a five-card hand into `out`.
 * A dealer who will pick up the upcard should pass the hand after discarding,
 * with `joins` null.
 */
export function callFeatures(hand: CardSet, trump: Suit, up: UpcardContext, out: Float64Array): void {
  const trumps = hand & suitSet(trump, trump);
  const n = count(trumps);
  const right = (hand >>> rightBower(trump)) & 1;
  const left = (hand >>> leftBower(trump)) & 1;
  const ace = (hand >>> makeCard(trump, ACE)) & 1;
  const king = (hand >>> makeCard(trump, KING)) & 1;
  const joker = (hand >>> JOKER) & 1;
  let offAces = 0;
  let offKings = 0;
  let voids = 0;
  for (const s of SUITS) {
    if (s === trump) continue;
    if ((hand & suitSet(s, trump)) === 0) voids++;
    offAces += (hand >>> makeCard(s, ACE)) & 1;
    offKings += (hand >>> makeCard(s, KING)) & 1;
  }
  out[0] = 1;
  out[1] = joker;
  out[2] = right;
  out[3] = left;
  out[4] = ace;
  out[5] = king;
  out[6] = n - joker - right - left - ace - king;
  out[7] = n >= 3 ? 1 : 0;
  out[8] = n >= 4 ? 1 : 0;
  out[9] = right & left;
  out[10] = offAces;
  out[11] = offKings;
  out[12] = n > 0 ? voids : 0;
  const upPower = up.joins === null ? 0 : cardPower(up.joins, trump);
  out[13] = up.joins === null ? 0 : Math.min(upPower - 10, 5) / 5;
  out[14] = upPower >= 16 ? 1 : 0;
  out[15] = up.next ? 1 : 0;
}

/** Dot product of model weights and inputs. */
export function dot(weights: ArrayLike<number>, x: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) sum += weights[i] * x[i];
  return sum;
}

/**
 * The dealer's customary discard from six cards: get rid of a lone low card to
 * make a void, keeping trumps, aces and guarded kings.
 */
export function customaryDiscard(hand: CardSet, trump: Suit): Card {
  let best = -1;
  let bestScore = Infinity;
  for (let rest = hand; rest !== 0; rest &= rest - 1) {
    const c = firstCard(rest);
    const p = cardPower(c, trump);
    let score: number;
    if (p >= 10) {
      score = 100 + p;
    } else {
      let companions = 0;
      for (const s of SUITS) {
        const suit = suitSet(s, trump);
        if ((suit >>> c) & 1) companions = count(hand & suit) - 1;
      }
      score = p === ACE ? 20 : p;
      if (companions > 0) score += p === KING ? 9 : 6;
    }
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

const scratch = new Float64Array(CALL_SIZE);

/** Predicted points from one candidate call. */
export interface CallValue {
  suit: Suit;
  /** Expected points playing with a partner. */
  withPartner: number;
  /** Expected points playing alone. */
  alone: number;
}

/**
 * Predicted points for `seat` naming `suit` in the given round, from its
 * five-card hand. In round one the upcard's trip to the dealer is accounted for.
 */
export function valueCall(h: HandState, seat: Seat, hand: CardSet, suit: Suit, round: 1 | 2): CallValue {
  const model = trainedFor(h.rules).model;
  const sit = situation(round, positionOf(seat, h.dealer));
  let cards = hand;
  let joins: Card | null = null;
  if (round === 1) {
    if (seat === h.dealer) {
      cards |= 1 << h.deal.upcard;
      cards &= ~(1 << customaryDiscard(cards, suit));
    } else {
      joins = h.deal.upcard;
    }
  }
  callFeatures(cards, suit, { joins, next: round === 2 && suit === sameColor(h.deal.upSuit) }, scratch);
  return { suit, withPartner: dot(model.call[sit], scratch), alone: dot(model.alone[sit], scratch) };
}

/** The best call open to `seat` in round two, by predicted points. */
export function bestSecondRoundCall(h: HandState, seat: Seat, hand: CardSet): CallValue {
  let best: CallValue | null = null;
  for (const suit of SUITS) {
    if (suit === h.deal.upSuit) continue;
    const v = valueCall(h, seat, hand, suit, 2);
    if (best === null || Math.max(v.withPartner, v.alone) > Math.max(best.withPartner, best.alone)) best = v;
  }
  return best!;
}

/** Predicted points from passing, given the best calls now and next round. */
export function valuePass(h: HandState, seat: Seat, round: 1 | 2, callNow: number, callLater: number): number {
  const w = trainedFor(h.rules).model.pass[situation(round, positionOf(seat, h.dealer))];
  return w[0] + w[1] * callNow + w[2] * callLater;
}

/**
 * A casual player's reckoning: count likely tricks and add three-quarters of a
 * point for each above two and a bit. It ignores position and who gets the
 * upcard, which is exactly the mistake casual players make.
 */
export function naiveCallValue(hand: CardSet, trump: Suit): number {
  let tricks = 0;
  const trumps = hand & suitSet(trump, trump);
  for (let rest = trumps; rest !== 0; rest &= rest - 1) {
    const p = cardPower(firstCard(rest), trump);
    tricks += p >= 16 ? 1 : p === 15 ? 0.85 : p === 14 ? 0.7 : 0.5;
  }
  for (const s of SUITS) {
    if (s === trump) continue;
    if ((hand >>> makeCard(s, ACE)) & 1) tricks += 0.55;
    else if ((hand & suitSet(s, trump)) === 0 && trumps !== 0) tricks += 0.2;
  }
  return (tricks - 2.1) * 0.75;
}
