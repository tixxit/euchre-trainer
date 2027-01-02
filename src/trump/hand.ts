/**
 * One hand of Trump as a state machine. The player to the dealer's right, the
 * picker, names trump from their first five cards. The rest are then dealt, the
 * picker leads, and play goes to the right until a side has seven tricks.
 */
import { SUITS, type Suit } from '../engine/cards';
import { partnerOf, SEATS, teamOf, type Seat, type Team } from '../engine/hand';
import { shuffle, type Rng } from '../engine/rng';
import { above, beats, FULL_SUIT, JACK, makeCard, noCards, rankOf, suitOf, toCards, toHolding, type Card, type Holding } from './cards';
import type { TrumpRules } from './rules';

export { partnerOf, SEATS, teamOf, type Seat, type Team };

/** Tricks that win a hand. */
export const TRICKS_TO_WIN = 7;

/** What the hand is waiting for. */
export type TrumpPhase = 'pick' | 'play' | 'done';

/** A move by one player. Which are legal depends on the {@link TrumpPhase}. */
export type TrumpAction =
  | { type: 'pick'; suit: Suit }
  | { type: 'redeal' }
  | { type: 'play'; card: Card };

/** The cards as dealt. */
export interface TrumpDeal {
  /** All thirteen cards of each seat. */
  hands: Holding[];
  /** The five of them that each seat was dealt first. */
  first: Holding[];
}

/** Outcome of a finished hand. */
export interface TrumpResult {
  /** True if the picker asked for a new deal, so that nobody scored. */
  redealt: boolean;
  /** Side that took seven tricks, or null after a redeal. */
  winner: Team | null;
  points: number;
  /** True if the winners took the first seven tricks. */
  straight: boolean;
}

/** Complete state of a hand in progress. Advanced in place by {@link applyAction}. */
export interface TrumpState {
  rules: TrumpRules;
  dealer: Seat;
  /** The player to the dealer's right, who names trump and leads. */
  picker: Seat;
  deal: TrumpDeal;
  /** Cards each seat holds now: five until trump is named, then thirteen less those played. */
  hands: Holding[];
  phase: TrumpPhase;
  /** Seat to act. Meaningless once the phase is `done`. */
  turn: Seat;
  trump: Suit | null;
  /** Cards played so far, in order, and who played each. */
  plays: Card[];
  playSeats: Seat[];
  /** Index in `plays` where the current trick starts. */
  trickStart: number;
  trickWinners: Seat[];
  /** Tricks taken by each team. */
  tricks: number[];
  /** Every card played so far. */
  played: Holding;
  /** For each seat, a bitmask of the suits it has shown it does not hold. */
  voids: number[];
  result: TrumpResult | null;
}

/** The next seat to the right, which is the direction of deal and play. */
export function rightOf(seat: Seat): Seat {
  return ((seat + 3) & 3) as Seat;
}

/** Shuffles and deals a new hand. */
export function randomDeal(rng: Rng): TrumpDeal {
  const cards = shuffle(Array.from({ length: 52 }, (_, c) => c), rng);
  const hands = SEATS.map((s) => cards.slice(s * 13, s * 13 + 13));
  return { hands: hands.map(toHolding), first: hands.map((h) => toHolding(h.slice(0, 5))) };
}

/** State of a freshly dealt hand, waiting for the picker to name trump. */
export function startHand(rules: TrumpRules, dealer: Seat, deal: TrumpDeal): TrumpState {
  const picker = rightOf(dealer);
  return {
    rules,
    dealer,
    picker,
    deal,
    hands: deal.first.map((h) => h.slice()),
    phase: 'pick',
    turn: picker,
    trump: null,
    plays: [],
    playSeats: [],
    trickStart: 0,
    trickWinners: [],
    tricks: [0, 0],
    played: noCards(),
    voids: [0, 0, 0, 0],
    result: null,
  };
}

/** Independent copy of a hand, safe to advance without touching the original. */
export function cloneHand(h: TrumpState): TrumpState {
  return {
    rules: h.rules,
    dealer: h.dealer,
    picker: h.picker,
    deal: h.deal,
    hands: [h.hands[0].slice(), h.hands[1].slice(), h.hands[2].slice(), h.hands[3].slice()],
    phase: h.phase,
    turn: h.turn,
    trump: h.trump,
    plays: h.plays.slice(),
    playSeats: h.playSeats.slice(),
    trickStart: h.trickStart,
    trickWinners: h.trickWinners.slice(),
    tricks: h.tricks.slice(),
    played: h.played.slice(),
    voids: h.voids.slice(),
    result: h.result,
  };
}

/** Cards on the table in the current trick (0 when a lead is due). */
export function trickSize(h: TrumpState): number {
  return h.plays.length - h.trickStart;
}

/** Position in `plays` of the card winning the current trick, or -1 if a lead is due. */
export function winningIndex(h: TrumpState): number {
  const { plays, trickStart, trump } = h;
  if (plays.length === trickStart) return -1;
  let best = trickStart;
  for (let i = trickStart + 1; i < plays.length; i++) {
    if (beats(plays[i], plays[best], trump!)) best = i;
  }
  return best;
}

