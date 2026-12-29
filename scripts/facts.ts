/**
 * Measures the figures quoted in the strategy guide and writes them to
 * `src/ai/facts.json`, once with the Canadian loner rule and once without.
 * Uses solid play in every seat.
 *
 * Usage: `npm run facts -- [deals per rule set]`.
 */
import { writeFileSync } from 'node:fs';
import { customaryDiscard, LONE_SWEEPS_KEPT } from '../src/ai/bidding';
import type { Facts, FactSets } from '../src/ai/facts';
import { chooseBid, playOut, SOLID } from '../src/ai/policy';
import { count, makeCard, sameColor, suitSet, ACE, JACK, type CardSet, type Suit } from '../src/engine/cards';
import { applyAction, cloneHand, mayOrderWithPartner, positionOf, randomDeal, startHand, teamOf, type Action, type HandState, type Seat } from '../src/engine/hand';
import { seededRng, type Rng } from '../src/engine/rng';
import { BASELINE_RULES, type Rules } from '../src/engine/rules';

const DEALS = Number(process.argv[2] ?? 600000);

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

function run(h: HandState, action: Action, rng: Rng): HandState {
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

/** Net points of a hand the seat played alone, allowing for sweeps that sharper defenders would have stopped. */
const loneNet = (h: HandState, seat: Seat): number =>
  net(h, seat) - (h.result!.makerTricks === 5 ? 3 * (1 - LONE_SWEEPS_KEPT) : 0);

const round = (x: number, digits = 3): number => Number(x.toFixed(digits));

/** Deals and bids hands under the given rules, and averages the results. */
function measure(rules: Rules): Facts {
  const rng = seededRng(99);
  const byTrump: Sum[][] = Array.from({ length: 4 }, () => Array.from({ length: 6 }, () => ({ n: 0, call: 0, pass: 0, euchred: 0 })));
  const caller = [0, 0, 0, 0, 0, 0, 0, 0];
  const lone = new Map<string, LoneSum>();
  let euchres = 0;
  let sweeps = 0;
  let loners = 0;
  let leadersWin = 0;

  for (let d = 0; d < DEALS; d++) {
    const h = startHand(rules, 0, randomDeal(rules, rng));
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
        // Under the Canadian rule the dealer's partner can only order up alone.
        const forcedAlone = !mayOrderWithPartner(h);
        const called = run(h, { type: 'order', alone: forcedAlone }, rng);
        cell.n++;
        cell.call += forcedAlone ? loneNet(called, h.turn) : net(called, h.turn);
        cell.euchred += called.result!.euchred ? 1 : 0;
        cell.pass += net(run(h, { type: 'pass' }, rng), h.turn);
        if (pos === 3) {
          const name = holding(cards, suit);
          if (name) {
            const alone = run(h, { type: 'order', alone: true }, rng);
            const l = lone.get(name) ?? { n: 0, sweep: 0, alone: 0, partner: 0 };
            lone.set(name, l);
            l.n++;
            const swept = alone.result!.makerTricks === 5;
            l.sweep += swept ? LONE_SWEEPS_KEPT : 0;
            l.alone += loneNet(alone, h.turn);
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

  return {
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
}

const sets: FactSets = {
  baseline: measure(BASELINE_RULES),
  canadian: measure({ ...BASELINE_RULES, canadianLoner: true }),
};
writeFileSync(new URL('../src/ai/facts.json', import.meta.url), JSON.stringify(sets, null, 1));
console.log(JSON.stringify(sets));
