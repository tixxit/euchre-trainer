/**
 * The playing policy shared by the computer players and the simulations. It
 * decides from a player's own cards and what has happened at the table, and a
 * {@link Style} bends it from textbook play towards a particular character.
 */
import {
  ACE,
  beats,
  bit,
  cardPower,
  count,
  effectiveSuit,
  firstCard,
  QUEEN,
  strongest,
  suitSet,
  SUITS,
  weakest,
  type Card,
  type CardSet,
  type Suit,
} from '../engine/cards';
import {
  activeSeats,
  deckFor,
  isSitting,
  mayOrderWithPartner,
  partnerOf,
  playable,
  teamOf,
  trickSize,
  winningIndex,
  type Action,
  type HandState,
  type Seat,
} from '../engine/hand';
import { gaussian, type Rng } from '../engine/rng';
import { bestSecondRoundCall, customaryDiscard, naiveCallValue, valueCall, valuePass } from './bidding';

/** Traits that bend the policy. Bidding values are in expected points. */
export interface Style {
  /** Added to the value of calling: positive calls on thinner hands. */
  boldness: number;
  /** Added to the value of going alone. */
  loneFever: number;
  /** Standard deviation of the error in judging a hand. */
  misjudgement: number;
  /** 0 counts tricks and ignores position; 1 weighs seat and upcard properly. */
  positional: number;
  /** Chance of remembering each card from earlier tricks. */
  memory: number;
  /** Chance of drawing trump when that is right. */
  drawsTrump: number;
  /** Chance of leaving partner's winning card alone. */
  trustsPartner: number;
  /** Chance per card of a careless play. */
  carelessness: number;
}

/** Sound, error-free textbook play: the baseline used by simulations. */
export const SOLID: Style = {
  boldness: 0,
  loneFever: 0,
  misjudgement: 0,
  positional: 1,
  memory: 1,
  drawsTrump: 1,
  trustsPartner: 1,
  carelessness: 0,
};

/** Predicted values of a bidder's choices, before any style is applied. */
export interface BidValues {
  suit: Suit;
  withPartner: number;
  alone: number;
  pass: number;
}

/** The solid bidder's view of its options for the seat to act. */
export function bidValues(h: HandState): BidValues {
  const seat = h.turn;
  const hand = h.hands[seat];
  const later = bestSecondRoundCall(h, seat, hand);
  const laterBest = Math.max(later.withPartner, later.alone);
  if (h.phase === 'bid1') {
    const now = valueCall(h, seat, hand, h.deal.upSuit, 1);
    const pass = valuePass(h, seat, 1, Math.max(now.withPartner, now.alone), laterBest);
    return { suit: now.suit, withPartner: now.withPartner, alone: now.alone, pass };
  }
  return { ...later, pass: valuePass(h, seat, 2, laterBest, laterBest) };
}

/** Whether the seat to act is the dealer and must name a suit. */
export function mustCall(h: HandState): boolean {
  return h.phase === 'bid2' && h.turn === h.dealer && h.rules.stickTheDealer;
}

/** Chooses a bid for the seat to act, in either round. */
export function chooseBid(h: HandState, style: Style, rng: Rng): Action {
  const values = bidValues(h);
  const { suit } = values;
  let { withPartner, alone, pass } = values;
  if (style.positional < 1) {
    // Blend towards a head count of tricks, measured against a flat threshold.
    const naive = naiveCallValue(h.hands[h.turn] | (upcardIsMine(h) ? bit(h.deal.upcard) : 0), suit);
    withPartner = style.positional * withPartner + (1 - style.positional) * naive;
    pass *= style.positional;
    // Casual players go alone only when they can count nearly four tricks.
    alone = style.positional * alone + (1 - style.positional) * (naive + naive / 0.75 - 1.5);
  }
  withPartner += style.boldness;
  alone += style.loneFever + style.boldness / 2;
  if (style.misjudgement > 0) {
    withPartner += style.misjudgement * gaussian(rng);
    alone += style.misjudgement * gaussian(rng);
  }
  if (h.phase === 'bid1' && !mayOrderWithPartner(h)) withPartner = -Infinity;
  if (!mustCall(h) && pass >= withPartner && pass >= alone) return { type: 'pass' };
  const goAlone = alone > withPartner;
  return h.phase === 'bid1' ? { type: 'order', alone: goAlone } : { type: 'call', suit, alone: goAlone };
}

