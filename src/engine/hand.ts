/**
 * One hand of euchre as a state machine: bidding, the dealer's discard, the
 * optional lone-defence offer, and the play of five tricks.
 */
import {
  beats,
  bit,
  effectiveSuit,
  JOKER,
  JOKER_DECK,
  printedSuit,
  STANDARD_DECK,
  suitSet,
  SUITS,
  toCards,
  toSet,
  type Card,
  type CardSet,
  type Suit,
} from './cards';
import { shuffle, type Rng } from './rng';
import type { Rules } from './rules';

/** Seat at the table, clockwise. Seats 0 and 2 are partners, as are 1 and 3. */
export type Seat = 0 | 1 | 2 | 3;

/** Team index: 0 for seats 0 and 2, 1 for seats 1 and 3. */
export type Team = 0 | 1;

/** All seats in clockwise order. */
export const SEATS: readonly Seat[] = [0, 1, 2, 3];

/** What the hand is waiting for. */
export type Phase = 'bid1' | 'bid2' | 'discard' | 'defend' | 'play' | 'done';

/** A move by one player. Which are legal depends on the {@link Phase}. */
export type Action =
  | { type: 'pass' }
  | { type: 'order'; alone: boolean }
  | { type: 'call'; suit: Suit; alone: boolean }
  | { type: 'discard'; card: Card }
  | { type: 'defend'; alone: boolean }
  | { type: 'play'; card: Card };

/** The cards as dealt, before any action. */
export interface Deal {
  /** Five cards for each seat. */
  hands: CardSet[];
  upcard: Card;
  /**
   * Suit offered in the first round. It is the upcard's suit, except for a
   * turned-up joker, where the dealer has to name one without looking.
   */
  upSuit: Suit;
  /** The cards left face down under the upcard. */
  kitty: CardSet;
}

/** A bid (or pass) that was made, with who made it and in which round. */
export interface BidEvent {
  seat: Seat;
  round: 1 | 2;
  action: Action;
}

/** Outcome of a finished hand. */
export interface HandResult {
  /** True if everyone passed and the hand was thrown in. */
  thrownIn: boolean;
  /** Team that scored, or null if the hand was thrown in. */
  winner: Team | null;
  points: number;
  /** Tricks taken by the calling team. */
  makerTricks: number;
  /** True if the calling team took fewer than three tricks. */
  euchred: boolean;
}

/** Complete state of a hand in progress. Advanced in place by {@link applyAction}. */
export interface HandState {
  rules: Rules;
  dealer: Seat;
  deal: Deal;
  /** Cards each seat still holds. */
  hands: CardSet[];
  phase: Phase;
  /** Seat to act. Meaningless once the phase is `done`. */
  turn: Seat;
  bids: BidEvent[];
  trump: Suit | null;
  maker: Seat | null;
  alone: boolean;
  loneDefender: Seat | null;
  /** Defenders who have already declined to defend alone. */
  defendersAsked: number;
  /** Bitmask of the seats that sit this hand out. */
  sitting: number;
  /** The card the dealer buried, or null. */
  discard: Card | null;
  /** Cards played so far, in order, and who played each. */
  plays: Card[];
  playSeats: Seat[];
  /** Index in `plays` where the current trick starts. */
  trickStart: number;
  trickWinners: Seat[];
  /** Tricks taken by each team. */
  tricks: number[];
  /** Every card played so far. */
  played: CardSet;
  /** For each seat, a bitmask of the suits it has shown it does not hold. */
  voids: number[];
  result: HandResult | null;
}

/** Team a seat belongs to. */
export function teamOf(seat: Seat): Team {
  return (seat & 1) as Team;
}

/** The seat across the table. */
export function partnerOf(seat: Seat): Seat {
  return (seat ^ 2) as Seat;
}

/** The card the dealer has just picked up, or null unless they are choosing what to bury. */
export function pickedUp(h: HandState): Card | null {
  return h.phase === 'discard' ? h.deal.upcard : null;
}

/** The next seat clockwise. */
export function leftOf(seat: Seat): Seat {
  return ((seat + 1) & 3) as Seat;
}

/** Bidding position: 0 for the seat left of the dealer up to 3 for the dealer. */
export function positionOf(seat: Seat, dealer: Seat): number {
  return (seat - dealer - 1) & 3;
}

/** The deck these rules are played with. */
export function deckFor(rules: Rules): CardSet {
  return rules.joker ? JOKER_DECK : STANDARD_DECK;
}

/** Shuffles and deals a new hand. */
export function randomDeal(rules: Rules, rng: Rng): Deal {
  const cards = shuffle(toCards(deckFor(rules)), rng);
  const hands = SEATS.map((s) => toSet(cards.slice(s * 5, s * 5 + 5)));
  const upcard = cards[20];
  const upSuit = upcard === JOKER ? SUITS[(rng() * 4) | 0] : printedSuit(upcard);
  return { hands, upcard, upSuit, kitty: toSet(cards.slice(21)) };
}

