import { describe, expect, it } from 'vitest';
import { HEARTS, SPADES, SUITS } from '../src/engine/cards';
import { seededRng } from '../src/engine/rng';
import { analyze, bestAction, equalCards, isForced } from '../src/trump/analyze';
import { addCard, cardLabel, handSize, noCards, parseHolding, toCards } from '../src/trump/cards';
import { accuracy, gradeOption, skillOf } from '../src/trump/grade';
import { applyAction, isLegal, randomDeal, SEATS, startHand, unseenBy, type Seat, type TrumpState } from '../src/trump/hand';
import { decide, TRUMP_PERSONAS, trumpPersonaById } from '../src/trump/personas';
import { pickLikelihood, pickScore, pickValue } from '../src/trump/picking';
import { chooseAction, chooseCard, choosePick, SOLID } from '../src/trump/policy';
import { DEFAULT_TRUMP_RULES, type TrumpRules } from '../src/trump/rules';
import { Dealer, redact, sampleWorlds } from '../src/trump/sampler';
import { TrumpWinTable, trumpWinTable } from '../src/trump/winprob';
import { play, trumpDeal, trumpHand } from './trump-helpers';

const ALL_RULES: TrumpRules[] = [
  DEFAULT_TRUMP_RULES,
  { target: 5, sevenStraight: true, allThirteen: true, weakRedeal: true },
];

/** Plays hands with sound play, visiting every decision. */
function visitDecisions(rules: TrumpRules, hands: number, seed: number, visit: (h: TrumpState) => void): void {
  const rng = seededRng(seed);
  for (let n = 0; n < hands; n++) {
    const h = startHand(rules, (n & 3) as Seat, randomDeal(rng));
    while (h.phase !== 'done') {
      visit(h);
      applyAction(h, chooseAction(h, SOLID, rng));
    }
  }
}

/** Seat 3 picks for dealer 0. Seat 2 is next to play, then seats 1 and 0. */
const DEAL = trumpDeal(['C:AKQ D:432 H:5432 S:432', 'C:432 D:AKQ H:876 S:8765', 'C:8765 D:765 H:AKQ S:JT9', 'C:JT9 D:JT98 H:JT9 S:AKQ']);

describe('picking', () => {
  it('puts length first, and uses high cards to break ties', () => {
    expect(pickValue(parseHolding('S:432 H:AK'), SPADES)).toBeGreaterThan(pickValue(parseHolding('S:432 H:AK'), HEARTS));
    expect(pickValue(parseHolding('S:K2 H:32 C:4'), SPADES)).toBeGreaterThan(pickValue(parseHolding('S:K2 H:32 C:4'), HEARTS));
  });

  it('tells how likely a suit was to be named', () => {
    const five = parseHolding('S:AK32 D:4');
    const chances = SUITS.map((s) => pickLikelihood(five, s));
    expect(chances[SPADES]).toBeGreaterThan(0.98);
    // Each suit has a floor of 1%, and the other 99% is shared out.
    expect(chances.reduce((a, b) => a + b, 0)).toBeCloseTo(1.03, 10);
  });

  it('lets Lou chase high cards where Bea counts length', () => {
    const five = parseHolding('H:AK S:432');
    const pick = (id: string): unknown => choosePick({ ...startHand(DEFAULT_TRUMP_RULES, 0, DEAL), hands: SEATS.map(() => five) }, { ...trumpPersonaById(id).style, misjudgement: 0 }, seededRng(1));
    expect(pick('lou')).toEqual({ type: 'pick', suit: HEARTS });
    expect(pick('bea')).toEqual({ type: 'pick', suit: SPADES });
    expect(pickScore(five, SPADES, 'length')).toBeCloseTo(0.302, 10);
  });
});

