/**
 * Pits two playing methods against each other over duplicate deals: every deal
 * is played twice with the teams swapped, so the luck of the cards cancels out.
 *
 * Usage: `npm run arena -- <method A> <method B> [deals] [seed]`, where a
 * method is `solid`, `mc:<layouts>` (engine), `dd:<layouts>` (engine with
 * perfect-information playouts); append `-nobids` to stop it learning
 * from bids, `-plays` to have it learn from plays, or `-bidonly` / `-playonly` to use it for one
 * part of the hand and the solid policy for the other.
 */
import { bestAction } from '../src/ai/analyze';
import { chooseAction, SOLID } from '../src/ai/policy';
import { applyAction, randomDeal, startHand, teamOf, type Action, type HandState, type Seat } from '../src/engine/hand';
import { seededRng } from '../src/engine/rng';
import { BASELINE_RULES } from '../src/engine/rules';

type Method = (h: HandState) => Action;

const [nameA = 'mc:100', nameB = 'solid', dealsText = '1000', seedText = '1'] = process.argv.slice(2);
const rng = seededRng(Number(seedText));

function method(name: string): Method {
  const solid: Method = (h) => chooseAction(h, SOLID, rng);
  const [spec, ...flags] = name.split('-');
  if (spec === 'solid') return solid;
  const [kind, layouts] = spec.split(':');
  const engine: Method = (h) =>
    bestAction(h, [0, 0], {
      layouts: Number(layouts),
      seed: (rng() * 1e9) | 0,
      playout: kind === 'dd' ? 'solver' : 'policy',
      readBids: !flags.includes('nobids'),
      readPlays: flags.includes('plays'),
    });
  return (h) => {
    if (flags.includes('bidonly') && h.phase === 'play') return solid(h);
    if (flags.includes('playonly') && h.phase !== 'play') return solid(h);
    return engine(h);
  };
}

const a = method(nameA);
const b = method(nameB);
const deals = Number(dealsText);
let sum = 0;
let squares = 0;
for (let n = 0; n < deals; n++) {
  const dealer = (n & 3) as Seat;
  const deal = randomDeal(BASELINE_RULES, rng);
  let diff = 0;
  for (const teamA of [0, 1]) {
    const h = startHand(BASELINE_RULES, dealer, deal);
    while (h.phase !== 'done') applyAction(h, (teamOf(h.turn) === teamA ? a : b)(h));
    diff += h.result!.winner === teamA ? h.result!.points : -h.result!.points;
  }
  sum += diff / 2;
  squares += (diff / 2) ** 2;
}
const mean = sum / deals;
const se = Math.sqrt((squares / deals - mean * mean) / deals);
console.log(`${nameA} vs ${nameB}: ${mean.toFixed(3)} ± ${se.toFixed(3)} points per hand over ${deals} deals`);