/** State of a freshly dealt hand, with the seat left of the dealer to bid. */
export function startHand(rules: Rules, dealer: Seat, deal: Deal): HandState {
  return {
    rules,
    dealer,
    deal,
    hands: deal.hands.slice(),
    phase: 'bid1',
    turn: leftOf(dealer),
    bids: [],
    trump: null,
    maker: null,
    alone: false,
    loneDefender: null,
    defendersAsked: 0,
    sitting: 0,
    discard: null,
    plays: [],
    playSeats: [],
    trickStart: 0,
    trickWinners: [],
    tricks: [0, 0],
    played: 0,
    voids: [0, 0, 0, 0],
    result: null,
  };
}

/** Independent copy of a hand, safe to advance without touching the original. */
export function cloneHand(h: HandState): HandState {
  return {
    rules: h.rules,
    dealer: h.dealer,
    deal: h.deal,
    hands: h.hands.slice(),
    phase: h.phase,
    turn: h.turn,
    bids: h.bids.slice(),
    trump: h.trump,
    maker: h.maker,
    alone: h.alone,
    loneDefender: h.loneDefender,
    defendersAsked: h.defendersAsked,
    sitting: h.sitting,
    discard: h.discard,
    plays: h.plays.slice(),
    playSeats: h.playSeats.slice(),
    trickStart: h.trickStart,
    trickWinners: h.trickWinners.slice(),
    tricks: h.tricks.slice(),
    played: h.played,
    voids: h.voids.slice(),
    result: h.result,
  };
}

/** Whether a seat is sitting out because its partner plays alone. */
export function isSitting(h: HandState, seat: Seat): boolean {
  return (h.sitting & (1 << seat)) !== 0;
}

/** Number of seats taking part in the play. */
export function activeSeats(h: HandState): number {
  let n = 4;
  for (let s = h.sitting; s !== 0; s &= s - 1) n--;
  return n;
}

/** Next seat clockwise that is playing this hand. */
export function nextActive(h: HandState, seat: Seat): Seat {
  let s = leftOf(seat);
  while (isSitting(h, s)) s = leftOf(s);
  return s;
}

/** Cards on the table in the current trick (0 when a lead is due). */
export function trickSize(h: HandState): number {
  return h.plays.length - h.trickStart;
}

/** Position in `plays` of the card winning the current trick, or -1. */
export function winningIndex(h: HandState): number {
  const { plays, trickStart, trump } = h;
  if (plays.length === trickStart) return -1;
  let best = trickStart;
  for (let i = trickStart + 1; i < plays.length; i++) {
    if (beats(plays[i], plays[best], trump!)) best = i;
  }
  return best;
}

/** Cards the seat to act may play, given the need to follow suit. */
export function playable(h: HandState): CardSet {
  const hand = h.hands[h.turn];
  if (h.plays.length === h.trickStart) return hand;
  const led = effectiveSuit(h.plays[h.trickStart], h.trump!);
  const follow = hand & suitSet(led, h.trump!);
  return follow !== 0 ? follow : hand;
}

/**
 * Whether the seat to act, bidding in the first round, may order up without
 * going alone. Under the Canadian rule the dealer's partner may not.
 */
export function mayOrderWithPartner(h: HandState): boolean {
  return !(h.rules.canadianLoner && partnerOf(h.turn) === h.dealer);
}

/** Every legal action for the seat to act. Empty once the hand is done. */
export function legalActions(h: HandState): Action[] {
  switch (h.phase) {
    case 'bid1': {
      const out: Action[] = [{ type: 'pass' }];
      if (mayOrderWithPartner(h)) out.push({ type: 'order', alone: false });
      out.push({ type: 'order', alone: true });
      return out;
    }
    case 'bid2': {
      const stuck = h.rules.stickTheDealer && h.turn === h.dealer;
      const out: Action[] = stuck ? [] : [{ type: 'pass' }];
      for (const suit of SUITS) {
        if (suit === h.deal.upSuit) continue;
        out.push({ type: 'call', suit, alone: false }, { type: 'call', suit, alone: true });
      }
      return out;
    }
    case 'discard':
      return toCards(h.hands[h.turn]).map((card) => ({ type: 'discard', card }));
    case 'defend':
      return [
        { type: 'defend', alone: false },
        { type: 'defend', alone: true },
      ];
    case 'play':
      return toCards(playable(h)).map((card) => ({ type: 'play', card }));
    case 'done':
      return [];
  }
}

