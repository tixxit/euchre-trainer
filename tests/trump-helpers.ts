import type { Suit } from '../src/engine/cards';
import { handSize, parseCard, parseHolding, toCards, toHolding, type Holding } from '../src/trump/cards';
import { applyAction, SEATS, startHand, type Seat, type TrumpAction, type TrumpDeal, type TrumpState } from '../src/trump/hand';
import { DEFAULT_TRUMP_RULES, type TrumpRules } from '../src/trump/rules';

/**
 * Builds a deal from four holdings by seat. The first five cards of each are
 * the lowest by suit unless `first` names them for a seat.
 */
export function trumpDeal(hands: string[], first: Partial<Record<Seat, string>> = {}): TrumpDeal {
  const sets = hands.map(parseHolding);
  const all = sets.flatMap(toCards);
  if (new Set(all).size !== 52 || sets.some((s) => handSize(s) !== 13)) throw new Error('Not a full deal');
  const five = (seat: Seat): Holding => (first[seat] ? parseHolding(first[seat]) : toHolding(toCards(sets[seat]).slice(0, 5)));
  return { hands: sets, first: SEATS.map(five) };
}

/** A play action from a card label; tens may be written `T`. */
export function play(card: string): TrumpAction {
  return { type: 'play', card: parseCard(card.replace('T', '10')) };
}

/** Starts a hand, names trump and plays `cards` in order. */
export function trumpHand(deal: TrumpDeal, dealer: Seat, suit: Suit, cards = '', rules: TrumpRules = DEFAULT_TRUMP_RULES): TrumpState {
  const h = startHand(rules, dealer, deal);
  applyAction(h, { type: 'pick', suit });
  for (const c of cards.split(' ').filter(Boolean)) applyAction(h, play(c));
  return h;
}

/** Each seat holds a whole suit: clubs, diamonds, hearts and spades for seats 0 to 3. */
export const ONE_SUIT_EACH = ['C', 'D', 'H', 'S'].map((s) => `${s}:AKQJT98765432`);
