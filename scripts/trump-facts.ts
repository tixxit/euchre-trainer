/**
 * Fits the model for picking trump and measures how hands of Trump end, from
 * hands played out with the sound policy in every seat. Writes the results to
 * `src/trump/facts.json`.
 *
 * Usage: `npm run trump-facts -- [hands]`
 */
import { writeFileSync } from 'node:fs';
import { SUITS } from '../src/engine/cards';
import { seededRng } from '../src/engine/rng';
import { ACE, above, JACK, size } from '../src/trump/cards';
import { applyAction, randomDeal, startHand, teamOf, type Seat, type TrumpState } from '../src/trump/hand';
import { PICK_FEATURES, pickFeatures } from '../src/trump/picking';
import { playOut } from '../src/trump/policy';
import { DEFAULT_TRUMP_RULES } from '../src/trump/rules';

const hands = Number(process.argv[2] ?? 300_000);
const rng = seededRng(11);

/** Solves the square linear system `a x = b` by elimination with pivoting, overwriting both. */
function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let k = c; k < n; k++) a[r][k] -= f * a[c][k];
      b[r] -= f * b[c];
    }
  }
  return b.map((v, i) => v / a[i][i]);
}

/** Hands won out of those played. */
interface Tally {
  wins: number;
  played: number;
}

// Play every deal once with each suit as trump, and regress the results on the picker's five cards.
const k = PICK_FEATURES.length;
const xx = Array.from({ length: k }, () => new Array<number>(k).fill(0));
const xy = new Array<number>(k).fill(0);
/** By trumps among the first five, then by how many of them are jack or better (2 means two or more). */
const byHolding: Tally[][] = Array.from({ length: 6 }, () => Array.from({ length: 3 }, () => ({ wins: 0, played: 0 })));
for (let n = 0; n < hands; n++) {
  const dealer = (n & 3) as Seat;
  const deal = randomDeal(rng);
  for (const suit of SUITS) {
    const h = startHand(DEFAULT_TRUMP_RULES, dealer, deal);
    const five = h.hands[h.picker];
    const x = pickFeatures(five, suit);
    applyAction(h, { type: 'pick', suit });
    playOut(h, rng);
    const won = h.result!.winner === teamOf(h.picker) ? 1 : 0;
    for (let i = 0; i < k; i++) {
      if (x[i] === 0) continue;
      xy[i] += x[i] * won;
      for (let j = 0; j < k; j++) xx[i][j] += x[i] * x[j];
    }
    const cell = byHolding[size(five[suit])][Math.min(size(above(five[suit], JACK - 1)), 2)];
    cell.wins += won;
    cell.played++;
  }
}
const pick = solve(xx, xy);

/** Plays new hands with the fitted picks. The rules play on after seven straight, so that all thirteen can be counted. */
function* soundHands(): Generator<TrumpState> {
  const score = (h: TrumpState, suit: (typeof SUITS)[number]): number =>
    pickFeatures(h.hands[h.picker], suit).reduce((sum, v, i) => sum + v * pick[i], 0);
  for (let n = 0; n < hands * 2; n++) {
    const h = startHand({ ...DEFAULT_TRUMP_RULES, allThirteen: true }, (n & 3) as Seat, randomDeal(rng));
    applyAction(h, { type: 'pick', suit: SUITS.reduce((a, b) => (score(h, b) > score(h, a) ? b : a)) });
    playOut(h, rng);
    yield h;
  }
}

const ends = { pickerWins: 0, pickerStraight: 0, pickerAll: 0, othersStraight: 0, othersAll: 0 };
const lengths = new Array<number>(6).fill(0);
let withAce = 0;
for (const h of soundHands()) {
  const ours = h.result!.winner === teamOf(h.picker);
  const all = h.tricks.includes(13);
  if (ours) ends.pickerWins++;
  if (h.result!.straight) ends[ours ? 'pickerStraight' : 'othersStraight']++;
  if (all) ends[ours ? 'pickerAll' : 'othersAll']++;
  const five = h.deal.first[h.picker][h.trump!];
  lengths[size(five)]++;
  withAce += (five >> ACE) & 1;
}
const share = (n: number): number => Number((n / (hands * 2)).toFixed(5));

const facts = {
  pick: pick.map((w) => Number(w.toFixed(4))),
  rates: Object.fromEntries(Object.entries(ends).map(([name, n]) => [name, share(n)])),
  /** Share of sound picks made on each number of trumps, 0 to 5. */
  pickedOn: lengths.map(share),
  pickedWithAce: share(withAce),
  /** Winning chance by trumps held (0 to 5) and honours among them (0, 1, 2 or more); null if impossible. */
  byHolding: byHolding.map((row) => row.map((c) => (c.played === 0 ? null : Number((c.wins / c.played).toFixed(4))))),
};
writeFileSync(new URL('../src/trump/facts.json', import.meta.url), `${JSON.stringify(facts, null, 1)}\n`);
console.log(facts);
PICK_FEATURES.forEach((name, i) => console.log(name.padEnd(12), pick[i].toFixed(4)));