describe('policy', () => {
  it.each(ALL_RULES)('always chooses a legal action for every character (%o)', (rules) => {
    visitDecisions(rules, 60, 3, (h) => {
      const rng = seededRng(h.plays.length + 1);
      for (const p of TRUMP_PERSONAS.filter((x) => !x.engineLayouts)) {
        const a = decide(p, h, [0, 0], rng);
        if (!isLegal(h, a)) throw new Error(`${p.id} chose ${JSON.stringify(a)}`);
      }
    });
  });

  it('never depends on hidden cards', () => {
    visitDecisions(ALL_RULES[1], 60, 4, (h) => {
      expect(chooseAction(redact(h, h.turn), SOLID, seededRng(1))).toEqual(chooseAction(h, SOLID, seededRng(1)));
    });
  });

  const choice = (cards: string, trump = HEARTS): string => cardLabel(chooseCard(trumpHand(DEAL, 0, trump, cards), SOLID, seededRng(1)));

  it('plays low in second seat, and wins cheaply in last', () => {
    // Diamonds led: seat 2 has 765, seat 1 AKQ, seat 0 432.
    expect(choice('JD')).toBe('5♦');
    expect(choice('JD 5D')).toBe('Q♦');
    // Clubs led: seat 0 plays last with AKQ.
    expect(choice('JC 5C 2C')).toBe('Q♣');
  });

  it('leaves partner’s winner alone', () => {
    // Seat 1's king wins over seat 3; seat 3 is its partner, so look from seat 0's side too.
    expect(choice('JD 5D QD')).toBe('2♦');
    expect(choice('AS 9S')).toBe('5♠');
  });

  it('trumps in when out of the suit led', () => {
    expect(choice('AS 9S 5S 2S KS 10S 6S 3S QS JS 7S 4S JD 5D QD 2D 8S')).toBe('2♥');
  });

  it('draws trump as the picker with the top ones', () => {
    const deal = trumpDeal(['C:AKQJ D:432 H:432 S:432', 'C:T98 D:AKQ H:765 S:8765', 'C:7654 D:JT9 H:T98 S:JT9', 'C:32 D:8765 H:AKQJ S:AKQ']);
    expect(cardLabel(chooseCard(trumpHand(deal, 0, HEARTS), SOLID, seededRng(1)))).toBe('J♥');
  });
});

describe('the end of a hand', () => {
  /** Seat 0 leads with two cards left each, holding the last trump and a loser. */
  const ending = (tricks: number[]): TrumpState => {
    const h = trumpHand(DEAL, 1, HEARTS);
    const hands = ['H:2 C:3', 'D:AK', 'D:QJ', 'C:A D:2'].map(parseHolding);
    const played = SUITS.map((s) => 0x1fff & ~hands.reduce((set, hand) => set | hand[s], 0));
    return { ...h, hands, played, tricks, turn: 0 };
  };

  it('cashes a sure trump when one more lost trick would end it', () => {
    expect(cardLabel(chooseCard(ending([5, 6]), SOLID, seededRng(1)))).toBe('2♥');
    // Otherwise the trump can wait, since it wins a trick whenever it is played.
    expect(cardLabel(chooseCard(ending([6, 5]), SOLID, seededRng(1)))).toBe('3♣');
  });
});

