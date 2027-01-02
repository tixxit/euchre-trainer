/**
 * The analysis engine for Trump. For a decision it samples many layouts of the
 * hidden cards, tries every option in each, plays them all out, and compares
 * the results. All options face the same layouts, so luck cancels out.
 */
import type { Scores } from '../engine/game';
import { seededRng } from '../engine/rng';
import { SUITS } from '../engine/cards';
import { FULL_SUIT, lowest, makeCard, rankOf, suitOf, type Card, type RankSet } from './cards';
import { gameWinner, nextDealer, scoresAfter } from './game';
import { applyAction, cloneHand, forcedCard, legalActions, playable, rightOf, teamOf, type TrumpAction, type TrumpState } from './hand';
import { playOut } from './policy';
import { sampleWorlds } from './sampler';
import { HAND_RATES, trumpWinTable } from './winprob';

/** How one option did across the sampled layouts. */
export interface TrumpOption {
  action: TrumpAction;
  /** Chance that the player's side wins the hand, 0 to 1. */
  winHand: number;
  /** Average chance of going on to win the game, 0 to 1. */
  winGame: number;
  /**
   * How much worse than the best option this is, as a share of what winning
   * the hand is worth at this score. Without bonuses that is exactly the
   * winning chance given up on this hand. Zero for the best option.
   */
  cost: number;
  /** Standard error of `cost`: how much of it could be sampling luck. */
  costError: number;
  /** Chance that the player's side takes the first seven tricks. */
  straight: number;
  /** Chance that the other side does. */
  straightAgainst: number;
  /** Chance that the player's side takes the current trick, or the first one when picking. */
  winsTrick: number;
}

/** Result of analysing one decision. Options are sorted from best to worst. */
export interface TrumpAnalysis {
  options: TrumpOption[];
  /** Number of layouts sampled. */
  layouts: number;
}

/** Effort and repeatability settings. */
export interface TrumpAnalyzeOptions {
  /** Layouts to sample. */
  layouts: number;
  /** Seed, so that repeating an analysis gives the same answer. */
  seed?: number;
}

/** Whether the seat to act has no real choice. */
export function isForced(h: TrumpState): boolean {
  return forcedCard(h) !== null;
}

/**
 * Groups the legal cards that are sure to do the same job: neighbours in a
 * suit with no card between them that is unseen or in the current trick. Each
 * group lists its cards from low to high.
 */
export function equalCards(h: TrumpState): Card[][] {
  const legal = playable(h);
  const mine = h.hands[h.turn];
  const table: RankSet[] = [0, 0, 0, 0];
  for (let i = h.trickStart; i < h.plays.length; i++) table[suitOf(h.plays[i])] |= 1 << rankOf(h.plays[i]);
  const groups: Card[][] = [];
  for (const s of SUITS) {
    const between = (FULL_SUIT & ~(mine[s] | h.played[s])) | table[s];
    let last = -1;
    for (let rest = legal[s]; rest !== 0; rest &= rest - 1) {
      const r = lowest(rest);
      const gap = between & ((1 << r) - 1) & ~((2 << last) - 1);
      if (last < 0 || gap !== 0) groups.push([]);
      groups[groups.length - 1].push(makeCard(s, r));
      last = r;
    }
  }
  return groups;
}

/** The distinct options of the seat to act, each as a list of actions that come to the same thing. */
function distinctOptions(h: TrumpState): TrumpAction[][] {
  if (h.phase !== 'play') return legalActions(h).filter((a) => a.type !== 'redeal').map((a) => [a]);
  return equalCards(h).map((cards) => cards.map((card) => ({ type: 'play', card })));
}

/**
 * Evaluates every option of the seat to act, using only what that player could
 * know. `scores` are the game scores before this hand.
 */
export function analyze(h: TrumpState, scores: Scores, options: TrumpAnalyzeOptions): TrumpAnalysis {
  const seat = h.turn;
  const team = teamOf(seat);
  const rng = seededRng(options.seed ?? 1);
  const table = trumpWinTable(h.rules);
  const groups = distinctOptions(h);
  const n = options.layouts;
  const worlds = sampleWorlds(h, seat, n, rng);
  const trickNumber = h.trickWinners.length;
  const chances = groups.map(() => new Float64Array(n));
  const tally = groups.map(() => ({ hand: 0, game: 0, straight: 0, against: 0, trick: 0 }));

  // What winning or losing this hand plainly does to the game sets the scale of costs.
  const afterPoint = (winner: number): number => {
    const after: Scores = [scores[0], scores[1]];
    after[winner]++;
    return table.chance(team, after, winner === teamOf(h.picker) ? h.picker : rightOf(h.picker));
  };
  const stake = Math.max(afterPoint(team) - afterPoint(1 - team), 0.002);

  for (let w = 0; w < n; w++) {
    for (let i = 0; i < groups.length; i++) {
      const s = cloneHand(worlds[w]);
      applyAction(s, groups[i][0]);
      playOut(s, rng);
      const r = s.result!;
      const after = scoresAfter(scores, s);
      const won = gameWinner(h.rules, after);
      const chance = won !== null ? (won === team ? 1 : 0) : table.chance(team, after, rightOf(nextDealer(s)));
      chances[i][w] = chance;
      const t = tally[i];
      t.game += chance;
      if (r.winner === team) t.hand++;
      if (r.straight) {
        if (r.winner === team) t.straight++;
        else t.against++;
      }
      if (teamOf(s.trickWinners[trickNumber]) === team) t.trick++;
    }
  }

  let best = 0;
  for (let i = 1; i < groups.length; i++) if (tally[i].game > tally[best].game) best = i;
  const results = groups.flatMap((actions, i): TrumpOption[] => {
    const t = tally[i];
    let sum = 0;
    let squares = 0;
    for (let w = 0; w < n; w++) {
      const d = chances[best][w] - chances[i][w];
      sum += d;
      squares += d * d;
    }
    const mean = sum / n;
    const variance = Math.max(squares / n - mean * mean, 0);
    return actions.map((action) => ({
      action,
      winHand: t.hand / n,
      winGame: t.game / n,
      cost: mean / stake,
      costError: Math.sqrt(variance / n) / stake,
      straight: t.straight / n,
      straightAgainst: t.against / n,
      winsTrick: t.trick / n,
    }));
  });
  if (legalActions(h).some((a) => a.type === 'redeal')) addRedeal(results, table.chance(team, scores, h.picker), stake);
  results.sort((a, b) => a.cost - b.cost);
  return { options: results, layouts: n };
}

/** Adds the option of a new deal, worth what an average hand is worth, and re-bases the costs on the best. */
function addRedeal(results: TrumpOption[], winGame: number, stake: number): void {
  const best = Math.max(winGame, ...results.map((o) => o.winGame));
  for (const o of results) o.cost = (best - o.winGame) / stake;
  results.push({
    action: { type: 'redeal' },
    winHand: HAND_RATES.pickerWins,
    winGame,
    cost: (best - winGame) / stake,
    costError: 0,
    straight: HAND_RATES.pickerStraight,
    straightAgainst: HAND_RATES.othersStraight,
    winsTrick: 0.5,
  });
}

/** Picks the engine's best action quickly; used by the strongest computer player. */
export function bestAction(h: TrumpState, scores: Scores, options: TrumpAnalyzeOptions): TrumpAction {
  const only = forcedCard(h);
  return only !== null ? { type: 'play', card: only } : analyze(h, scores, options).options[0].action;
}
