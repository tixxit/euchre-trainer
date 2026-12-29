/**
 * Fits the bidding models in `src/ai/weights.json`.
 *
 * For each rule combination and bidding situation it deals random hands, lets
 * the current policy bid up to that point, then forces a call, a lone call and
 * a pass and plays each out. Least squares on the results gives the next
 * models. A few rounds of this settle, because better bidding changes what a
 * pass is worth. Hands where the choice is close count for more.
 *
 * It then measures how hands end, with and without the Canadian loner rule,
 * for the winning chances. With 0 rounds it does only that.
 *
 * Usage: `npm run train -- [hands per situation] [rounds]`. Each rule
 * combination is trained in its own process.
 */
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  bestSecondRoundCall,
  CALL_SIZE,
  callFeatures,
  customaryDiscard,
  LONE_SWEEPS_KEPT,
  SITUATIONS,
  trained,
  valueCall,
  valuePass,
  rulesKey,
  type OutcomeRates,
} from '../src/ai/bidding';
import { chooseBid, playOut, SOLID } from '../src/ai/policy';
import { sameColor, SUITS } from '../src/engine/cards';
import {
  applyAction,
  cloneHand,
  randomDeal,
  startHand,
  teamOf,
  type Action,
  type HandState,
  type Seat,
} from '../src/engine/hand';
import { seededRng } from '../src/engine/rng';
import { BASELINE_RULES, type Rules } from '../src/engine/rules';

/** Accumulates weighted normal equations for a least-squares fit. */
class LeastSquares {
  private readonly xtx: Float64Array;
  private readonly xty: Float64Array;
  constructor(private readonly n: number) {
    this.xtx = new Float64Array(n * n);
    this.xty = new Float64Array(n);
  }

  add(x: ArrayLike<number>, y: number, weight: number): void {
    for (let i = 0; i < this.n; i++) {
      this.xty[i] += weight * x[i] * y;
      for (let j = 0; j < this.n; j++) this.xtx[i * this.n + j] += weight * x[i] * x[j];
    }
  }

  /** Solves with a little ridge regularisation, by Gaussian elimination. */
  solve(ridge: number): number[] {
    const n = this.n;
    const a = Array.from({ length: n }, (_, i) => {
      const row = Array.from(this.xtx.subarray(i * n, i * n + n));
      row[i] += ridge;
      row.push(this.xty[i]);
      return row;
    });
    for (let i = 0; i < n; i++) {
      let pivot = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[pivot][i])) pivot = r;
      [a[i], a[pivot]] = [a[pivot], a[i]];
      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const f = a[r][i] / a[i][i];
        for (let c = i; c <= n; c++) a[r][c] -= f * a[i][c];
      }
    }
    return a.map((row, i) => row[n] / row[i]);
  }
}

const HANDS = Number(process.argv[2] ?? 60000);
const ROUNDS = Number(process.argv[3] ?? 4);
const rng = seededRng(20240607);

/** Net points for `team` when `action` is forced and solid play follows. */
function outcome(h: HandState, action: Action, team: number): number {
  const w = cloneHand(h);
  applyAction(w, action);
  playOut(w, rng, applyAction);
  const r = w.result!;
  // Discount lone sweeps in the same way as the analysis does.
  const points = r.points === 4 && !r.euchred ? 4 * LONE_SWEEPS_KEPT + (1 - LONE_SWEEPS_KEPT) : r.points;
  return r.winner === null ? 0 : r.winner === team ? points : -points;
}

/** Deals tried before settling for one where a player passes against its judgement. */
const MAX_TRIES = 400;

/**
 * Deals until the solid policy passes up to the given situation. If that is
 * too rare (it only is before the first fit) the passes are forced.
 */
function reach(rules: Rules, sit: number): HandState {
  const passes = sit;
  for (let tries = 1; ; tries++) {
    const dealer = ((rng() * 4) | 0) as Seat;
    const h = startHand(rules, dealer, randomDeal(rules, rng));
    let i = 0;
    for (; i < passes; i++) {
      const a = chooseBid(h, SOLID, rng);
      if (a.type !== 'pass' && tries < MAX_TRIES) break;
      applyAction(h, { type: 'pass' });
    }
    if (i === passes) return h;
  }
}

const near = (gap: number): number => Math.exp(-((gap / 0.6) ** 2)) + 0.08;

