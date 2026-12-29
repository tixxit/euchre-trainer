/**
 * Card primitives. A card is a small integer and a set of cards is a bitmask,
 * so that the simulations behind the analysis can run tens of thousands of
 * hands per second.
 */

/** Suit index: 0 clubs, 1 diamonds, 2 hearts, 3 spades. */
export type Suit = 0 | 1 | 2 | 3;

/** Card id: `suit * 6 + rank` for ranks 9..A, or {@link JOKER}. */
export type Card = number;

/** Set of cards as a bitmask, where bit `n` stands for card id `n`. */
export type CardSet = number;

export const CLUBS: Suit = 0;
export const DIAMONDS: Suit = 1;
export const HEARTS: Suit = 2;
export const SPADES: Suit = 3;

/** All suits in index order. */
export const SUITS: readonly Suit[] = [CLUBS, DIAMONDS, HEARTS, SPADES];

/** Rank index of each face within a suit. */
export const NINE = 0;
export const TEN = 1;
export const JACK = 2;
export const QUEEN = 3;
export const KING = 4;
export const ACE = 5;

/** The Benny: the highest trump whatever the trump suit is. */
export const JOKER: Card = 24;

/** The 24 cards of the standard deck. */
export const STANDARD_DECK: CardSet = (1 << 24) - 1;

/** The 25-card deck, including the joker. */
export const JOKER_DECK: CardSet = (1 << 25) - 1;

/** Full names of the suits, by suit index. */
export const SUIT_NAMES = ['clubs', 'diamonds', 'hearts', 'spades'] as const;

/** Suit glyphs, by suit index. */
export const SUIT_GLYPHS = ['♣', '♦', '♥', '♠'] as const;

/** Short rank labels, by rank index. */
export const RANK_LABELS = ['9', '10', 'J', 'Q', 'K', 'A'] as const;

const RANK_NAMES = ['nine', 'ten', 'jack', 'queen', 'king', 'ace'] as const;

/** Builds a card id from a suit and a rank index. */
export function makeCard(suit: Suit, rank: number): Card {
  return suit * 6 + rank;
}

/** Printed suit of a card. The joker has none, so do not pass it here. */
export function printedSuit(card: Card): Suit {
  return ((card / 6) | 0) as Suit;
}

/** Rank index (0 = nine .. 5 = ace) of any card but the joker. */
export function rankOf(card: Card): number {
  return card % 6;
}

/** The other suit of the same colour, whose jack is the left bower. */
export function sameColor(suit: Suit): Suit {
  return (3 - suit) as Suit;
}

/** Whether a suit is red. */
export function isRed(suit: Suit): boolean {
  return suit === DIAMONDS || suit === HEARTS;
}

/** The single-card set holding `card`. */
export function bit(card: Card): CardSet {
  return 1 << card;
}

/** Whether `set` contains `card`. */
export function has(set: CardSet, card: Card): boolean {
  return (set & (1 << card)) !== 0;
}

