import { describe, expect, it } from 'vitest';
import { CLUBS, DIAMONDS, HEARTS, SPADES, SUITS } from '../src/engine/cards';
import { seededRng } from '../src/engine/rng';
import {
  above,
  ACE,
  beats,
  cardLabel,
  cardName,
  handSize,
  highest,
  lowest,
  makeCard,
  parseCard,
  parseHolding,
  size,
  sortForDisplay,
  toCards,
} from '../src/trump/cards';
import { gameWinner, nextDealer, replayHand, scoresAfter } from '../src/trump/game';
import {
  applyAction,
  cloneHand,
  forcedCard,
  isLegal,
  legalActions,
  playable,
  randomDeal,
  rightOf,
  SEATS,
  shownVoids,
  startHand,
  teamOf,
  unseenBy,
  type Seat,
  type TrumpState,
} from '../src/trump/hand';
import { DEFAULT_TRUMP_RULES, type TrumpRules } from '../src/trump/rules';
import { ONE_SUIT_EACH, play, trumpDeal, trumpHand } from './trump-helpers';

/** Plays the lowest legal card until the hand ends. */
function playLow(h: TrumpState): TrumpState {
  while (h.phase === 'play') applyAction(h, { type: 'play', card: toCards(playable(h))[0] });
  return h;
}

describe('cards', () => {
  it('number all 52 cards once and read back their labels', () => {
    for (let c = 0; c < 52; c++) {
      const label = cardLabel(c);
      const suit = 'CDHS'['♣♦♥♠'.indexOf(label.slice(-1))];
      expect(parseCard(label.slice(0, -1) + suit)).toBe(c);
    }
    expect(cardName(parseCard('10H'))).toBe('ten of hearts');
    expect(() => parseCard('1H')).toThrow('Not a card: 1H');
  });

  it('measure sets of ranks', () => {
    const ranks = parseHolding('S:AJ4')[SPADES];
    expect([size(ranks), highest(ranks), lowest(ranks)]).toEqual([3, ACE, 2]);
    expect(above(ranks, 2)).toBe(parseHolding('S:AJ')[SPADES]);
    expect(above(ranks, ACE)).toBe(0);
  });

  it('rank aces high, and any trump above any other suit', () => {
    const b = (x: string, y: string): boolean => beats(parseCard(x), parseCard(y), HEARTS);
    expect(b('AS', 'KS')).toBe(true);
    expect(b('2S', 'AS')).toBe(false);
    expect(b('2H', 'AS')).toBe(true);
    expect(b('AS', '2H')).toBe(false);
    expect(b('AC', '2S')).toBe(false);
    expect(b('3H', '2H')).toBe(true);
  });

  it('sort with trump first and colours alternating', () => {
    const hand = parseHolding('C:92 D:A H:10K S:3');
    expect(sortForDisplay(hand, null).map(cardLabel)).toEqual(['3♠', 'K♥', '10♥', '9♣', '2♣', 'A♦']);
    expect(sortForDisplay(hand, CLUBS).map(cardLabel)).toEqual(['9♣', '2♣', 'A♦', '3♠', 'K♥', '10♥']);
  });
});

describe('dealing and picking', () => {
  it('deals every card once, with the first five among the thirteen', () => {
    const deal = randomDeal(seededRng(4));
    expect(deal.hands.flatMap(toCards).sort((a, b) => a - b)).toEqual(Array.from({ length: 52 }, (_, i) => i));
    for (const s of SEATS) {
      expect(handSize(deal.first[s])).toBe(5);
      for (const suit of SUITS) expect(deal.first[s][suit] & ~deal.hands[s][suit]).toBe(0);
    }
  });

  it('asks the player on the dealer’s right, who sees five cards and then thirteen', () => {
    const h = startHand(DEFAULT_TRUMP_RULES, 0, randomDeal(seededRng(4)));
    expect([h.picker, h.turn, h.phase]).toEqual([3, 3, 'pick']);
    expect(h.hands.map(handSize)).toEqual([5, 5, 5, 5]);
    expect(legalActions(h)).toEqual(SUITS.map((suit) => ({ type: 'pick', suit })));
    applyAction(h, { type: 'pick', suit: HEARTS });
    expect([h.trump, h.turn, h.phase]).toEqual([HEARTS, 3, 'play']);
    expect(h.hands.map(handSize)).toEqual([13, 13, 13, 13]);
  });

  it('allows a redeal only under that rule, with nothing above a ten', () => {
    const rules = { ...DEFAULT_TRUMP_RULES, weakRedeal: true };
    const rest = { 0: 'C:AKQJT' } as const;
    const weak = trumpDeal(ONE_SUIT_EACH, { ...rest, 3: 'S:T9876' });
    const strong = trumpDeal(ONE_SUIT_EACH, { ...rest, 3: 'S:J9876' });
    expect(isLegal(startHand(rules, 0, weak), { type: 'redeal' })).toBe(true);
    expect(isLegal(startHand(rules, 0, strong), { type: 'redeal' })).toBe(false);
    expect(isLegal(startHand(DEFAULT_TRUMP_RULES, 0, weak), { type: 'redeal' })).toBe(false);
    const h = startHand(rules, 0, weak);
    applyAction(h, { type: 'redeal' });
    expect(h.result).toEqual({ redealt: true, winner: null, points: 0, straight: false });
    expect(scoresAfter([2, 3], h)).toEqual([2, 3]);
    expect(nextDealer(h)).toBe(0);
  });
});

