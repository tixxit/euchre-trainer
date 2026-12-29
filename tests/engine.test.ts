import { describe, expect, it } from 'vitest';
import {
  beats,
  cardLabel,
  cardPower,
  CLUBS,
  count,
  DIAMONDS,
  effectiveSuit,
  HEARTS,
  JOKER,
  parseCard,
  parseSet,
  SPADES,
  sortForDisplay,
  strongest,
  toCards,
  weakest,
} from '../src/engine/cards';
import { gameWinner, replayHand, scoresAfter } from '../src/engine/game';
import { applyAction, legalActions, pickedUp, playable, randomDeal, startHand, type Action, type Seat } from '../src/engine/hand';
import { seededRng } from '../src/engine/rng';
import { BASELINE_RULES, type Rules } from '../src/engine/rules';
import { dealOf, handAfter, play } from './helpers';

const PASS: Action = { type: 'pass' };
const rules = (over: Partial<Rules>): Rules => ({ ...BASELINE_RULES, ...over });

// Seat 0 deals throughout, so seat 1 leads. Spades up.
const HANDS = ['JC AS 9H 10H 9D', '9S AH KH 9C 10C', 'JS KS AD KD QD', '10S QS QH JH AC'];
const deal = dealOf(HANDS, 'JD');
const spadesDeal = dealOf(['JC AS 9H 10H 9D', '9S AH KH 9C 10C', 'JD KS AD KD QD', '10S QS QH JH AC'], 'JS');

describe('cards', () => {
  it('counts and lists sets, including the joker bit', () => {
    expect(count(parseSet('9C AS JOKER'))).toBe(3);
    expect(toCards(parseSet('AS 9C')).map(cardLabel)).toEqual(['9♣', 'A♠']);
  });

  it('ranks trumps joker, right, left, ace down to nine', () => {
    const order = ['JOKER', 'JS', 'JC', 'AS', 'KS', 'QS', '10S', '9S'].map(parseCard);
    expect(order.map((c) => cardPower(c, SPADES))).toEqual([17, 16, 15, 14, 13, 12, 11, 10]);
  });

  it('treats the left bower as trump and not as its printed suit', () => {
    expect(effectiveSuit(parseCard('JC'), SPADES)).toBe(SPADES);
    expect(effectiveSuit(parseCard('JC'), HEARTS)).toBe(CLUBS);
    expect(beats(parseCard('AC'), parseCard('JC'), SPADES)).toBe(false);
    expect(beats(parseCard('9S'), parseCard('AC'), SPADES)).toBe(true);
    expect(beats(parseCard('AD'), parseCard('9C'), SPADES)).toBe(false);
  });

  it('finds the strongest and weakest of a set', () => {
    const set = parseSet('AD JC 9S');
    expect(strongest(set, SPADES)).toBe(parseCard('JC'));
    expect(weakest(set, SPADES)).toBe(parseCard('AD'));
  });

  it('sorts trumps first for display', () => {
    const sorted = sortForDisplay(parseSet('9S AH JC JS'), SPADES);
    expect(sorted.map(cardLabel)).toEqual(['J♠', 'J♣', '9♠', 'A♥']);
  });
});

describe('dealing', () => {
  it.each([false, true])('deals the whole deck exactly once (joker: %s)', (joker) => {
    const d = randomDeal(rules({ joker }), seededRng(1));
    expect(d.hands.map(count)).toEqual([5, 5, 5, 5]);
    expect(count(d.kitty)).toBe(joker ? 4 : 3);
    const all = d.hands.reduce((a, b) => a | b, 0) | d.kitty | (1 << d.upcard);
    expect(all).toBe(joker ? (1 << 25) - 1 : (1 << 24) - 1);
  });
});

describe('bidding', () => {
  it('goes round the table twice and then sticks the dealer', () => {
    const h = handAfter(deal, 0, Array(7).fill(PASS));
    expect(h.phase).toBe('bid2');
    expect(h.turn).toBe(0);
    expect(legalActions(h)).toEqual(
      [CLUBS, HEARTS, SPADES].flatMap((suit) => [
        { type: 'call', suit, alone: false },
        { type: 'call', suit, alone: true },
      ]),
    );
  });

  it('throws the hand in after eight passes without that rule', () => {
    const h = handAfter(deal, 0, Array(8).fill(PASS), rules({ stickTheDealer: false }));
    expect(h.result).toEqual({ thrownIn: true, winner: null, points: 0, makerTricks: 0, euchred: false });
    expect(scoresAfter([3, 4], h)).toEqual([3, 4]);
  });

  it('gives the dealer the upcard and asks for a discard', () => {
    const h = handAfter(spadesDeal, 0, [PASS, { type: 'order', alone: false }]);
    expect(h.phase).toBe('discard');
    expect(h.turn).toBe(0);
    expect(h.trump).toBe(SPADES);
    expect(h.maker).toBe(2);
    expect(h.hands[0]).toBe(parseSet('JS JC AS 9H 10H 9D'));
    expect(pickedUp(h)).toBe(parseCard('JS'));
    applyAction(h, { type: 'discard', card: parseCard('9D') });
    expect(h.hands[0]).toBe(parseSet('JS JC AS 9H 10H'));
    expect(pickedUp(h)).toBeNull();
    expect(h.phase).toBe('play');
    expect(h.turn).toBe(1);
  });

  it('skips the discard when the dealer sits out', () => {
    const h = handAfter(spadesDeal, 0, [PASS, { type: 'order', alone: true }]);
    expect(h.phase).toBe('play');
    expect(h.turn).toBe(1);
    expect(h.hands[0]).toBe(spadesDeal.hands[0]);
  });

  it('makes the dealer’s partner go alone under the Canadian rule', () => {
    const canadian = rules({ canadianLoner: true });
    const partner = handAfter(spadesDeal, 0, [PASS], canadian);
    expect(legalActions(partner)).toEqual([PASS, { type: 'order', alone: true }]);
    const opponent = handAfter(spadesDeal, 0, [], canadian);
    expect(legalActions(opponent)).toHaveLength(3);
  });
});

