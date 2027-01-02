/**
 * Cards for Trump, which uses the full deck. 52 cards do not fit one bitmask,
 * so a set of cards is four masks of ranks, one per suit. That also makes
 * following suit and finding the highest card left very cheap.
 */
import { HEARTS, CLUBS, DIAMONDS, SPADES, SUIT_GLYPHS, SUIT_NAMES, SUITS, type Suit } from '../engine/cards';

/** Card id: `suit * 13 + rank`, with ranks from 0 (two) to 12 (ace). */
export type Card = number;

/** Set of ranks within one suit, where bit `n` stands for rank `n`. */
export type RankSet = number;

/** Set of cards: the ranks held in each suit, by suit index. */
export type Holding = RankSet[];

/** Ranks that get a name of their own in the code. */
export const TEN = 8;
export const JACK = 9;
export const QUEEN = 10;
export const KING = 11;
export const ACE = 12;

/** All thirteen ranks of a suit. */
export const FULL_SUIT: RankSet = (1 << 13) - 1;

/** Short rank labels, by rank. */
export const RANK_LABELS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const;

const RANK_NAMES = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'] as const;

/** Builds a card id from a suit and a rank. */
export function makeCard(suit: Suit, rank: number): Card {
  return suit * 13 + rank;
}

/** Suit of a card. */
export function suitOf(card: Card): Suit {
  return ((card / 13) | 0) as Suit;
}

/** Rank of a card, 0 (two) to 12 (ace). */
export function rankOf(card: Card): number {
  return card % 13;
}

const counts = new Uint8Array(1 << 13);
for (let i = 1; i < counts.length; i++) counts[i] = counts[i >> 1] + (i & 1);

/** Number of ranks in a set. */
export function size(ranks: RankSet): number {
  return counts[ranks];
}

/** Highest rank of a non-empty set. */
export function highest(ranks: RankSet): number {
  return 31 - Math.clz32(ranks);
}

/** Lowest rank of a non-empty set. */
export function lowest(ranks: RankSet): number {
  return 31 - Math.clz32(ranks & -ranks);
}

/** The ranks of a set that are higher than `rank`. */
export function above(ranks: RankSet, rank: number): RankSet {
  return ranks & ~((2 << rank) - 1);
}

/** A holding with no cards. */
export function noCards(): Holding {
  return [0, 0, 0, 0];
}

/** Number of cards in a holding. */
export function handSize(hand: Holding): number {
  return counts[hand[0]] + counts[hand[1]] + counts[hand[2]] + counts[hand[3]];
}

/** Whether a holding contains a card. */
export function has(hand: Holding, card: Card): boolean {
  return ((hand[suitOf(card)] >> rankOf(card)) & 1) === 1;
}

/** Adds a card to a holding in place. */
export function addCard(hand: Holding, card: Card): void {
  hand[suitOf(card)] |= 1 << rankOf(card);
}

/** The cards of a holding, by suit and then from low to high. */
export function toCards(hand: Holding): Card[] {
  const out: Card[] = [];
  for (const suit of SUITS) {
    for (let rest = hand[suit]; rest !== 0; rest &= rest - 1) out.push(makeCard(suit, lowest(rest)));
  }
  return out;
}

/** The holding made of `cards`. */
export function toHolding(cards: Iterable<Card>): Holding {
  const out = noCards();
  for (const c of cards) addCard(out, c);
  return out;
}

/** Whether `challenger` beats `current`, the card now winning the trick. */
export function beats(challenger: Card, current: Card, trump: Suit): boolean {
  const suit = suitOf(challenger);
  return suit === suitOf(current) ? challenger > current : suit === trump;
}

/** Compact label such as `J♠`. */
export function cardLabel(card: Card): string {
  return RANK_LABELS[rankOf(card)] + SUIT_GLYPHS[suitOf(card)];
}

/** Spoken name such as `jack of spades`. */
export function cardName(card: Card): string {
  return `${RANK_NAMES[rankOf(card)]} of ${SUIT_NAMES[suitOf(card)]}`;
}

/**
 * Parses a label such as `JS`, `10h` or `2c`.
 * @throws if the text is not a card.
 */
export function parseCard(text: string): Card {
  const s = text.trim().toUpperCase();
  const rank = RANK_LABELS.indexOf(s.slice(0, -1) as (typeof RANK_LABELS)[number]);
  const suit = 'CDHS'.indexOf(s.slice(-1));
  if (rank < 0 || suit < 0) throw new Error(`Not a card: ${text}`);
  return makeCard(suit as Suit, rank);
}

/**
 * Parses a holding written by suit, such as `S:AK4 H:Q102 C:7`. Tens may be
 * written `10` or `T`, and suits left out are empty.
 * @throws if any part is not understood.
 */
export function parseHolding(text: string): Holding {
  const out = noCards();
  for (const part of text.trim().split(/\s+/).filter(Boolean)) {
    const [suit, ranks = ''] = part.split(':');
    for (const r of ranks.replaceAll('T', '10').match(/10|./g) ?? []) addCard(out, parseCard(r + suit));
  }
  return out;
}

/** Suit order for display: trump first when known, then alternating colours. */
export function displaySuits(trump: Suit | null): Suit[] {
  const order: Suit[] = [SPADES, HEARTS, CLUBS, DIAMONDS];
  if (trump === null) return order;
  // Start at trump and go round, so the colours still alternate.
  const at = order.indexOf(trump);
  return [...order.slice(at), ...order.slice(0, at)];
}

/** Orders a hand for display: by {@link displaySuits}, each suit from high to low. */
export function sortForDisplay(hand: Holding, trump: Suit | null): Card[] {
  return displaySuits(trump).flatMap((suit) => {
    const cards: Card[] = [];
    for (let rest = hand[suit]; rest !== 0; rest &= ~(1 << highest(rest))) cards.push(makeCard(suit, highest(rest)));
    return cards;
  });
}
