import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analyze } from '../src/ai/analyze';
import { playMatch } from '../src/ai/match';
import { PERSONAS } from '../src/ai/personas';
import { SOLID, chooseAction } from '../src/ai/policy';
import { currentHand, decisionsIn, judge, newGame, summarize, currentKey, withAction, withActionAt, withAnalysis, withNextHand } from '../src/app/game';
import { bidState } from '../src/app/handlab';
import { DEFAULT_SETTINGS, euchreStore, loadSettings, saveSettings, type GameRecord } from '../src/app/storage';
import { parseCard, parseSet } from '../src/engine/cards';
import { seededRng } from '../src/engine/rng';
import { DEFAULT_RULES } from '../src/engine/rules';

/** Minimal stand-in for the browser's storage. */
function fakeStorage(limit = Infinity): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > limit) throw new Error('QuotaExceededError');
      data.set(k, v);
    },
    removeItem: (k: string) => void data.delete(k),
  } as Storage;
}

beforeEach(() => vi.stubGlobal('localStorage', fakeStorage()));

/** Plays a whole game with solid play in every seat, analysing seat 0's choices. */
function playGame(target: number): GameRecord {
  const rng = seededRng(5);
  let g = newGame({ ...DEFAULT_SETTINGS, rules: { ...DEFAULT_RULES, target } });
  while (g.winner === null) {
    const h = currentHand(g);
    g = h.phase === 'done' ? withNextHand(g) : withAction(g, chooseAction(h, SOLID, rng));
  }
  for (const d of decisionsIn(g)) g = withAnalysis(g, d.key, analyze(d.state, d.scores, { layouts: 60, seed: 1 }));
  return g;
}

describe('games', () => {
  it('play through to a winner, with scores that add up hand by hand', () => {
    const g = playGame(5);
    expect(g.scores[g.winner!]).toBeGreaterThanOrEqual(5);
    expect(g.scores[1 - g.winner!]).toBeLessThan(5);
    for (let i = 1; i < g.hands.length; i++) expect(g.hands[i].dealer).toBe((g.hands[i - 1].dealer + 1) % 4);
    const decisions = decisionsIn(g);
    expect(judge(g, decisions)).toHaveLength(decisions.length);
    const s = summarize(g);
    expect(s.won).toBe(g.winner === 0);
    expect(s.hands).toBe(g.hands.length);
    expect(s.calls).toBe(s.callsMade + s.callsEuchred);
    expect(s.decisions).toHaveLength(decisions.length);
  });

  it('refuse illegal actions', () => {
    const g = newGame(DEFAULT_SETTINGS);
    expect(() => withAction(g, { type: 'play', card: 0 })).toThrow('Illegal action');
  });
});

describe('stale input', () => {
  it('is ignored once the game has moved on', () => {
    const rng = seededRng(1);
    const g = newGame(DEFAULT_SETTINGS);
    const key = currentKey(g);
    const action = chooseAction(currentHand(g), SOLID, rng);
    const after = withActionAt(g, key, action);
    expect(after.hands[0].actions).toEqual([action]);
    expect(withActionAt(after, key, action)).toBe(after);
  });

  it('cannot deal a new hand in the middle of one', () => {
    const g = newGame(DEFAULT_SETTINGS);
    expect(withNextHand(g)).toBe(g);
  });
});