describe('play', () => {
  it('requires following the left bower’s effective suit', () => {
    const h = handAfter(spadesDeal, 0, [
      PASS,
      { type: 'order', alone: false },
      { type: 'discard', card: parseCard('9D') },
      play('9C'),
    ]);
    // Seat 2 has no clubs, so anything goes; the spade in hand is not forced.
    expect(h.turn).toBe(2);
    expect(playable(h)).toBe(parseSet('JD KS AD KD QD'));
    applyAction(h, play('QD'));
    expect(h.voids[2]).toBe(1 << CLUBS);
    expect(playable(h)).toBe(parseSet('AC'));
    applyAction(h, play('AC'));
    // The dealer's jack of clubs is a spade now, so it does not have to follow.
    expect(playable(h)).toBe(parseSet('JS JC AS 9H 10H'));
  });

  it('scores a march by a lone caller as four points', () => {
    const lone = dealOf(['9H 10H 9D 10D 9C', 'KH QH KD QD 10C', 'JS JC AS KS QS', 'AH AD AC KC QC'], '9S');
    const h = handAfter(lone, 0, [PASS, { type: 'order', alone: true }]);
    const seats: Seat[] = [];
    while (h.phase === 'play') {
      seats.push(h.turn);
      applyAction(h, legalActions(h)[0]);
    }
    expect(new Set(seats)).toEqual(new Set([1, 2, 3]));
    expect(h.plays).toHaveLength(15);
    expect(h.result).toEqual({ thrownIn: false, winner: 0, points: 4, makerTricks: 5, euchred: false });
  });

  it('offers a lone defence to both defenders and pays four for a euchre', () => {
    const variant = rules({ defendAlone: true });
    const weak = dealOf(['JS JC AS KS QS', 'KH QH KD QD 10C', '9H 10H 9D 10D 9C', 'AH AD AC KC QC'], '9S');
    const h = handAfter(weak, 1, Array(4).fill(PASS), variant);
    applyAction(h, { type: 'call', suit: HEARTS, alone: true });
    expect(h.phase).toBe('defend');
    expect(h.turn).toBe(3);
    applyAction(h, { type: 'defend', alone: false });
    expect(h.turn).toBe(1);
    applyAction(h, { type: 'defend', alone: true });
    expect(h.sitting).toBe((1 << 0) | (1 << 3));
    while (h.phase === 'play') applyAction(h, legalActions(h)[0]);
    expect(h.plays).toHaveLength(10);
    expect(h.result!.euchred).toBe(h.result!.makerTricks < 3);
    expect(h.result!.points).toBe(h.result!.euchred ? 4 : h.result!.makerTricks === 5 ? 4 : 1);
  });

  it.each([rules({}), rules({ joker: true, stickTheDealer: false }), rules({ canadianLoner: true, defendAlone: true })])(
    'survives random legal play and always takes five tricks',
    (r) => {
      const rng = seededRng(7);
      for (let n = 0; n < 500; n++) {
        const h = startHand(r, (n & 3) as Seat, randomDeal(r, rng));
        while (h.phase !== 'done') {
          const options = legalActions(h);
          applyAction(h, options[(rng() * options.length) | 0]);
        }
        if (h.result!.thrownIn) continue;
        expect(h.tricks[0] + h.tricks[1]).toBe(5);
        expect(count(h.played)).toBe(h.plays.length);
      }
    },
  );
});

describe('games', () => {
  it('replays a record to any step', () => {
    const record = {
      dealer: 0 as Seat,
      deal: spadesDeal,
      actions: [PASS, { type: 'order', alone: false } as Action, { type: 'discard', card: parseCard('9D') } as Action],
      scoresBefore: [0, 0] as [number, number],
    };
    expect(replayHand(BASELINE_RULES, record, 1).phase).toBe('bid1');
    expect(replayHand(BASELINE_RULES, record).phase).toBe('play');
  });

  it('rejects an illegal recording', () => {
    const record = { dealer: 0 as Seat, deal, actions: [play('9S')], scoresBefore: [0, 0] as [number, number] };
    expect(() => replayHand(BASELINE_RULES, record)).toThrow('Illegal recorded action at step 0');
  });

  it('declares a winner at the target', () => {
    expect(gameWinner(BASELINE_RULES, [9, 9])).toBe(null);
    expect(gameWinner(BASELINE_RULES, [9, 10])).toBe(1);
  });
});

it('keeps diamonds and hearts as each other’s left bower', () => {
  expect(effectiveSuit(parseCard('JD'), HEARTS)).toBe(HEARTS);
  expect(effectiveSuit(JOKER, DIAMONDS)).toBe(DIAMONDS);
});
