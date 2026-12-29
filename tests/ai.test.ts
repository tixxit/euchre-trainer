import { describe, expect, it } from 'vitest';
import { analyze, isForced } from '../src/ai/analyze';
import { customaryDiscard, trained } from '../src/ai/bidding';
import { factsFor } from '../src/ai/facts';
import { explain, describeHand, signed } from '../src/ai/explain';
import { accuracy, gradeOption, skillOf } from '../src/ai/grade';
import { decide, PERSONAS } from '../src/ai/personas';
import { chooseAction, SOLID } from '../src/ai/policy';
import { redact, sampleWorlds } from '../src/ai/sampler';
import { solveTricks } from '../src/ai/solver';
import { WinTable, winTable } from '../src/ai/winprob';
import { bit, cardLabel, count, parseCard, parseSet, SPADES, HEARTS, suitSet, SUITS } from '../src/engine/cards';
import {
  applyAction,
  cloneHand,
  deckFor,
  isLegal,
  legalActions,
  randomDeal,
  SEATS,
  startHand,
  type Action,
  type HandState,
  type Seat,
} from '../src/engine/hand';
import { seededRng } from '../src/engine/rng';
import { BASELINE_RULES, PRESETS, type Rules } from '../src/engine/rules';
import { dealOf, handAfter, play } from './helpers';

const PASS: Action = { type: 'pass' };
const ALL_RULES: Rules[] = [
  ...PRESETS.map((p) => p.rules),
  { target: 10, stickTheDealer: true, joker: true, canadianLoner: true, defendAlone: true },
];

/** Plays random hands with solid bidding and visits every decision. */
function visitDecisions(rules: Rules, hands: number, seed: number, visit: (h: HandState) => void): void {
  const rng = seededRng(seed);
  for (let n = 0; n < hands; n++) {
    const h = startHand(rules, (n & 3) as Seat, randomDeal(rules, rng));
    while (h.phase !== 'done') {
      visit(h);
      const options = legalActions(h);
      const wild = rng() < 0.25;
      applyAction(h, wild ? options[(rng() * options.length) | 0] : chooseAction(h, SOLID, rng));
    }
  }
}

describe('policy', () => {
  it.each(ALL_RULES)('always chooses a legal action (%o)', (rules) => {
    visitDecisions(rules, 300, 3, (h) => {
      const rng = seededRng(h.plays.length + 1);
      for (const p of PERSONAS.filter((x) => !x.engineLayouts)) {
        const a = decide(p, h, [0, 0], rng);
        if (!isLegal(h, a)) throw new Error(`${p.id} chose ${JSON.stringify(a)}`);
      }
    });
  });

  it('never depends on cards the player cannot see', () => {
    visitDecisions(ALL_RULES[4], 200, 4, (h) => {
      const view = redact(h, h.turn);
      expect(chooseAction(view, SOLID, seededRng(1))).toEqual(chooseAction(h, SOLID, seededRng(1)));
    });
  });

  it('buries a lone low card rather than breaking up trump or an ace', () => {
    expect(cardLabel(customaryDiscard(parseSet('JS AS 9S AH 9D KC'), SPADES))).toBe('9♦');
  });

  it('does not trump a partner’s ace', () => {
    const deal = dealOf(['9S KD QD JD 10D', 'AH KS QC 9C 10C', '9H 9D AD KC AC', '10S 10H QH JH QS'], 'AS');
    // Seat 1 leads the ace; its partner in seat 3 plays last after following.
    const h = handAfter(deal, 0, [PASS, PASS, PASS, { type: 'order', alone: false }, { type: 'discard', card: parseCard('10D') }, play('AH'), play('9H')]);
    expect(chooseAction(h, SOLID, seededRng(1))).toEqual(play('10H'));
  });
});