describe('storage', () => {
  it('starts a new player on Canadian rules', () => {
    expect(loadSettings().rules).toEqual({ target: 10, stickTheDealer: true, joker: false, canadianLoner: true, defendAlone: false });
  });

  it('fills in settings missing from an older save', () => {
    localStorage.setItem('euchre-trainer.settings', JSON.stringify({ coaching: 'warn', rules: { target: 7 } }));
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, coaching: 'warn', rules: { ...DEFAULT_RULES, target: 7 } });
    saveSettings(DEFAULT_SETTINGS);
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('survives damaged data', () => {
    localStorage.setItem('euchre-trainer.games', '{not json');
    expect(euchreStore.loadGames()).toEqual([]);
  });

  it('keeps the 20 newest games in full and replaces duplicates', () => {
    const base = newGame(DEFAULT_SETTINGS);
    for (let i = 0; i < 25; i++) euchreStore.saveGame({ ...base, id: `g${i}`, startedAt: i });
    euchreStore.saveGame({ ...base, id: 'g24', startedAt: 24, winner: 1 });
    const games = euchreStore.loadGames();
    expect(games.map((g) => g.id)).toEqual(Array.from({ length: 20 }, (_, i) => `g${24 - i}`));
    expect(games[0].winner).toBe(1);
  });

  it('drops the oldest games when space runs out', () => {
    const base = newGame(DEFAULT_SETTINGS);
    const size = JSON.stringify({ ...base, id: 'g0' }).length;
    vi.stubGlobal('localStorage', fakeStorage(size * 3.5));
    for (let i = 0; i < 6; i++) euchreStore.saveGame({ ...base, id: `g${i}`, startedAt: i });
    expect(euchreStore.loadGames().map((g) => g.id)).toEqual(['g5', 'g4', 'g3']);
  });

  it('replaces a summary rather than counting a game twice', () => {
    const s = summarize(playGame(5));
    euchreStore.saveSummary(s);
    euchreStore.saveSummary(s);
    expect(euchreStore.loadSummaries()).toHaveLength(1);
  });
});

describe('lab', () => {
  it('puts the player in the chosen seat and round', () => {
    const hand = parseSet('JS AS 10S AH 9D');
    for (const round of [1, 2] as const) {
      for (let position = 0; position < 4; position++) {
        const h = bidState(DEFAULT_RULES, { hand, upcard: parseCard('QS'), position, round });
        expect(h.turn).toBe(0);
        expect(h.phase).toBe(round === 1 ? 'bid1' : 'bid2');
        expect(h.bids).toHaveLength(position + (round === 2 ? 4 : 0));
        expect(h.dealer).toBe(3 - position);
      }
    }
  });

  it('rejects impossible hands', () => {
    const setup = { upcard: parseCard('QS'), position: 0, round: 1 as const };
    expect(() => bidState(DEFAULT_RULES, { ...setup, hand: parseSet('9S') })).toThrow('A hand has five cards');
    expect(() => bidState(DEFAULT_RULES, { ...setup, hand: parseSet('QS 9S 10S 9C 9D') })).toThrow('The upcard cannot be in the hand');
  });

  it('finds a style exactly even with itself', () => {
    const r = playMatch({ rules: DEFAULT_RULES, a: SOLID, b: SOLID, deals: 500, seed: 3 });
    expect(r.edge).toBe(0);
    expect(r.error).toBe(0);
    expect(r.a).toEqual(r.b);
    expect(r.hands).toBe(1000);
  });

  it('shows that reckless calling loses', () => {
    const r = playMatch({ rules: DEFAULT_RULES, a: { ...SOLID, boldness: 1.5 }, b: SOLID, deals: 4000, seed: 3 });
    expect(r.edge).toBeLessThan(-0.2);
    expect(r.gameChance).toBeLessThan(0.4);
    expect(r.a.euchred).toBeGreaterThan(r.b.euchred);
  });
});

describe('Lucky Lou', () => {
  it('calls more than anyone else, but is not euchred ruinously often', () => {
    const sides = PERSONAS.filter((p) => !p.engineLayouts).map((p) => ({
      id: p.id,
      ...playMatch({ rules: DEFAULT_RULES, a: p.style, b: SOLID, deals: 3000, seed: 3 }).a,
    }));
    const boldest = sides.reduce((x, y) => (y.called > x.called ? y : x));
    expect(boldest.id).toBe('lou');
    expect(boldest.euchred).toBeLessThan(1 / 3);
  });
});
