/**
 * Shows where the solid policy loses points according to the engine, grouped
 * by kind of decision, with the costliest examples of each. Used to improve
 * the policy.
 *
 * Usage: `npx tsx scripts/leaks.ts [hands] [seed] [examples per kind]`.
 */
import { analyze, isForced } from '../src/ai/analyze';
import { chooseAction, SOLID } from '../src/ai/policy';
import { cardLabel, sortForDisplay, SUIT_GLYPHS } from '../src/engine/cards';
import {
  applyAction,
  partnerOf,
  randomDeal,
  sameAction,
  startHand,
  trickSize,
  type Action,
  type HandState,
  type Seat,
} from '../src/engine/hand';
import { seededRng } from '../src/engine/rng';
import { BASELINE_RULES } from '../src/engine/rules';

const hands = Number(process.argv[2] ?? 300);
const rng = seededRng(Number(process.argv[3] ?? 1));
const shown = Number(process.argv[4] ?? 3);

interface Leak {
  cost: number;
  text: string;
}
const kinds = new Map<string, { n: number; cost: number; worst: Leak[] }>();

const label = (a: Action): string =>
  a.type === 'play' || a.type === 'discard'
    ? cardLabel(a.card)
    : `${a.type}${a.type === 'call' ? SUIT_GLYPHS[a.suit] : ''}${'alone' in a && a.alone ? ' alone' : ''}`;

function kindOf(h: HandState): string {
  if (h.phase !== 'play') return h.phase;
  const role = h.maker === h.turn ? 'maker' : h.maker === partnerOf(h.turn) ? 'partner' : 'defender';
  const trick = h.trickWinners.length === 0 ? 'first' : 'later';
  return `${['lead', '2nd', '3rd', '4th'][trickSize(h)]} ${role} ${trick}${h.alone ? ' lone' : ''}`;
}

for (let n = 0; n < hands; n++) {
  const h = startHand(BASELINE_RULES, (n & 3) as Seat, randomDeal(BASELINE_RULES, rng));
  while (h.phase !== 'done') {
    const action = chooseAction(h, SOLID, rng);
    if (!isForced(h)) {
      const result = analyze(h, [0, 0], { layouts: 400, seed: n + 1 });
      const mine = result.options.find((o) => sameAction(o.action, action))!;
      const kind = kinds.get(kindOf(h)) ?? { n: 0, cost: 0, worst: [] };
      kinds.set(kindOf(h), kind);
      kind.n++;
      kind.cost += mine.cost;
      const table = h.plays.map((c, i) => `${h.playSeats[i]}:${cardLabel(c)}`).join(' ');
      const trump = h.trump === null ? `up ${cardLabel(h.deal.upcard)}` : `trump ${SUIT_GLYPHS[h.trump]} by ${h.maker}`;
      kind.worst.push({
        cost: mine.cost,
        text: `${trump} dealer ${h.dealer} seat ${h.turn} holds ${sortForDisplay(h.hands[h.turn], h.trump).map(cardLabel).join(' ')} | ${table} | chose ${label(action)}, better ${label(result.options[0].action)}`,
      });
      kind.worst.sort((x, y) => y.cost - x.cost).splice(shown);
    }
    applyAction(h, action);
  }
}

for (const [name, k] of [...kinds].sort((x, y) => y[1].cost - x[1].cost)) {
  console.log(`${name}: ${(k.cost / hands).toFixed(4)}/hand, ${k.n} decisions, ${(k.cost / k.n).toFixed(3)} each`);
  for (const w of k.worst) console.log(`   ${w.cost.toFixed(2)}  ${w.text}`);
}