describe('sampling hidden cards', () => {
  it.each(ALL_RULES)('only builds layouts that fit what is known (%o)', (rules) => {
    visitDecisions(rules, 60, 5, (h) => {
      const seat = h.turn;
      const worlds = sampleWorlds(h, seat, 5, seededRng(9));
      expect(worlds.length).toBeGreaterThan(0);
      for (const { state } of worlds) {
        expect(state.hands[seat]).toBe(h.hands[seat]);
        let used = h.played;
        for (const s of SEATS) {
          expect(count(state.hands[s])).toBe(count(h.hands[s]));
          expect(used & state.hands[s]).toBe(0);
          used |= state.hands[s];
          if (h.trump === null) continue;
          for (const suit of SUITS) {
            if ((h.voids[s] >>> suit) & 1) expect(state.hands[s] & suitSet(suit, h.trump)).toBe(0);
          }
        }
        const dealt = state.deal.hands.reduce((a, b) => a | b, 0) | state.deal.kitty | bit(state.deal.upcard);
        expect(dealt).toBe(deckFor(rules));
      }
    });
  });

  it('gives the same analysis whatever the hidden cards really are', () => {
    visitDecisions(BASELINE_RULES, 10, 6, (h) => {
      if (isForced(h)) return;
      const options = { layouts: 40, seed: 2 };
      expect(analyze(redact(h, h.turn), [3, 5], options)).toEqual(analyze(h, [3, 5], options));
    });
  });
});

describe('analysis', () => {
  const run = (h: HandState, scores: [number, number] = [0, 0]) => analyze(h, scores, { layouts: 600, seed: 1 });

  it('goes alone with an unbeatable hand', () => {
    const deal = dealOf(['JS JC AS KS AH', '9D 10D 9H 10H 9C', 'QD KD QH KH 10C', 'AD JD JH QC KC'], 'QS');
    const h = handAfter(deal, 0, [PASS, PASS, PASS]);
    const best = run(h).options[0];
    expect(best.action).toEqual({ type: 'order', alone: true });
    expect(best.euchre).toBe(0);
  });

  it('passes junk, and calls it a mistake to order the right bower to an opponent', () => {
    const deal = dealOf(['AS KS 9D AH KC', '9H 10H QD 10D 9C', 'QS KH AD KD QC', '10S 9S QH JD 10C'], 'JS');
    const analysis = run(startHand(BASELINE_RULES, 0, deal));
    expect(analysis.options[0].action).toEqual(PASS);
    expect(analysis.options[0].cost).toBe(0);
    // Not a blunder: this hand is likely lost whatever you do.
    expect(analysis.options.slice(1).map(gradeOption)).toEqual(['mistake', 'mistake']);
  });

  it('is certain when the rest of the hand is certain', () => {
    // Two tricks left; the caller holds the last two trumps.
    const deal = dealOf(['JS JC AS KS QS', 'AH KH 9D 10D 9C', '9H 10H QD KD 10C', 'QH JH AD JD QC'], '10S');
    const h = handAfter(deal, 0, [PASS, PASS, PASS, { type: 'order', alone: false }, { type: 'discard', card: parseCard('10S') }]);
    for (const c of ['AH', '9H', 'QH', 'QS', 'JS', '9C', '10C', 'QC', 'JC', 'KH', '10H', 'JH']) applyAction(h, play(c));
    expect(h.turn).toBe(0);
    for (const o of run(h).options) {
      expect(o.march).toBe(1);
      expect(o.points).toBe(2);
      expect(o.cost).toBe(0);
    }
  });

  it('explains every kind of decision without gaps', () => {
    visitDecisions(ALL_RULES[4], 40, 8, (h) => {
      const advice = explain(h, [4, 6], analyze(h, [4, 6], { layouts: 20, seed: 1 }));
      expect(advice.options).toHaveLength(legalActions(h).length);
      expect(advice.reasons.length).toBeGreaterThan(0);
      const text = [advice.headline, advice.summary, ...advice.reasons, ...advice.options.map((o) => o.note)].join(' ');
      expect(text).not.toMatch(/undefined|NaN|null/);
    });
  });
});

