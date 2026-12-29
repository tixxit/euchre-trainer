/** Setting up bidding situations by hand for the lab. */
import { bit, count, type Card, type CardSet } from '../engine/cards';
import { applyAction, startHand, type HandState, type Seat } from '../engine/hand';
import { printedSuit } from '../engine/cards';
import type { Rules } from '../engine/rules';

/** A bidding question: these five cards, this upcard, this seat. */
export interface BidSetup {
  hand: CardSet;
  upcard: Card;
  /** 0 for the seat left of the dealer up to 3 for the dealer. */
  position: number;
  round: 1 | 2;
}

/**
 * The state in which seat 0 faces the bid, everyone before having passed.
 * Other players' cards are left blank, which the analysis fills in.
 * @throws if the hand is not five cards or contains the upcard.
 */
export function bidState(rules: Rules, setup: BidSetup): HandState {
  if (count(setup.hand) !== 5) throw new Error('A hand has five cards');
  if (setup.hand & bit(setup.upcard)) throw new Error('The upcard cannot be in the hand');
  const dealer = ((3 - setup.position) & 3) as Seat;
  const h = startHand(rules, dealer, {
    hands: [setup.hand, 0, 0, 0],
    upcard: setup.upcard,
    upSuit: printedSuit(setup.upcard),
    kitty: 0,
  });
  const passes = setup.position + (setup.round === 2 ? 4 : 0);
  for (let i = 0; i < passes; i++) applyAction(h, { type: 'pass' });
  return h;
}