function upcardIsMine(h: HandState): boolean {
  return h.phase === 'bid1' && h.turn === h.dealer;
}

/** Whether to defend alone: only with a hand that expects to stop the caller unaided. */
export function chooseDefence(h: HandState): Action {
  const trump = h.trump!;
  const hand = h.hands[h.turn];
  let tricks = 0;
  for (let rest = hand; rest !== 0; rest &= rest - 1) {
    const c = firstCard(rest);
    const p = cardPower(c, trump);
    if (p >= 16) tricks += 1;
    else if (p === 15) tricks += 0.8;
    else if (p >= 13) tricks += 0.6;
    else if (p >= 10) tricks += 0.35;
    else if (p === ACE) tricks += 0.5;
  }
  return { type: 'defend', alone: tricks >= 2.6 };
}

/** Chooses any action for the seat to act. The hand must not be over. */
export function chooseAction(h: HandState, style: Style, rng: Rng): Action {
  switch (h.phase) {
    case 'bid1':
    case 'bid2':
      return chooseBid(h, style, rng);
    case 'discard':
      return { type: 'discard', card: customaryDiscard(h.hands[h.turn], h.trump!) };
    case 'defend':
      return chooseDefence(h);
    default:
      return { type: 'play', card: chooseCard(h, style, rng) };
  }
}

/**
 * Cards that `seat` cannot place: not in its hand, not played, and not known
 * to be out of the hand. `recall` below 1 forgets some of the earlier tricks.
 */
export function unseenBy(h: HandState, seat: Seat, recall = 1, rng?: Rng): CardSet {
  let gone = h.played;
  if (recall < 1 && rng) {
    for (let i = 0; i < h.trickStart; i++) {
      if (h.playSeats[i] !== seat && rng() > recall) gone &= ~bit(h.plays[i]);
    }
  }
  if (h.discard !== null && seat === h.dealer) gone |= bit(h.discard);
  // A turned-down upcard is out, as is one ordered up to a dealer sitting out.
  const orderedUp = h.bids.length > 0 && h.bids[h.bids.length - 1].action.type === 'order';
  if (h.trump !== null && (!orderedUp || isSitting(h, h.dealer))) gone |= bit(h.deal.upcard);
  return deckFor(h.rules) & ~h.hands[seat] & ~gone;
}

/** Whether nothing in `unseen` outranks `card` within its own suit. */
export function isBoss(card: Card, unseen: CardSet, trump: Suit): boolean {
  const rivals = unseen & suitSet(effectiveSuit(card, trump), trump);
  return rivals === 0 || cardPower(card, trump) > cardPower(strongest(rivals, trump), trump);
}

/** Chooses a card for the seat to act, which must be in the play phase. */
export function chooseCard(h: HandState, style: Style, rng: Rng): Card {
  const legal = playable(h);
  if ((legal & (legal - 1)) === 0) return firstCard(legal);
  if (style.carelessness > 0 && rng() < style.carelessness) {
    let skip = (rng() * count(legal)) | 0;
    let rest = legal;
    while (skip-- > 0) rest &= rest - 1;
    return firstCard(rest);
  }
  const unseen = unseenBy(h, h.turn, style.memory, rng);
  return trickSize(h) === 0 ? chooseLead(h, unseen, style, rng) : chooseFollow(h, legal, unseen, style, rng);
}

/** True when the trait applies this time; traits at 0 or 1 use no randomness. */
function applies(chance: number, rng: Rng): boolean {
  return chance >= 1 || (chance > 0 && rng() < chance);
}

/** Whether `seat` can still hold a trump as far as the table knows. */
function mayHoldTrump(h: HandState, seat: Seat): boolean {
  return !isSitting(h, seat) && (h.voids[seat] & (1 << h.trump!)) === 0;
}