describe('perfect play solver', () => {
  it('matches brute force', () => {
    const brute = (h: HandState): number => {
      if (h.phase === 'done') return h.tricks[h.maker! & 1];
      const values = legalActions(h).map((a) => {
        const s = cloneHand(h);
        applyAction(s, a);
        return brute(s);
      });
      return (h.turn & 1) === (h.maker! & 1) ? Math.max(...values) : Math.min(...values);
    };
    let checked = 0;
    visitDecisions(BASELINE_RULES, 40, 11, (h) => {
      if (h.phase !== 'play' || h.trickWinners.length < 2) return;
      expect(solveTricks(h)).toBe(brute(h));
      checked++;
    });
    expect(checked).toBeGreaterThan(300);
  });
});

describe('winning chances', () => {
  const table = winTable(BASELINE_RULES);

  it('are certain once a team has reached the target', () => {
    expect(table.chance(0, [10, 9], 0)).toBe(1);
    expect(table.chance(0, [9, 11], 0)).toBe(0);
  });

  it('add up to one between the teams', () => {
    for (const score of [[0, 0], [9, 3], [6, 9]] as [number, number][]) {
      expect(table.chance(0, score, 1) + table.chance(1, score, 1)).toBeCloseTo(1, 12);
    }
  });

  it('never fall when a team gains a point', () => {
    for (let a = 0; a < 9; a++) {
      for (let b = 0; b < 10; b++) expect(table.whenDealing(a + 1, b)).toBeGreaterThanOrEqual(table.whenDealing(a, b));
    }
  });

  it('solve thrown-in hands consistently', () => {
    const rules = PRESETS.find((p) => p.id === 'classic')!.rules;
    const t = new WinTable(rules);
    const { points, thrownIn } = trained['plain-pass'].outcomes;
    let expected = thrownIn * t.notDealing(9, 9);
    for (const [net, p] of Object.entries(points)) if (Number(net) > 0) expected += p;
    expect(t.whenDealing(9, 9)).toBeCloseTo(expected, 3);
  });

  it.each([false, true])('at 9-9 match how often the dealer’s side scores (Canadian loner: %s)', (canadianLoner) => {
    const rules = { ...BASELINE_RULES, canadianLoner };
    // Measured separately, by scripts/train.ts and scripts/facts.ts.
    expect(Math.abs(winTable(rules).whenDealing(9, 9) - factsFor(rules).dealerScores)).toBeLessThan(0.003);
  });
});

describe('wording and grades', () => {
  it('describes a hand', () => {
    expect(describeHand(parseSet('JS JC 9S AH KH'), SPADES)).toBe(
      '3 trump with the right bower and the left bower, an outside ace and no clubs or diamonds',
    );
    expect(describeHand(parseSet('9C 10C QC KC AD'), HEARTS)).toBe('no trump and an outside ace');
  });

  it('formats points', () => {
    expect([signed(0.254), signed(-1), signed(-0.001)]).toEqual(['+0.25', '−1.00', '0.00']);
  });

  it('scores accuracy from costs', () => {
    expect(accuracy([])).toBe(100);
    expect(accuracy([0, 0])).toBe(100);
    expect(accuracy([0, 0.5])).toBeCloseTo(50 * (1 + Math.exp(-1)), 10);
  });

  it('files decisions under the right skill', () => {
    const deal = dealOf(['JS JC AS KS AH', '9D 10D 9H 10H 9C', 'QD KD QH KH 10C', 'AD JD JH QC KC'], 'QS');
    const h = startHand(BASELINE_RULES, 0, deal);
    expect(skillOf(h, PASS, { type: 'order', alone: false })).toBe('bidding');
    expect(skillOf(h, { type: 'order', alone: false }, { type: 'order', alone: true })).toBe('lone');
  });
});