/** Number of cards in a set. */
export function count(set: CardSet): number {
  let v = set - ((set >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** Any one card of a non-empty set (the one with the lowest id). */
export function firstCard(set: CardSet): Card {
  return 31 - Math.clz32(set & -set);
}

/** The cards of a set in ascending id order. */
export function toCards(set: CardSet): Card[] {
  const out: Card[] = [];
  for (let rest = set; rest !== 0; rest &= rest - 1) out.push(firstCard(rest));
  return out;
}

/** The set holding all of `cards`. */
export function toSet(cards: Iterable<Card>): CardSet {
  let out = 0;
  for (const c of cards) out |= 1 << c;
  return out;
}

const effective: Int8Array[] = [];
const power: Int8Array[] = [];
const suitSets: Int32Array[] = [];

for (const trump of SUITS) {
  const eff = new Int8Array(25);
  const pow = new Int8Array(25);
  const sets = new Int32Array(4);
  const trumpPower = [10, 11, 16, 12, 13, 14];
  for (let c = 0; c < 24; c++) {
    const suit = printedSuit(c);
    const rank = rankOf(c);
    if (suit === trump) {
      eff[c] = trump;
      pow[c] = trumpPower[rank];
    } else if (suit === sameColor(trump) && rank === JACK) {
      eff[c] = trump;
      pow[c] = 15;
    } else {
      eff[c] = suit;
      pow[c] = rank;
    }
  }
  eff[JOKER] = trump;
  pow[JOKER] = 17;
  for (let c = 0; c < 25; c++) sets[eff[c]] |= 1 << c;
  effective.push(eff);
  power.push(pow);
  suitSets.push(sets);
}

/** Suit a card belongs to for following suit: the left bower and joker are trump. */
export function effectiveSuit(card: Card, trump: Suit): Suit {
  return effective[trump][card] as Suit;
}

/**
 * Strength of a card under a trump suit. Trumps are 10 (nine) to 15 (left),
 * 16 (right) and 17 (joker); other cards are their rank index, 0 to 5, and
 * are only comparable within a suit.
 */
export function cardPower(card: Card, trump: Suit): number {
  return power[trump][card];
}

/** Every card belonging to `suit` when `trump` is trump (joker included). */
export function suitSet(suit: Suit, trump: Suit): CardSet {
  return suitSets[trump][suit];
}

/** Whether a card is a trump. */
export function isTrump(card: Card, trump: Suit): boolean {
  return power[trump][card] >= 10;
}

/** The right bower of a trump suit. */
export function rightBower(trump: Suit): Card {
  return makeCard(trump, JACK);
}

/** The left bower of a trump suit. */
export function leftBower(trump: Suit): Card {
  return makeCard(sameColor(trump), JACK);
}

/** Whether `challenger` beats `current`, the card now winning the trick. */
export function beats(challenger: Card, current: Card, trump: Suit): boolean {
  const pow = power[trump];
  if (effective[trump][challenger] === effective[trump][current]) {
    return pow[challenger] > pow[current];
  }
  return pow[challenger] >= 10;
}

/** The strongest card of a non-empty set, by {@link cardPower}. */
export function strongest(set: CardSet, trump: Suit): Card {
  const pow = power[trump];
  let best = -1;
  let bestPow = -1;
  for (let rest = set; rest !== 0; rest &= rest - 1) {
    const c = firstCard(rest);
    if (pow[c] > bestPow) {
      bestPow = pow[c];
      best = c;
    }
  }
  return best;
}

/** The weakest card of a non-empty set, by {@link cardPower}. */
export function weakest(set: CardSet, trump: Suit): Card {
  const pow = power[trump];
  let best = -1;
  let bestPow = 99;
  for (let rest = set; rest !== 0; rest &= rest - 1) {
    const c = firstCard(rest);
    if (pow[c] < bestPow) {
      bestPow = pow[c];
      best = c;
    }
  }
  return best;
}

/** Compact label such as `J♠`, or `Joker`. */
export function cardLabel(card: Card): string {
  if (card === JOKER) return 'Joker';
  return RANK_LABELS[rankOf(card)] + SUIT_GLYPHS[printedSuit(card)];
}

/** Spoken name such as `jack of spades`, or `joker`. */
export function cardName(card: Card): string {
  if (card === JOKER) return 'joker';
  return `${RANK_NAMES[rankOf(card)]} of ${SUIT_NAMES[printedSuit(card)]}`;
}

/**
 * Parses a label such as `JS`, `10h` or `Joker`.
 * @throws if the text is not a card.
 */
export function parseCard(text: string): Card {
  const s = text.trim().toUpperCase();
  if (s === 'JOKER' || s === 'JK') return JOKER;
  const rank = RANK_LABELS.indexOf(s.slice(0, -1) as (typeof RANK_LABELS)[number]);
  const suit = 'CDHS'.indexOf(s.slice(-1));
  if (rank < 0 || suit < 0) throw new Error(`Not a card: ${text}`);
  return makeCard(suit as Suit, rank);
}

/** Parses a space-separated list of card labels into a set. */
export function parseSet(text: string): CardSet {
  return toSet(text.trim().split(/\s+/).map(parseCard));
}

/**
 * Orders a hand for display: trumps first when trump is known, then suits in
 * alternating colours, each from high to low.
 */
export function sortForDisplay(set: CardSet, trump: Suit | null): Card[] {
  const order = [SPADES, HEARTS, CLUBS, DIAMONDS];
  const key = (c: Card): number => {
    if (trump !== null) {
      if (isTrump(c, trump)) return 1000 + cardPower(c, trump);
      return 100 * (4 - order.indexOf(printedSuit(c))) + rankOf(c);
    }
    if (c === JOKER) return 1000;
    return 100 * (4 - order.indexOf(printedSuit(c))) + rankOf(c);
  };
  return toCards(set).sort((a, b) => key(b) - key(a));
}
