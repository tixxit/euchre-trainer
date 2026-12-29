import { JOKER, makeCard, parseCard, parseSet, printedSuit, type Card, type Suit } from '../src/engine/cards';
import { applyAction, deckFor, startHand, type Action, type Deal, type HandState, type Seat } from '../src/engine/hand';
import { BASELINE_RULES, type Rules } from '../src/engine/rules';

/** Builds a deal from card labels, with the unused cards as the kitty. */
export function dealOf(hands: string[], upcard: string, rules: Rules = BASELINE_RULES, upSuit?: Suit): Deal {
  const sets = hands.map(parseSet);
  const up = parseCard(upcard);
  const used = sets.reduce((a, b) => a | b, 0) | (1 << up);
  return {
    hands: sets,
    upcard: up,
    upSuit: upSuit ?? (up === JOKER ? 0 : printedSuit(up)),
    kitty: deckFor(rules) & ~used,
  };
}

/** A play action from a card label. */
export function play(card: string): Action {
  return { type: 'play', card: parseCard(card) };
}

/** Starts a hand and applies `actions` in order. */
export function handAfter(deal: Deal, dealer: Seat, actions: Action[], rules: Rules = BASELINE_RULES): HandState {
  const h = startHand(rules, dealer, deal);
  for (const a of actions) applyAction(h, a);
  return h;
}

/** Card id from suit and rank indices, for loops. */
export function card(suit: Suit, rank: number): Card {
  return makeCard(suit, rank);
}