describe('play', () => {
  const deal = trumpDeal(['C:AKQ D:432 H:5432 S:432', 'C:432 D:AKQ H:876 S:8765', 'C:8765 D:765 H:AKQ S:JT9', 'C:JT9 D:JT98 H:JT9 S:AKQ']);

  it('goes to the right, starting with the picker', () => {
    const h = trumpHand(deal, 0, HEARTS, 'AS JS 5S 2S');
    expect(h.playSeats).toEqual([3, 2, 1, 0]);
    expect(h.trickWinners).toEqual([3]);
    expect([h.turn, h.tricks]).toEqual([3, [0, 1]]);
  });

  it('makes players follow suit when they can, and notes when they cannot', () => {
    const h = trumpHand(deal, 0, HEARTS, 'AS');
    expect(playable(h)).toEqual(parseHolding('S:JT9'));
    const late = trumpHand(deal, 0, HEARTS, 'AS JS 5S 2S KS TS 6S 3S QS 9S 7S 4S JD 5D QD 2D 8S');
    expect(late.turn).toBe(0);
    expect(playable(late)).toEqual(parseHolding('C:AKQ D:43 H:5432'));
    applyAction(late, play('2H'));
    expect(shownVoids(late, 0)).toEqual([SPADES]);
    expect(shownVoids(late, 3)).toEqual([]);
  });

  it('gives the trick to the highest trump, else the highest card led', () => {
    const h = trumpHand(deal, 0, HEARTS, 'AS JS 5S 2S KS TS 6S 3S QS 9S 7S 4S JD 5D QD 2D 8S 2H');
    applyAction(h, play('9C'));
    applyAction(h, play('QH'));
    expect(h.trickWinners).toEqual([3, 3, 3, 1, 2]);
    expect(h.tricks).toEqual([1, 4]);
  });

  it('knows a forced card', () => {
    const h = trumpHand(trumpDeal(ONE_SUIT_EACH), 0, SPADES);
    expect(forcedCard(h)).toBeNull();
    const single = trumpDeal(['C:AKQJT9876543 S:2', 'D:AKQJT98765432', 'H:AKQJT98765432', 'C:2 S:AKQJT9876543']);
    const after = trumpHand(single, 0, HEARTS, 'AS 2H 2D');
    expect(forcedCard(after)).toBe(parseCard('2S'));
  });

  it('tracks the cards a player has not seen', () => {
    const h = trumpHand(deal, 0, HEARTS, 'AS JS');
    expect(unseenBy(h, 0)).toEqual(parseHolding('C:JT98765432 D:AKQJT98765 H:AKQJT9876 S:KQT98765'));
  });

  it('does not let a copy change the original', () => {
    const h = trumpHand(deal, 0, HEARTS, 'AS');
    const before = JSON.stringify(h);
    playLow(cloneHand(h));
    expect(JSON.stringify(h)).toBe(before);
  });
});

