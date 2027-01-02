/**
 * Pits two ways of playing Trump against each other over duplicate deals:
 * every deal is played twice with the teams swapped, so the luck of the cards
 * cancels out.
 *
 * Usage: `npm run trump-arena -- <A> <B> [deals] [seed]`, where each side is
 * `solid`, `mc:<layouts>` (the analysis engine) or a character's id.
 */
import { seededRng } from '../src/engine/rng';
import { bestAction } from '../src/trump/analyze';
import { applyAction, randomDeal, startHand, teamOf, type Seat, type TrumpAction, type TrumpState } from '../src/trump/hand';
import { decide, trumpPersonaById } from '../src/trump/personas';
import { chooseAction, SOLID } from '../src/trump/policy';
import { DEFAULT_TRUMP_RULES } from '../src/trump/rules';

const [nameA = 'mc:60', nameB = 'solid', dealsText = '500', seedText = '1'] = process.argv.slice(2);
const rng = seededRng(Number(seedText));

/** The player a name on the command line stands for. */
function method(name: string): (h: TrumpState) => TrumpAction {
  if (name === 'solid') return (h) => chooseAction(h, SOLID, rng);
  const [kind, layouts] = name.split(':');
  if (kind === 'mc') return (h) => bestAction(h, [0, 0], { layouts: Number(layouts), seed: (rng() * 1e9) | 0 });
  return (h) => decide(trumpPersonaById(name), h, [0, 0], rng);
}

const a = method(nameA);
const b = method(nameB);
const deals = Number(dealsText);
let sum = 0;
let squares = 0;
for (let n = 0; n < deals; n++) {
  const deal = randomDeal(rng);
  let wins = 0;
  for (const teamA of [0, 1]) {
    const h = startHand(DEFAULT_TRUMP_RULES, (n & 3) as Seat, deal);
    while (h.phase !== 'done') applyAction(h, (teamOf(h.turn) === teamA ? a : b)(h));
    if (h.result!.winner === teamA) wins++;
  }
  sum += wins / 2;
  squares += (wins / 2) ** 2;
}
const mean = sum / deals;
const error = Math.sqrt((squares / deals - mean * mean) / deals);
console.log(`${nameA} beats ${nameB} on ${(mean * 100).toFixed(1)} ± ${(error * 100).toFixed(1)}% of hands, over ${deals} deals`);
