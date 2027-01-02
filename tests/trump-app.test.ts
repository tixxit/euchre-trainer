import { beforeEach, describe, expect, it, vi } from 'vitest';
import { euchreStore, DEFAULT_SETTINGS, loadSettings, type Settings } from '../src/app/storage';
import { newGame as newEuchreGame } from '../src/app/game';
import { currentHand, currentKey, decisionsIn, judge, newGame, summarize, trumpStore, withAction, withActionAt, withAnalysis, withNextHand, type TrumpGame } from '../src/app/trump';
import { seededRng } from '../src/engine/rng';
import { analyze } from '../src/trump/analyze';
import { explain, percent } from '../src/trump/explain';
import { rightOf, teamOf } from '../src/trump/hand';
import { chooseAction, SOLID } from '../src/trump/policy';
import { DEFAULT_TRUMP_RULES } from '../src/trump/rules';

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
});

/** Plays a whole game with solid play in every seat, analysing seat 0's choices. */
function playGame(rules: Partial<Settings['trumpRules']> = {}): TrumpGame {
  const rng = seededRng(5);
  let g = newGame({ ...DEFAULT_SETTINGS, trumpRules: { ...DEFAULT_TRUMP_RULES, target: 3, ...rules } });
  while (g.winner === null) {
    const h = currentHand(g);
    g = h.phase === 'done' ? withNextHand(g) : withAction(g, chooseAction(h, SOLID, rng));
  }
  for (const d of decisionsIn(g)) g = withAnalysis(g, d.key, analyze(d.state, d.scores, { layouts: 20 }));
  return g;
}

describe('games of Trump', () => {
  it('play through to a winner, passing the pick only when the picker loses', () => {
    const g = playGame();
    expect(g.scores[g.winner!]).toBe(3);
    expect(g.scores[1 - g.winner!]).toBeLessThan(3);
    expect(g.hands).toHaveLength(g.scores[0] + g.scores[1]);
    for (let i = 1; i < g.hands.length; i++) {
      const [before, after] = [g.hands[i - 1], g.hands[i]];
      const picker = teamOf(rightOf(before.dealer));
      const pickerWon = after.scoresBefore[picker] > before.scoresBefore[picker];
      expect(after.dealer).toBe(pickerWon ? before.dealer : rightOf(before.dealer));
    }
  });

  it('are summarized with every hand counted once', () => {
    const g = playGame();
    const s = summarize(g);
    expect(s.won).toBe(g.winner === 0);
    expect(s.youPicked.played + s.partnerPicked.played + s.theyPicked.played).toBe(g.hands.length);
    expect(s.youPicked.won + s.partnerPicked.won + s.theyPicked.won).toBe(g.scores[0]);
    expect(s.decisions).toHaveLength(decisionsIn(g).length);
    expect(judge(g, decisionsIn(g))).toHaveLength(s.decisions.length);
  });

  it('refuse illegal actions and ignore stale ones', () => {
    const g = newGame(DEFAULT_SETTINGS);
    expect(() => withAction(g, { type: 'play', card: 0 })).toThrow('Illegal action');
    const key = currentKey(g);
    const after = withActionAt(g, key, { type: 'pick', suit: 2 });
    expect(after.hands[0].actions).toEqual([{ type: 'pick', suit: 2 }]);
    expect(withActionAt(after, key, { type: 'pick', suit: 2 })).toBe(after);
    expect(withNextHand(after)).toBe(after);
  });

  it('survive being saved and loaded', () => {
    const g = newGame(DEFAULT_SETTINGS);
    trumpStore.saveCurrent(g);
    expect(trumpStore.loadCurrent()).toEqual(g);
  });
});

describe('explanations', () => {
  it('cover every kind of decision without gaps', () => {
    for (const rules of [{}, { sevenStraight: true, allThirteen: true, weakRedeal: true }]) {
      const g = playGame(rules);
      for (const d of decisionsIn(g)) {
        const advice = explain(d.state, d.scores, g.analyses[d.key]);
        const text = JSON.stringify(advice.options.map((o) => [o.label, o.note]).concat([[advice.headline, advice.summary, ...advice.reasons]]));
        expect(text).not.toMatch(/undefined|NaN|null|""/);
        expect(advice.reasons.length).toBeGreaterThanOrEqual(2);
        expect(new Set(advice.reasons).size).toBe(advice.reasons.length);
        // Equal cards share a line, and together the lines cover every legal action.
        expect(advice.options.flatMap((o) => o.actions)).toHaveLength(g.analyses[d.key].options.length);
      }
    }
  });
});

it('never rounds a near-certainty to a certainty', () => {
  expect([0, 0.002, 0.5, 0.998, 1].map(percent)).toEqual(['0%', 'under 1%', '50%', 'over 99%', '100%']);
});

describe('storage', () => {
  it('keeps the two games apart', () => {
    const euchre = newEuchreGame(DEFAULT_SETTINGS);
    const trump = newGame(DEFAULT_SETTINGS);
    euchreStore.saveCurrent(euchre);
    trumpStore.saveCurrent(trump);
    euchreStore.saveGame(euchre);
    trumpStore.saveGame(trump);
    expect(euchreStore.loadCurrent()!.id).toBe(euchre.id);
    trumpStore.clear();
    trumpStore.saveCurrent(null);
    expect(trumpStore.loadGames()).toEqual([]);
    expect(trumpStore.loadCurrent()).toBeNull();
    expect(euchreStore.loadGames().map((g) => g.id)).toEqual([euchre.id]);
  });

  it('reads euchre games saved before Trump was added', () => {
    const game = newEuchreGame(DEFAULT_SETTINGS);
    localStorage.setItem('euchre-trainer.current', JSON.stringify(game));
    localStorage.setItem('euchre-trainer.settings', JSON.stringify({ partner: 'mack' }));
    expect(euchreStore.loadCurrent()).toEqual(game);
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, partner: 'mack', game: 'euchre', trumpRules: DEFAULT_TRUMP_RULES });
  });

  it('keeps the 10 newest games of Trump in full', () => {
    const base = newGame(DEFAULT_SETTINGS);
    for (let i = 0; i < 12; i++) trumpStore.saveGame({ ...base, id: `g${i}`, startedAt: i });
    expect(trumpStore.loadGames().map((g) => g.id)).toEqual(Array.from({ length: 10 }, (_, i) => `g${11 - i}`));
  });
});