/** Whether two actions are the same move. */
export function sameAction(a: Action, b: Action): boolean {
  if (a.type !== b.type) return false;
  switch (a.type) {
    case 'pass':
      return true;
    case 'order':
    case 'defend':
      return a.alone === (b as typeof a).alone;
    case 'call':
      return a.suit === (b as typeof a).suit && a.alone === (b as typeof a).alone;
    case 'discard':
    case 'play':
      return a.card === (b as typeof a).card;
  }
}

/** Whether `action` is legal for the seat to act. */
export function isLegal(h: HandState, action: Action): boolean {
  return legalActions(h).some((a) => sameAction(a, action));
}

/**
 * Advances the hand in place by one action of the seat to act. The action must
 * be legal: this is on the simulation's hot path, so it is not checked here.
 */
export function applyAction(h: HandState, action: Action): void {
  switch (action.type) {
    case 'pass':
      h.bids.push({ seat: h.turn, round: h.phase === 'bid1' ? 1 : 2, action });
      if (h.turn !== h.dealer) {
        h.turn = leftOf(h.turn);
      } else if (h.phase === 'bid1') {
        h.phase = 'bid2';
        h.turn = leftOf(h.dealer);
      } else {
        h.phase = 'done';
        h.result = { thrownIn: true, winner: null, points: 0, makerTricks: 0, euchred: false };
      }
      return;
    case 'order': {
      h.bids.push({ seat: h.turn, round: 1, action });
      setTrump(h, h.deal.upSuit, h.turn, action.alone);
      if (isSitting(h, h.dealer)) {
        // The dealer sits out, so the upcard never comes into play.
        afterDiscard(h);
      } else {
        h.hands[h.dealer] |= bit(h.deal.upcard);
        h.phase = 'discard';
        h.turn = h.dealer;
      }
      return;
    }
    case 'call':
      h.bids.push({ seat: h.turn, round: 2, action });
      setTrump(h, action.suit, h.turn, action.alone);
      afterDiscard(h);
      return;
    case 'discard':
      h.hands[h.turn] &= ~bit(action.card);
      h.discard = action.card;
      afterDiscard(h);
      return;
    case 'defend':
      if (action.alone) {
        h.loneDefender = h.turn;
        h.sitting |= 1 << partnerOf(h.turn);
        beginPlay(h);
      } else if (++h.defendersAsked === 2) {
        beginPlay(h);
      } else {
        h.turn = partnerOf(h.turn);
      }
      return;
    case 'play':
      playCard(h, action.card);
      return;
  }
}

function setTrump(h: HandState, suit: Suit, maker: Seat, alone: boolean): void {
  h.trump = suit;
  h.maker = maker;
  h.alone = alone;
  if (alone) h.sitting |= 1 << partnerOf(maker);
}

/** Moves on to the lone-defence offer if it applies, else to the first lead. */
function afterDiscard(h: HandState): void {
  if (h.rules.defendAlone && h.alone) {
    h.phase = 'defend';
    h.turn = leftOf(h.maker!);
  } else {
    beginPlay(h);
  }
}

function beginPlay(h: HandState): void {
  h.phase = 'play';
  h.turn = nextActive(h, h.dealer);
}

/** Plays a card for the seat to act; the simulation calls this directly. */
export function playCard(h: HandState, card: Card): void {
  const seat = h.turn;
  const trump = h.trump!;
  if (h.plays.length > h.trickStart) {
    const led = effectiveSuit(h.plays[h.trickStart], trump);
    if (effectiveSuit(card, trump) !== led) h.voids[seat] |= 1 << led;
  }
  h.hands[seat] &= ~(1 << card);
  h.played |= 1 << card;
  h.plays.push(card);
  h.playSeats.push(seat);
  if (h.plays.length - h.trickStart < activeSeats(h)) {
    h.turn = nextActive(h, seat);
    return;
  }
  const winner = h.playSeats[winningIndex(h)];
  h.trickWinners.push(winner);
  h.tricks[teamOf(winner)]++;
  h.trickStart = h.plays.length;
  h.turn = winner;
  if (h.trickWinners.length === 5) {
    h.phase = 'done';
    h.result = scoreHand(h);
  }
}

/** Points for a finished hand under the usual scoring. */
function scoreHand(h: HandState): HandResult {
  const makers = teamOf(h.maker!);
  const makerTricks = h.tricks[makers];
  if (makerTricks >= 3) {
    const points = makerTricks === 5 ? (h.alone ? 4 : 2) : 1;
    return { thrownIn: false, winner: makers, points, makerTricks, euchred: false };
  }
  return {
    thrownIn: false,
    winner: (1 - makers) as Team,
    points: h.loneDefender !== null ? 4 : 2,
    makerTricks,
    euchred: true,
  };
}