describe('dealing hidden cards', () => {
  it('counts the possible deals exactly', () => {
    // Four cards to hands of 2, 1 and 1: 4! / 2! = 12.
    expect(new Dealer(parseHolding('S:AK H:AK'), [2, 1, 1], [0, 0, 0]).deals).toBe(12);
    // If the first hand has no spades it must hold both hearts: 2 ways.
    expect(new Dealer(parseHolding('S:AK H:AK'), [2, 1, 1], [1 << SPADES, 0, 0]).deals).toBe(2);
    // If only the first hand can hold spades it takes both, and the hearts go either way.
    expect(new Dealer(parseHolding('S:AK H:AK'), [2, 1, 1], [0, 1 << SPADES, 1 << SPADES]).deals).toBe(2);
    expect(new Dealer(parseHolding('S:AK H:AK'), [1, 2, 1], [0, 1 << SPADES, 1 << SPADES]).deals).toBe(0);
  });

  it('makes every possible deal equally likely', () => {
    const dealer = new Dealer(parseHolding('S:AK H:A C:2'), [2, 1, 1], [0, 1 << SPADES, 0]);
    const seen = new Map<string, number>();
    const rng = seededRng(6);
    const n = 30000;
    for (let i = 0; i < n; i++) {
      const key = JSON.stringify(dealer.deal(rng));
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    expect(seen.size).toBe(dealer.deals);
    for (const times of seen.values()) expect(Math.abs(times / n - 1 / dealer.deals)).toBeLessThan(0.012);
  });
});

describe('sampling', () => {
  it('builds full layouts that fit everything seen', () => {
    const rng = seededRng(2);
    visitDecisions(DEFAULT_TRUMP_RULES, 12, 5, (h) => {
      const seat = h.turn;
      for (const w of sampleWorlds(h, seat, 5, rng)) {
        expect(w.hands[seat]).toEqual(h.hands[seat]);
        if (h.phase === 'pick') {
          expect(w.deal.hands.flatMap(toCards).sort((a, b) => a - b)).toEqual(Array.from({ length: 52 }, (_, i) => i));
          for (const s of SUITS) expect(h.hands[seat][s] & ~w.deal.hands[seat][s]).toBe(0);
          continue;
        }
        expect(w.hands.map(handSize)).toEqual(h.hands.map(handSize));
        const hidden = noCards();
        for (const s of SEATS) if (s !== seat) toCards(w.hands[s]).forEach((c) => addCard(hidden, c));
        expect(hidden).toEqual(unseenBy(h, seat));
        for (const s of SEATS) for (const suit of SUITS) if ((h.voids[s] >> suit) & 1) expect(w.hands[s][suit]).toBe(0);
      }
    });
  });

  it('gives the picker more of the trump they named', () => {
    const h = trumpHand(DEAL, 0, HEARTS, 'JD');
    const worlds = sampleWorlds(h, 2, 4000, seededRng(1));
    const average = (seat: Seat): number => worlds.reduce((sum, w) => sum + toCards(w.hands[seat]).filter((c) => c >= 26 && c < 39).length, 0) / worlds.length;
    // Ten hearts are hidden, so a hand drawn blindly would have about 3.2.
    expect(average(3)).toBeGreaterThan(4);
    expect(average(0)).toBeLessThan(3.2);
    expect(average(3) + average(0) + average(1)).toBeCloseTo(10, 10);
  });

  it('is not influenced by the true hidden cards', () => {
    visitDecisions(DEFAULT_TRUMP_RULES, 3, 9, (h) => {
      const view = redact(h, h.turn);
      expect(sampleWorlds(view, h.turn, 3, seededRng(1))).toEqual(sampleWorlds(h, h.turn, 3, seededRng(1)));
    });
  });
});

describe('analysis', () => {
  it('groups touching cards, but not across a card on the table', () => {
    const labels = (h: TrumpState): string[][] => equalCards(h).map((g) => g.map(cardLabel));
    expect(labels(trumpHand(DEAL, 0, HEARTS, 'JD 5D'))).toEqual([['Q♦', 'K♦', 'A♦']]);
    const split = trumpDeal(['C:AKQ D:432 H:5432 S:432', 'C:432 D:AKQ H:876 S:8765', 'C:8765 D:765 H:AKQ S:KT9', 'C:JT9 D:JT98 H:JT9 S:AQJ']);
    expect(labels(trumpHand(split, 0, HEARTS, 'QS'))).toEqual([['9♠', '10♠'], ['K♠']]);
  });

  it('covers every legal action, best first, with sane numbers', () => {
    for (const rules of ALL_RULES) {
      visitDecisions(rules, 2, 7, (h) => {
        if (isForced(h)) return;
        const a = analyze(h, [1, 2], { layouts: 40 });
        expect(a.options[0].cost).toBe(0);
        for (const o of a.options) {
          expect(isLegal(h, o.action)).toBe(true);
          expect(o.cost).toBeGreaterThanOrEqual(0);
          for (const p of [o.winHand, o.winGame, o.straight, o.straightAgainst, o.winsTrick]) {
            expect(p).toBeGreaterThanOrEqual(0);
            expect(p).toBeLessThanOrEqual(1);
          }
        }
        const costs = a.options.map((o) => o.cost);
        expect(costs).toEqual([...costs].sort((x, y) => x - y));
      });
    }
  });

  it('measures cost as the chance of the hand given up when there are no bonuses', () => {
    const a = analyze(trumpHand(DEAL, 0, HEARTS, 'JD'), [3, 2], { layouts: 400 });
    for (const o of a.options) expect(o.cost).toBeCloseTo(a.options[0].winHand - o.winHand, 10);
  });

  it('gives the same answer for the same seed, without the hidden cards', () => {
    const h = trumpHand(DEAL, 0, HEARTS, 'JD');
    expect(analyze(redact(h, 2), [0, 0], { layouts: 100 })).toEqual(analyze(h, [0, 0], { layouts: 100 }));
  });

  it('recommends a redeal only when the cards are worse than average', () => {
    const rules = { ...DEFAULT_TRUMP_RULES, weakRedeal: true };
    const weak = trumpDeal(['C:AKQJT98 D:AKQJT9', 'C:76 D:87 H:AKQJT9 S:AKQ', 'C:54 D:65 H:87 S:JT98765', 'C:32 D:432 H:65432 S:432'], { 3: 'C:32 D:2 H:2 S:2' });
    expect(bestAction(startHand(rules, 0, weak), [0, 0], { layouts: 400 })).toEqual({ type: 'redeal' });
    const long = trumpDeal(['C:AKQJT98 D:AKQJT9', 'C:76 D:87 H:AKQJT9 S:AKQ', 'C:54 D:65 H:87 S:JT98765', 'C:32 D:432 H:65432 S:432'], { 3: 'H:65432' });
    expect(bestAction(startHand(rules, 0, long), [0, 0], { layouts: 400 })).toEqual({ type: 'pick', suit: HEARTS });
  });
});

describe('grading', () => {
  const option = (cost: number, costError = 0) => ({ action: play('2C'), winHand: 0, winGame: 0, cost, costError, straight: 0, straightAgainst: 0, winsTrick: 0 });

  it('follows the cost, with the benefit of the doubt', () => {
    expect([0, 0.02, 0.05, 0.1, 0.2].map((c) => gradeOption(option(c)))).toEqual(['best', 'fine', 'inaccuracy', 'mistake', 'blunder']);
    expect(gradeOption(option(0.07, 0.02))).toBe('inaccuracy');
  });

  it('turns costs into accuracy', () => {
    expect(accuracy([])).toBe(100);
    expect(accuracy([0, 0])).toBe(100);
    expect(accuracy([0.1])).toBeCloseTo(44.9329, 4);
  });

  it('sorts decisions by skill', () => {
    expect(skillOf(startHand(DEFAULT_TRUMP_RULES, 0, DEAL))).toBe('picking');
    expect(skillOf(trumpHand(DEAL, 0, HEARTS))).toBe('leading');
    expect(skillOf(trumpHand(DEAL, 0, HEARTS, 'JD'))).toBe('following');
    expect(skillOf(trumpHand(DEAL, 0, HEARTS, 'AS 9S 5S 2S KS 10S 6S 3S QS JS 7S 4S JD 5D QD 2D 8S'))).toBe('void');
  });
});

describe('winning chances', () => {
  it('match a race worked out by hand', () => {
    const rates = { pickerWins: 0.6, pickerStraight: 0.1, pickerAll: 0.01, othersStraight: 0.05, othersAll: 0.01 };
    const t = new TrumpWinTable({ ...DEFAULT_TRUMP_RULES, target: 2 }, rates);
    expect(t.whenPicking(1, 1)).toBeCloseTo(0.6, 10);
    // Win and pick again at 2, or lose and need both of the next hands from the other side's pick.
    expect(t.whenPicking(1, 0)).toBeCloseTo(0.6 + 0.4 * 0.4, 10);
    expect(t.whenPicking(0, 1)).toBeCloseTo(0.6 * 0.6, 10);
    expect(t.whenPicking(0, 0)).toBeCloseTo(0.6 * 0.76 + 0.4 * (1 - 0.76), 10);
    // With the bonus, seven straight wins from behind at once.
    const bonus = new TrumpWinTable({ ...DEFAULT_TRUMP_RULES, target: 2, sevenStraight: true }, rates);
    expect(bonus.whenPicking(0, 1)).toBeCloseTo(0.1 + 0.5 * 0.6, 10);
  });

  it('give both sides chances that add to one', () => {
    for (const rules of ALL_RULES) {
      const t = trumpWinTable(rules);
      expect(t.chance(0, [2, 3], 1) + t.chance(1, [2, 3], 1)).toBeCloseTo(1, 10);
      expect(t.chance(0, [rules.target, 0], 1)).toBe(1);
    }
  });
});

it('knows every character, and falls back to the textbook player', () => {
  expect(TRUMP_PERSONAS.map((p) => p.id)).toEqual(['riley', 'ned', 'lou', 'bea', 'dot', 'mack', 'pat', 'sage']);
  for (const p of TRUMP_PERSONAS) expect(p.tagline.length).toBeGreaterThan(10);
  expect(trumpPersonaById('nobody').id).toBe('pat');
});