/** Trains one rule combination, updating its entry in `trained`. */
function train(key: string, rules: Rules): void {
  const current = trained[key];
  for (let round = 0; round < ROUNDS; round++) {
    const next = { call: [] as number[][], alone: [] as number[][], pass: [] as number[][] };
    for (let sit = 0; sit < SITUATIONS; sit++) {
      const call = new LeastSquares(CALL_SIZE);
      const alone = new LeastSquares(CALL_SIZE);
      const pass = new LeastSquares(3);
      const x = new Float64Array(CALL_SIZE);
      const mustCall = sit === 7 && rules.stickTheDealer;
      const bidRound = sit < 4 ? 1 : 2;
      for (let n = 0; n < HANDS; n++) {
        const h = reach(rules, sit);
        const seat = h.turn;
        const hand = h.hands[seat];
        const later = bestSecondRoundCall(h, seat, hand);
        const laterBest = Math.max(later.withPartner, later.alone);
        let suit = h.deal.upSuit;
        let value = bidRound === 1 ? valueCall(h, seat, hand, suit, 1) : later;
        if (bidRound === 2) {
          suit = later.suit;
          if (rng() < 0.3) {
            const others = SUITS.filter((s) => s !== h.deal.upSuit);
            suit = others[(rng() * 3) | 0];
            value = valueCall(h, seat, hand, suit, 2);
          }
        }
        const callBest = Math.max(value.withPartner, value.alone);
        const passValue = mustCall ? callBest : valuePass(h, seat, bidRound, callBest, laterBest);
        let cards = hand;
        if (bidRound === 1 && seat === h.dealer) {
          cards |= 1 << h.deal.upcard;
          cards &= ~(1 << customaryDiscard(cards, suit));
        }
        callFeatures(
          cards,
          suit,
          {
            joins: bidRound === 1 && seat !== h.dealer ? h.deal.upcard : null,
            next: bidRound === 2 && suit === sameColor(h.deal.upSuit),
          },
          x,
        );
        const make = (goAlone: boolean): Action =>
          bidRound === 1 ? { type: 'order', alone: goAlone } : { type: 'call', suit, alone: goAlone };
        const team = teamOf(seat);
        call.add(x, outcome(h, make(false), team), near(value.withPartner - passValue));
        alone.add(x, outcome(h, make(true), team), near(value.alone - Math.max(value.withPartner, passValue)));
        if (!mustCall) {
          const features = [1, callBest, bidRound === 1 ? laterBest : 0];
          pass.add(features, outcome(h, { type: 'pass' }, team), near(callBest - passValue));
        }
      }
      next.call.push(call.solve(5));
      next.alone.push(alone.solve(5));
      next.pass.push(mustCall ? [0, 0, 0] : pass.solve(1));
    }
    current.model = next;
  }

  current.outcomes = measureOutcomes(rules);
  current.canadianOutcomes = measureOutcomes({ ...rules, canadianLoner: true });
}

/** Measures how hands end, from the dealer's side, for the win-probability table. */
function measureOutcomes(rules: Rules): OutcomeRates {
  const tally: Record<string, number> = {};
  let thrownIn = 0;
  const samples = HANDS * 4;
  for (let n = 0; n < samples; n++) {
    const h = startHand(rules, 0, randomDeal(rules, rng));
    playOut(h, rng, applyAction);
    const r = h.result!;
    if (r.thrownIn) thrownIn++;
    else {
      const net = r.winner === 0 ? r.points : -r.points;
      const kept = Math.abs(net) === 4 && !r.euchred ? LONE_SWEEPS_KEPT : 1;
      tally[net] = (tally[net] ?? 0) + kept;
      if (kept < 1) tally[Math.sign(net)] = (tally[Math.sign(net)] ?? 0) + 1 - kept;
    }
  }
  return {
    thrownIn: thrownIn / samples,
    points: Object.fromEntries(Object.entries(tally).map(([k, v]) => [k, v / samples])),
  };
}

const variants = [false, true].flatMap((joker) =>
  [true, false].map((stickTheDealer): Rules => ({ ...BASELINE_RULES, joker, stickTheDealer })),
);
const only = process.argv[4];

if (only) {
  train(only, variants.find((r) => rulesKey(r) === only)!);
  console.log(JSON.stringify(trained[only], (_, v) => (typeof v === 'number' ? Number(v.toFixed(4)) : v)));
} else {
  const run = promisify(execFile);
  await Promise.all(
    variants.map(async (rules) => {
      const key = rulesKey(rules);
      const self = fileURLToPath(import.meta.url);
      const { stdout } = await run('npx', ['tsx', self, String(HANDS), String(ROUNDS), key]);
      trained[key] = JSON.parse(stdout);
      console.log(key, JSON.stringify(trained[key].outcomes), 'Canadian', JSON.stringify(trained[key].canadianOutcomes));
      trained[key].model.call.forEach((w, sit) => {
        console.log(sit, w.map((v) => v.toFixed(2)).join(' '), '| pass', trained[key].model.pass[sit].join(' '));
      });
    }),
  );
  writeFileSync(new URL('../src/ai/weights.json', import.meta.url), JSON.stringify(trained));
}