function chooseLead(h: HandState, unseen: CardSet, style: Style, rng: Rng): Card {
  const seat = h.turn;
  const trump = h.trump!;
  const trumpSet = suitSet(trump, trump);
  const hand = h.hands[seat];
  const trumps = hand & trumpSet;
  const side = hand & ~trumpSet;
  const partner = partnerOf(seat);
  const oppA = ((seat + 1) & 3) as Seat;
  const oppB = ((seat + 3) & 3) as Seat;
  const oppsMayTrump = (unseen & trumpSet) !== 0 && (mayHoldTrump(h, oppA) || mayHoldTrump(h, oppB));
  const maker = h.maker!;
  const top = trumps !== 0 ? strongest(trumps, trump) : -1;

  const tricksDone = h.trickWinners.length;
  const topIsBoss = trumps !== 0 && isBoss(top, unseen, trump);

  if (maker === seat && h.alone && topIsBoss) return top;
  if (trumps !== 0 && oppsMayTrump) {
    if (maker === seat) {
      if (topIsBoss && applies(style.drawsTrump, rng)) return top;
      // Without the boss, a small trump forces it out and keeps the good ones.
      if (h.alone && count(trumps) >= 2) return top;
      if (count(trumps) >= 2 && applies(style.drawsTrump, rng)) return weakest(trumps, trump);
    } else if (maker === partner && !isSitting(h, partner)) {
      if ((tricksDone <= 1 || topIsBoss) && applies(style.drawsTrump, rng)) return top;
    } else if (count(trumps) >= 3 && topIsBoss && tricksDone > 0) {
      return top;
    }
  }

  const sure = bestSureLead(h, side, unseen, oppA, oppB, oppsMayTrump);
  if (sure >= 0) return sure;
  if (side === 0) return top;
  // With no side winner left, a sure trump goes before a loser.
  if (topIsBoss && (tricksDone >= 3 || maker === seat)) return top;
  // Cash trump if they are all ours.
  if (trumps !== 0 && !oppsMayTrump && count(hand) > 1 && count(trumps) >= count(side)) return top;
  // Otherwise make the others work for it, though a defender's opening lead does
  // better as a low lone card that sets up a void.
  const opening = tricksDone === 0 && teamOf(maker) !== teamOf(seat);
  return opening ? cheapestSideCard(hand, side, trump, trumps !== 0) : strongest(side, trump);
}

/**
 * The boss side-suit card most likely to walk: prefers suits with many cards
 * still out, and skips suits an opponent is known to be able to trump.
 */