describe('winning a hand', () => {
  const sweep = trumpDeal(ONE_SUIT_EACH);
  const result = (rules: Partial<TrumpRules>, dealer: Seat = 0): TrumpState =>
    playLow(trumpHand(sweep, dealer, SPADES, '', { ...DEFAULT_TRUMP_RULES, ...rules }));

  it('stops at seven tricks for 1 point', () => {
    const h = result({});
    expect(h.tricks).toEqual([0, 7]);
    expect(h.result).toEqual({ redealt: false, winner: 1, points: 1, straight: true });
    expect(h.plays).toHaveLength(28);
  });

  it('pays 2 for seven straight under that rule', () => {
    expect(result({ sevenStraight: true }).result).toEqual({ redealt: false, winner: 1, points: 2, straight: true });
  });

  it('plays on for all thirteen under that rule, for 3 points', () => {
    const h = result({ sevenStraight: true, allThirteen: true });
    expect(h.tricks).toEqual([0, 13]);
    expect(h.result!.points).toBe(3);
  });

  it('ends the bid for thirteen at the first lost trick, keeping the seven-straight bonus', () => {
    // Seat 3 has the eight top spades, then must lead a losing club.
    const deal = trumpDeal(['C:AKQJT987 D:65432', 'C:65 D:AKQJT98 S:6543', 'D:7 H:AKQJT9876543', 'C:432 H:2 S:AKQJT9872']);
    const line = 'AS 3H 3S 2D KS 4H 4S 3D QS 5H 5S 4D JS 6H 6S 5D TS 7H 8D 6D 9S 8H 9D 7C 8S 9H TD 8C 2C TH 5C 9C';
    for (const [rules, points] of [[{}, 1], [{ sevenStraight: true }, 2]] as const) {
      const h = trumpHand(deal, 0, SPADES, line, { ...DEFAULT_TRUMP_RULES, allThirteen: true, ...rules });
      expect(h.tricks).toEqual([1, 7]);
      expect(h.result).toEqual({ redealt: false, winner: 1, points, straight: true });
    }
  });

  it('keeps the dealer while the picker’s side wins, and moves right when it loses', () => {
    expect(nextDealer(result({}))).toBe(0);
    // Seat 1 picks for dealer 2 but names seat 0's suit, and loses.
    const lost = playLow(trumpHand(sweep, 2, CLUBS));
    expect(lost.picker).toBe(1);
    expect(lost.result!.winner).toBe(0);
    expect(nextDealer(lost)).toBe(1);
    expect(rightOf(1)).toBe(0);
  });

  it('adds up scores and ends the game at the target', () => {
    const h = result({});
    expect(scoresAfter([3, 6], h)).toEqual([3, 7]);
    expect(gameWinner(DEFAULT_TRUMP_RULES, [3, 7])).toBe(1);
    expect(gameWinner(DEFAULT_TRUMP_RULES, [6, 6])).toBeNull();
  });
});

describe('random hands', () => {
  it.each([false, true])('end with a winner and replay exactly (bonuses: %s)', (bonus) => {
    const rules = { ...DEFAULT_TRUMP_RULES, sevenStraight: bonus, allThirteen: bonus };
    const rng = seededRng(8);
    for (let n = 0; n < 200; n++) {
      const dealer = (n & 3) as Seat;
      const deal = randomDeal(rng);
      const h = startHand(rules, dealer, deal);
      const actions = [];
      while (h.phase !== 'done') {
        const options = legalActions(h);
        const a = options[(rng() * options.length) | 0];
        actions.push(a);
        applyAction(h, a);
      }
      const winner = h.result!.winner!;
      const playedOn = bonus && h.result!.straight;
      // Playing on ends at the first lost trick, or with all thirteen.
      if (playedOn) expect(h.tricks[1 - winner]).toBe(h.tricks[winner] === 13 ? 0 : 1);
      else expect(h.tricks[winner]).toBe(7);
      expect(h.tricks[1 - winner]).toBeLessThan(7);
      expect(h.trickWinners.filter((s) => teamOf(s) === winner)).toHaveLength(h.tricks[winner]);
      expect(replayHand(rules, { dealer, deal, actions, scoresBefore: [0, 0] })).toEqual(h);
    }
  });

  it('rejects an illegal recorded action', () => {
    const record = { dealer: 0 as Seat, deal: trumpDeal(ONE_SUIT_EACH), actions: [play('2C')], scoresBefore: [0, 0] as [number, number] };
    expect(() => replayHand(DEFAULT_TRUMP_RULES, record)).toThrow('Illegal recorded action at step 0');
  });
});

it('makes cards from suit and rank', () => {
  expect(cardLabel(makeCard(DIAMONDS, ACE))).toBe('A♦');
});
