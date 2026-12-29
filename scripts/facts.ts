/**
 * Measures the figures quoted in the strategy guide and writes them to
 * `src/ai/facts.json`. Uses the default rules and solid play in every seat.
 */
import { writeFileSync } from 'node:fs';
import { customaryDiscard, LONE_SWEEPS_KEPT } from '../src/ai/bidding';
import type { Facts } from '../src/ai/facts';
import { chooseBid, playOut, SOLID } from '../src/ai/policy';
import { count, makeCard, sameColor, suitSet, ACE, JACK, type CardSet, type Suit } from '../src/engine/cards';
import { applyAction, cloneHand, positionOf, randomDeal, startHand, teamOf, type Action, type HandState, type Seat } from '../src/engine/hand';
import { seededRng } from '../src/engine/rng';
import { DEFAULT_RULES } from '../src/engine/rules';

const rng = seededRng(99);
const DEALS = Number(process.argv[2] ?? 400000);

interface Sum {
  n: number;
  call: number;
  pass: number;
  euchred: number;
}
interface LoneSum {
  n: number;
  sweep: number;
  alone: number;
  partner: number;
}

const byTrump: Sum[][] = Array.from({ length: 4 }, () => Array.from({ length: 6 }, () => ({ n: 0, call: 0, pass: 0, euchred: 0 })));
const caller = [0, 0, 0, 0, 0, 0, 0, 0];
const lone = new Map<string, LoneSum>();
let euchres = 0;
let sweeps = 0;
let loners = 0;
let leadersWin = 0;

function run(h: HandState, action: Action): HandState {
  const s = cloneHand(h);
  applyAction(s, action);
  playOut(s, rng, applyAction);
  return s;
}

const net = (h: HandState, seat: Seat): number =>
  h.result!.winner === null ? 0 : h.result!.winner === teamOf(seat) ? h.result!.points : -h.result!.points;

/** Names a trump holding by its bowers, ace and length, or null if it is not one we report. */
function holding(cards: CardSet, t: Suit): string | null {
  const n = count(cards & suitSet(t, t));
  const right = (cards >>> makeCard(t, JACK)) & 1;
  const left = (cards >>> makeCard(sameColor(t), JACK)) & 1;
  const ace = (cards >>> makeCard(t, ACE)) & 1;
  if (n < 3 || n > 4 || !right) return null;
  if (left && ace) return `Both bowers and ace, ${n} trump`;
  if (left) return `Both bowers, ${n} trump`;
  if (ace) return `Right and ace, ${n} trump`;
  return `Right bower, ${n} trump`;
}

for (let d = 0; d < DEALS; d++) {
  const h = startHand(DEFAULT_RULES, 0, randomDeal(DEFAULT_RULES, rng));
  while (h.phase === 'bid1') {
    const pos = positionOf(h.turn, h.dealer);
    const suit = h.deal.upSuit;
    let cards = h.hands[h.turn];
    if (h.turn === h.dealer) {
      cards |= 1 << h.deal.upcard;
      cards &= ~(1 << customaryDiscard(cards, suit));
    }
    // One situation per deal keeps the run short without biasing any of them.
    if (d % 4 === pos) {
      const cell = byTrump[pos][count(cards & suitSet(suit, suit))];
      const called = run(h, { type: 'order', alone: false });
      cell.n++;
      cell.call += net(called, h.turn);
      cell.euchred += called.result!.euchred ? 1 : 0;
      cell.pass += net(run(h, { type: 'pass' }), h.turn);
      if (pos === 3) {
        const name = holding(cards, suit);
        if (name) {
          const alone = run(h, { type: 'order', alone: true });
          const l = lone.get(name) ?? { n: 0, sweep: 0, alone: 0, partner: 0 };
          lone.set(name, l);
          l.n++;
          const swept = alone.result!.makerTricks === 5;
          l.sweep += swept ? LONE_SWEEPS_KEPT : 0;
          l.alone += net(alone, h.turn) - (swept ? 3 * (1 - LONE_SWEEPS_KEPT) : 0);
          l.partner += net(called, h.turn);
        }
      }
    }
    applyAction(h, chooseBid(h, SOLID, rng));
  }
  playOut(h, rng, applyAction);
  const last = h.bids[h.bids.length - 1];
  caller[(last.round - 1) * 4 + positionOf(last.seat, h.dealer)]++;
  euchres += h.result!.euchred ? 1 : 0;
  sweeps += h.result!.makerTricks === 5 ? 1 : 0;
  loners += h.alone ? 1 : 0;
  leadersWin += h.result!.winner === teamOf(h.dealer) ? 1 : 0;
}

const round = (x: number, digits = 3): number => Number(x.toFixed(digits));
const facts: Facts = {
  callByTrump: byTrump.map((row) =>
    row.map((c) => ({ hands: c.n, call: round(c.call / c.n), pass: round(c.pass / c.n), euchred: round(c.euchred / c.n) })),
  ),
  callers: caller.map((c) => round(c / DEALS)),
  lone: [...lone]
    .map(([holding, l]) => ({ holding, hands: l.n, sweep: round(l.sweep / l.n), alone: round(l.alone / l.n), partner: round(l.partner / l.n) }))
    .sort((a, b) => b.alone - a.alone),
  euchred: round(euchres / DEALS),
  swept: round(sweeps / DEALS),
  alone: round(loners / DEALS),
  dealerScores: round(leadersWin / DEALS),
};
writeFileSync(new URL('../src/ai/facts.json', import.meta.url), JSON.stringify(facts, null, 1));
console.log(JSON.stringify(facts));