/** Suit led to the current trick, or null if a lead is due. */
export function suitLed(h: TrumpState): Suit | null {
  return h.plays.length === h.trickStart ? null : suitOf(h.plays[h.trickStart]);
}

/** Cards the seat to act may play, given the need to follow suit. */
export function playable(h: TrumpState): Holding {
  const hand = h.hands[h.turn];
  const led = suitLed(h);
  if (led === null || hand[led] === 0) return hand;
  const out = noCards();
  out[led] = hand[led];
  return out;
}

/** Whether five cards are all below a jack, which is what the redeal rule asks for. */
export function isWeak(five: Holding): boolean {
  return five.every((ranks) => above(ranks, JACK - 1) === 0);
}

/** Every legal action for the seat to act. Empty once the hand is done. */
export function legalActions(h: TrumpState): TrumpAction[] {
  switch (h.phase) {
    case 'pick': {
      const out: TrumpAction[] = SUITS.map((suit) => ({ type: 'pick', suit }));
      if (h.rules.weakRedeal && isWeak(h.hands[h.turn])) out.push({ type: 'redeal' });
      return out;
    }
    case 'play':
      return toCards(playable(h)).map((card) => ({ type: 'play', card }));
    case 'done':
      return [];
  }
}

/** Whether two actions are the same move. */
export function sameAction(a: TrumpAction, b: TrumpAction): boolean {
  if (a.type !== b.type) return false;
  if (a.type === 'pick') return a.suit === (b as typeof a).suit;
  if (a.type === 'play') return a.card === (b as typeof a).card;
  return true;
}

/** Whether `action` is legal for the seat to act. */
export function isLegal(h: TrumpState, action: TrumpAction): boolean {
  return legalActions(h).some((a) => sameAction(a, action));
}

/**
 * Advances the hand in place by one action of the seat to act. The action must
 * be legal: this is on the simulation's hot path, so it is not checked here.
 */
export function applyAction(h: TrumpState, action: TrumpAction): void {
  switch (action.type) {
    case 'pick':
      h.trump = action.suit;
      h.hands = h.deal.hands.map((cards) => cards.slice());
      h.phase = 'play';
      return;
    case 'redeal':
      h.phase = 'done';
      h.result = { redealt: true, winner: null, points: 0, straight: false };
      return;
    case 'play':
      playCard(h, action.card);
      return;
  }
}

/** Plays a card for the seat to act; the simulation calls this directly. */
export function playCard(h: TrumpState, card: Card): void {
  const seat = h.turn;
  const suit = suitOf(card);
  const mask = 1 << rankOf(card);
  const at = h.plays.length - h.trickStart;
  if (at > 0) {
    const led = suitOf(h.plays[h.trickStart]);
    if (suit !== led) h.voids[seat] |= 1 << led;
  }
  h.hands[seat][suit] &= ~mask;
  h.played[suit] |= mask;
  h.plays.push(card);
  h.playSeats.push(seat);
  if (at < 3) {
    h.turn = rightOf(seat);
    return;
  }
  const winner = h.playSeats[winningIndex(h)];
  h.trickWinners.push(winner);
  h.tricks[teamOf(winner)]++;
  h.trickStart = h.plays.length;
  h.turn = winner;
  const result = resultOf(h);
  if (result) {
    h.phase = 'done';
    h.result = result;
  }
}

/** The result once a side has won and has nothing more to play for, else null. */
function resultOf(h: TrumpState): TrumpResult | null {
  const winner: Team | null = h.tricks[0] >= TRICKS_TO_WIN ? 0 : h.tricks[1] >= TRICKS_TO_WIN ? 1 : null;
  if (winner === null) return null;
  const all = h.tricks[winner] === 13;
  // With the bonus for all thirteen, the winners play on until they lose a trick.
  if (h.rules.allThirteen && h.tricks[1 - winner] === 0 && !all) return null;
  const straight = h.trickWinners.slice(0, TRICKS_TO_WIN).every((s) => teamOf(s) === winner);
  const points = all && h.rules.allThirteen ? 3 : straight && h.rules.sevenStraight ? 2 : 1;
  return { redealt: false, winner, points, straight };
}

/** Cards not in a holding and not yet played, as far as its owner can tell. */
export function unseenBy(h: TrumpState, seat: Seat): Holding {
  return SUITS.map((s) => FULL_SUIT & ~(h.hands[seat][s] | h.played[s]));
}

/** The suits a seat has been shown to lack. */
export function shownVoids(h: TrumpState, seat: Seat): Suit[] {
  return SUITS.filter((s) => (h.voids[seat] >> s) & 1);
}

/** Card the seat to act must play, or null if it has a choice. */
export function forcedCard(h: TrumpState): Card | null {
  if (h.phase !== 'play') return null;
  const legal = playable(h);
  let only: Card | null = null;
  for (const s of SUITS) {
    if (legal[s] === 0) continue;
    if (only !== null || (legal[s] & (legal[s] - 1)) !== 0) return null;
    only = makeCard(s, 31 - Math.clz32(legal[s]));
  }
  return only;
}