function bestSureLead(
  h: HandState,
  side: CardSet,
  unseen: CardSet,
  oppA: Seat,
  oppB: Seat,
  oppsMayTrump: boolean,
): Card {
  const trump = h.trump!;
  let best = -1;
  let bestScore = -Infinity;
  for (let rest = side; rest !== 0; rest &= rest - 1) {
    const c = firstCard(rest);
    if (!isBoss(c, unseen, trump)) continue;
    const suit = effectiveSuit(c, trump);
    let score = count(unseen & suitSet(suit, trump));
    if (oppsMayTrump) {
      if ((h.voids[oppA] >>> suit) & 1 && mayHoldTrump(h, oppA)) score -= 10;
      if ((h.voids[oppB] >>> suit) & 1 && mayHoldTrump(h, oppB)) score -= 10;
    }
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return bestScore > -5 ? best : -1;
}

/** The side card that is cheapest to give up, favouring lone cards when a void helps. */
function cheapestSideCard(hand: CardSet, side: CardSet, trump: Suit, voidHelps: boolean): Card {
  let best = -1;
  let bestScore = Infinity;
  for (let rest = side; rest !== 0; rest &= rest - 1) {
    const c = firstCard(rest);
    const p = cardPower(c, trump);
    const companions = count(hand & suitSet(effectiveSuit(c, trump), trump)) - 1;
    let score = p === ACE ? 12 : p;
    if (companions === 0 && voidHelps) score -= 3;
    if (companions > 0 && p === ACE - 1) score += 3;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

/** The least useful legal card when the trick is lost or already partner's. */
function throwAway(hand: CardSet, legal: CardSet, trump: Suit): Card {
  const side = legal & ~suitSet(trump, trump);
  if (side === 0) return weakest(legal, trump);
  return cheapestSideCard(hand, side, trump, (hand & suitSet(trump, trump)) !== 0);
}

/** The cards of `legal` that would take the lead in the trick from `current`. */
function winnersOver(legal: CardSet, current: Card, trump: Suit): CardSet {
  let out = 0;
  for (let rest = legal; rest !== 0; rest &= rest - 1) {
    const c = firstCard(rest);
    if (beats(c, current, trump)) out |= 1 << c;
  }
  return out;
}

/** The lowest of `cards` that nothing unseen can beat in its suit, or -1. */
function cheapestBoss(cards: CardSet, unseen: CardSet, trump: Suit): Card {
  let best = -1;
  for (let rest = cards; rest !== 0; rest &= rest - 1) {
    const c = firstCard(rest);
    if (isBoss(c, unseen, trump) && (best < 0 || cardPower(c, trump) < cardPower(best, trump))) best = c;
  }
  return best;
}

function chooseFollow(h: HandState, legal: CardSet, unseen: CardSet, style: Style, rng: Rng): Card {
  const seat = h.turn;
  const trump = h.trump!;
  const hand = h.hands[seat];
  const trumpSet = suitSet(trump, trump);
  const at = winningIndex(h);
  const current = h.plays[at];
  const holder = h.playSeats[at];
  const led = effectiveSuit(h.plays[h.trickStart], trump);
  const last = trickSize(h) === activeSeats(h) - 1;
  const winners = winnersOver(legal, current, trump);
  const following = (legal & suitSet(led, trump)) !== 0;

  if (teamOf(holder) === teamOf(seat) && applies(style.trustsPartner, rng)) {
    if (last || winners === 0) return throwAway(hand, legal, trump);
    // An opponent is still to play. Leave a card that should hold up; help a weak one.
    if (isBoss(current, unseen, trump)) return throwAway(hand, legal, trump);
    if (cardPower(current, trump) >= 10) {
      // Partner led a middling trump: a sure one should take over.
      const sure = led === trump ? cheapestBoss(winners, unseen, trump) : -1;
      return sure >= 0 ? sure : throwAway(hand, legal, trump);
    }
    const best = strongest(winners, trump);
    if (following) return isBoss(best, unseen, trump) ? best : throwAway(hand, legal, trump);
    const cheap = weakest(winners, trump);
    const worthRuffing = cardPower(current, trump) <= QUEEN && cardPower(cheap, trump) <= 13;
    return worthRuffing ? cheap : throwAway(hand, legal, trump);
  }

  if (winners === 0) return throwAway(hand, legal, trump);
  if (last) return weakest(winners, trump);

  const best = strongest(winners, trump);
  const partnerToPlay = trickSize(h) === 1 && !isSitting(h, partnerOf(seat));
  if (following) {
    const sure = cheapestBoss(winners, unseen, trump);
    if (sure >= 0) return sure;
    return partnerToPlay ? weakest(legal, trump) : best;
  }

  // Void in the suit led: trump in, as high as needed over a likely overruff.
  const nextOpp = ((seat + 1) & 3) as Seat;
  const overruffLikely =
    !isSitting(h, nextOpp) && (h.voids[nextOpp] >>> led) & 1 && mayHoldTrump(h, nextOpp) && (unseen & trumpSet) !== 0;
  if (!partnerToPlay && overruffLikely) {
    const sure = cheapestBoss(winners, unseen, trump);
    return sure >= 0 ? sure : best;
  }
  const cheap = weakest(winners, trump);
  if (partnerToPlay && !isBoss(current, unseen, trump) && cardPower(cheap, trump) >= 15) {
    return throwAway(hand, legal, trump);
  }
  return cheap;
}

/** Plays a hand to its end in place with the solid policy in every seat. */
export function playOut(h: HandState, rng: Rng, act: (h: HandState, action: Action) => void): void {
  while (h.phase !== 'done') act(h, chooseAction(h, SOLID, rng));
}

/** All four suits a seat has been shown to lack, for display. */
export function shownVoids(h: HandState, seat: Seat): Suit[] {
  return SUITS.filter((s) => (h.voids[seat] >>> s) & 1);
}
