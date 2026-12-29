/** Finding instructive decisions for practice. */
import { isForced, type Analysis } from '../ai/analyze';
import { gradeOption } from '../ai/grade';
import { chooseAction, SOLID } from '../ai/policy';
import type { Scores } from '../engine/game';
import { applyAction, randomDeal, startHand, teamOf, type HandState, type Seat } from '../engine/hand';
import type { Rng } from '../engine/rng';
import type { Rules } from '../engine/rules';
import { requestAnalysis } from '../worker/client';
import { YOU } from './game';

/** What to practise. */
export type Topic = 'mixed' | 'bidding' | 'leading' | 'defending';

/** A decision to solve, with its answer. */
export interface Puzzle {
  state: HandState;
  scores: Scores;
  analysis: Analysis;
}

function fits(h: HandState, topic: Topic): boolean {
  if (h.phase === 'done' || h.turn !== YOU || isForced(h)) return false;
  const bidding = h.phase === 'bid1' || h.phase === 'bid2';
  switch (topic) {
    case 'bidding':
      return bidding;
    case 'leading':
      return h.phase === 'play' && h.plays.length === h.trickStart;
    case 'defending':
      return h.phase === 'play' && h.maker !== null && teamOf(h.maker) !== teamOf(YOU);
    case 'mixed':
      return true;
  }
}

/** Plays a random hand up to one fitting decision for seat 0, or null if it has none. */
export function candidate(rules: Rules, topic: Topic, rng: Rng): HandState | null {
  const h = startHand(rules, ((rng() * 4) | 0) as Seat, randomDeal(rules, rng));
  while (h.phase !== 'done') {
    // Later decisions of the same hand get a chance too.
    if (fits(h, topic) && rng() < (topic === 'bidding' ? 0.8 : 0.4)) return h;
    applyAction(h, chooseAction(h, SOLID, rng));
  }
  return null;
}

/**
 * Deals until a decision turns up that has a right answer and at least one
 * tempting wrong one, judged by the analysis.
 */
export async function findPuzzle(rules: Rules, topic: Topic, rng: Rng): Promise<Puzzle> {
  let fallback: Puzzle | null = null;
  for (let tries = 0; tries < 60; tries++) {
    const state = candidate(rules, topic, rng);
    if (!state) continue;
    const top = rules.target - 1;
    const scores: Scores = rng() < 0.6 ? [0, 0] : [(rng() * top) | 0, (rng() * top) | 0];
    const quick = await requestAnalysis(state, scores, 500);
    const second = quick.options[1];
    if (!second) continue;
    const instructive = second.cost > 0.1 && second.cost < 0.9;
    if (!instructive && (fallback || tries < 59)) {
      fallback ??= { state, scores, analysis: quick };
      continue;
    }
    const analysis = await requestAnalysis(state, scores);
    // The careful analysis has the last word on whether there is a lesson here.
    if (analysis.options.filter((o) => gradeOption(o) === 'best').length < analysis.options.length) return { state, scores, analysis };
  }
  if (fallback) return { ...fallback, analysis: await requestAnalysis(fallback.state, fallback.scores) };
  throw new Error('No suitable hand came up');
}
