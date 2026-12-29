/**
 * The analysis engine. For a decision it samples many possible layouts of the
 * hidden cards, tries every option in each, plays them all out, and compares
 * the results. All options face the same layouts, so luck of the deal cancels
 * out of the comparison.
 */
import type { Scores } from '../engine/game';
import {
  applyAction,
  cloneHand,
  legalActions,
  leftOf,
  playable,
  teamOf,
  type Action,
  type HandState,
} from '../engine/hand';
import { firstCard } from '../engine/cards';
import { seededRng } from '../engine/rng';
import { LONE_SWEEPS_KEPT } from './bidding';
import { playOut } from './policy';
import { resample, sampleWorlds, type SampleOptions } from './sampler';
import { makerPoints, solveTricks } from './solver';
import { winTable } from './winprob';

/** How one option did across the sampled layouts. */
export interface OptionResult {
  action: Action;
  /** Average points for the player's team, net of the opponents'. */
  points: number;
  /** Average chance of going on to win the game, 0 to 1. */
  winChance: number;
  /**
   * How much worse than the best option this is, in points at the value a
   * point has at this score. Zero for the best option.
   */
  cost: number;
  /** Standard error of `cost`: how much of it could be sampling luck. */
  costError: number;
  /** Chance that the player's team scores on this hand. */
  scores: number;
  /** Chance that the calling team takes all five tricks. */
  march: number;
  /** Chance that the calling team is euchred. */
  euchre: number;
  /** Chance that the calling team is the player's own. */
  weCall: number;
  /** Chance that the player's team takes the current trick (play only). */
  winsTrick: number;
}

/** Result of analysing one decision. Options are sorted from best to worst. */
export interface Analysis {
  options: OptionResult[];
  /** Number of layouts sampled. */
  layouts: number;
  /** Winning-chance value of one point at this score. */
  pointValue: number;
}

/** Effort and method settings. */
export interface AnalyzeOptions extends SampleOptions {
  /** Layouts to sample. */
  layouts: number;
  /** Seed, so that repeating an analysis gives the same answer. */
  seed?: number;
  /**
   * `policy` plays on with sound human-style play from each player's own
   * view; `solver` with perfect play as if everyone could see all cards.
   */
  playout?: 'policy' | 'solver';
}

/** Default number of layouts for a careful analysis. */
export const DEFAULT_LAYOUTS = 1500;

/** Whether the seat to act has no real choice. */
export function isForced(h: HandState): boolean {
  if (h.phase !== 'play') return false;
  const legal = playable(h);
  return (legal & (legal - 1)) === 0;
}

/**
 * Evaluates every option of the seat to act, using only what that player could
 * know. `scores` are the game scores before this hand.
 */
export function analyze(h: HandState, scores: Scores, options: AnalyzeOptions): Analysis {
  const seat = h.turn;
  const team = teamOf(seat);
  const rng = seededRng(options.seed ?? 1);
  const table = winTable(h.rules);
  const nextDealer = leftOf(h.dealer);
  const actions = legalActions(h);
  const pointValue = Math.max(table.pointValue(team, scores, nextDealer), 0.002);

  // The winning chance only depends on the hand's net score, so look it up once.
  const chances = new Map<number, number>();
  const chanceAfter = (net: number): number => {
    let c = chances.get(net);
    if (c === undefined) {
      const after: Scores = [scores[0], scores[1]];
      if (net > 0) after[team] += net;
      else after[1 - team] -= net;
      c = table.chance(team, after, nextDealer);
      chances.set(net, c);
    }
    return c;
  };

  // Weighted worlds lose accuracy when a few dominate, so draw spares and thin them.
  const pool = sampleWorlds(h, seat, options.layouts * 2, rng, options);
  const worlds = resample(pool, options.layouts, rng);
  const n = worlds.length;
  const wins = actions.map(() => new Float64Array(n));
  const tally = actions.map(() => ({ points: 0, chance: 0, scores: 0, march: 0, euchre: 0, weCall: 0, trick: 0 }));
  const trickNumber = h.trickWinners.length;
  const bidding = h.phase === 'bid1' || h.phase === 'bid2';

  for (let w = 0; w < n; w++) {
    for (let i = 0; i < actions.length; i++) {
      const s = cloneHand(worlds[w].state);
      applyAction(s, actions[i]);
      let net = 0;
      let makerTricks = 0;
      if (options.playout === 'solver' && s.phase === 'play') {
        makerTricks = solveTricks(s);
        net = makerPoints(s, makerTricks) * (teamOf(s.maker!) === team ? 1 : -1);
      } else {
        playOut(s, rng, applyAction);
        const r = s.result!;
        makerTricks = r.makerTricks;
        net = r.winner === null ? 0 : r.winner === team ? r.points : -r.points;
      }
      const t = tally[i];
      let chance = chanceAfter(net);
      let sweep = makerTricks === 5 && s.maker !== null ? 1 : 0;
      if (bidding && s.alone && sweep === 1) {
        // Allow for the lone sweeps that sharper defenders would have stopped.
        const kept = LONE_SWEEPS_KEPT;
        chance = kept * chance + (1 - kept) * chanceAfter(Math.sign(net));
        net = kept * net + (1 - kept) * Math.sign(net);
        sweep = kept;
      }
      wins[i][w] = chance;
      t.points += net;
      t.chance += chance;
      t.march += sweep;
      if (net > 0) t.scores++;
      if (s.maker !== null) {
        if (makerTricks < 3) t.euchre++;
        if (teamOf(s.maker) === team) t.weCall++;
      }
      if (s.trickWinners.length > trickNumber && teamOf(s.trickWinners[trickNumber]) === team) t.trick++;
    }
  }

  let best = 0;
  for (let i = 1; i < actions.length; i++) if (tally[i].chance > tally[best].chance) best = i;

  const results = actions.map((action, i): OptionResult => {
    const t = tally[i];
    let sum = 0;
    let squares = 0;
    for (let w = 0; w < n; w++) {
      const d = wins[best][w] - wins[i][w];
      sum += d;
      squares += d * d;
    }
    const mean = sum / n;
    const variance = Math.max(squares / n - mean * mean, 0);
    return {
      action,
      points: t.points / n,
      winChance: t.chance / n,
      cost: mean / pointValue,
      costError: Math.sqrt(variance / n) / pointValue,
      scores: t.scores / n,
      march: t.march / n,
      euchre: t.euchre / n,
      weCall: t.weCall / n,
      winsTrick: t.trick / n,
    };
  });
  results.sort((a, b) => a.cost - b.cost);
  return { options: results, layouts: n, pointValue };
}

/** Picks the engine's best action quickly; used by the strongest computer player. */
export function bestAction(h: HandState, scores: Scores, options: AnalyzeOptions): Action {
  if (isForced(h)) return { type: 'play', card: firstCard(playable(h)) };
  return analyze(h, scores, options).options[0].action;
}
