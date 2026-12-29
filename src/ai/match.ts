/** Strategy match-ups: two playing styles over duplicate deals. */
import { applyAction, randomDeal, startHand, teamOf, type Seat, type Team } from '../engine/hand';
import { seededRng } from '../engine/rng';
import type { Rules } from '../engine/rules';
import type { MatchRequest, MatchResult, SideStats } from '../worker/protocol';
import { chooseAction } from './policy';

interface Tally {
  called: number;
  euchred: number;
  marched: number;
  alone: number;
}

/** Points of one played hand, by side. */
interface Swing {
  a: number;
  b: number;
}

/**
 * Plays every deal twice with the sides swapping cards, so that luck of the
 * deal cancels, and reports how far side A comes out ahead.
 */
export function playMatch(request: Omit<MatchRequest, 'kind'>): MatchResult {
  const { rules, a, b, deals, seed } = request;
  const rng = seededRng(seed);
  const tallies: Tally[] = [0, 1].map(() => ({ called: 0, euchred: 0, marched: 0, alone: 0 }));
  const swings: Swing[] = [];
  let sum = 0;
  let squares = 0;
  for (let n = 0; n < deals; n++) {
    const dealer = (n & 3) as Seat;
    const deal = randomDeal(rules, rng);
    let edge = 0;
    for (const teamOfA of [0, 1] as Team[]) {
      const h = startHand(rules, dealer, deal);
      while (h.phase !== 'done') applyAction(h, chooseAction(h, teamOf(h.turn) === teamOfA ? a : b, rng));
      const r = h.result!;
      const swing: Swing = { a: 0, b: 0 };
      if (r.winner !== null) {
        if (r.winner === teamOfA) swing.a = r.points;
        else swing.b = r.points;
        const t = tallies[teamOf(h.maker!) === teamOfA ? 0 : 1];
        t.called++;
        if (r.euchred) t.euchred++;
        if (r.makerTricks === 5) t.marched++;
        if (h.alone) t.alone++;
      }
      swings.push(swing);
      edge += swing.a - swing.b;
    }
    sum += edge / 2;
    squares += (edge / 2) ** 2;
  }
  const mean = sum / deals;
  const hands = deals * 2;
  const side = (t: Tally): SideStats => ({
    called: t.called / hands,
    euchred: t.called ? t.euchred / t.called : 0,
    marched: t.called ? t.marched / t.called : 0,
    alone: t.called ? t.alone / t.called : 0,
  });
  return {
    edge: mean,
    error: Math.sqrt(Math.max(squares / deals - mean * mean, 0) / deals),
    gameChance: gameChance(rules, swings, seed),
    hands,
    a: side(tallies[0]),
    b: side(tallies[1]),
  };
}

/** Estimates A's chance of winning a game by stringing together random hands from the match. */
function gameChance(rules: Rules, swings: Swing[], seed: number): number {
  const rng = seededRng(seed + 1);
  const games = 20000;
  let wins = 0;
  for (let g = 0; g < games; g++) {
    let a = 0;
    let b = 0;
    while (a < rules.target && b < rules.target) {
      const s = swings[(rng() * swings.length) | 0];
      a += s.a;
      b += s.b;
    }
    if (a >= rules.target) wins++;
  }
  return wins / games;
}
