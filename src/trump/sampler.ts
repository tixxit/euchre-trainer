/**
 * Guesses at the hidden cards in Trump. Deals the unseen cards in every way
 * that fits what one player knows, each equally likely, then favours deals in
 * which the picker's five cards would have led them to the suit they named.
 */
import { SUITS, type Suit } from '../engine/cards';
import { shuffle, type Rng } from '../engine/rng';
import { addCard, FULL_SUIT, handSize, makeCard, noCards, toCards, toHolding, type Card, type Holding } from './cards';
import { cloneHand, SEATS, unseenBy, type Seat, type TrumpState } from './hand';
import { pickLikelihood } from './picking';

/** What one player can legitimately see: everyone else's cards are blanked. */
export function redact(h: TrumpState, seat: Seat): TrumpState {
  const view = cloneHand(h);
  const blank = (holdings: Holding[], keep: boolean): Holding[] => holdings.map((cards, s) => (keep && s === seat ? cards : noCards()));
  // Even the player's own later cards are unknown until trump is named.
  view.deal = { hands: blank(h.deal.hands, h.phase !== 'pick'), first: blank(h.deal.first, true) };
  view.hands = blank(view.hands, true);
  return view;
}

/** One way to share out a suit between the three hidden hands, and how many deals it leads to. */
interface Split {
  counts: number[];
  ways: number;
}

const factorial = [1];
for (let i = 1; i <= 13; i++) factorial.push(factorial[i - 1] * i);

/**
 * Shares out hidden cards between three hands of known sizes, some of which
 * are known to lack certain suits. Every possible deal is equally likely,
 * which it achieves by counting the deals behind each way of splitting a suit.
 */
export class Dealer {
  private readonly cards: Card[][];
  private readonly memo = new Map<number, Split[]>();

  /**
   * `unseen` are the hidden cards, `need` the size of each hidden hand, and
   * `voids` a bitmask per hand of the suits it cannot hold.
   */
  constructor(
    unseen: Holding,
    private readonly need: readonly number[],
    private readonly voids: readonly number[],
  ) {
    this.cards = SUITS.map((s) => {
      const suit = noCards();
      suit[s] = unseen[s];
      return toCards(suit);
    });
  }

  /** The ways to split suit `s` and the later ones when the hands still need `a`, `b` and `c` cards. */
  private splits(s: number, a: number, b: number, c: number): Split[] {
    const key = s * 4096 + a * 256 + b * 16 + c;
    let out = this.memo.get(key);
    if (out) return out;
    out = [];
    const n = this.cards[s].length;
    const most = (i: number, need: number): number => ((this.voids[i] >> s) & 1 ? 0 : Math.min(need, n));
    for (let i = 0; i <= most(0, a); i++) {
      for (let j = 0; j <= Math.min(most(1, b), n - i); j++) {
        const k = n - i - j;
        if (k > most(2, c)) continue;
        const later = s === 3 ? (a === i && b === j && c === k ? 1 : 0) : this.total(s + 1, a - i, b - j, c - k);
        if (later > 0) out.push({ counts: [i, j, k], ways: (factorial[n] / (factorial[i] * factorial[j] * factorial[k])) * later });
      }
    }
    this.memo.set(key, out);
    return out;
  }

  private total(s: number, a: number, b: number, c: number): number {
    return this.splits(s, a, b, c).reduce((sum, x) => sum + x.ways, 0);
  }

  /** Number of different deals that fit. */
  get deals(): number {
    return this.total(0, this.need[0], this.need[1], this.need[2]);
  }

  /** One deal, as the three hidden hands. There must be at least one that fits. */
  deal(rng: Rng): Holding[] {
    const hands = [noCards(), noCards(), noCards()];
    const need = this.need.slice();
    for (const s of SUITS) {
      const options = this.splits(s, need[0], need[1], need[2]);
      let at = rng() * options.reduce((sum, x) => sum + x.ways, 0);
      let chosen = options[options.length - 1];
      for (const o of options) {
        at -= o.ways;
        if (at < 0) {
          chosen = o;
          break;
        }
      }
      const pool = shuffle(this.cards[s].slice(), rng);
      let next = 0;
      for (let i = 0; i < 3; i++) {
        for (let n = chosen.counts[i]; n > 0; n--) addCard(hands[i], pool[next++]);
        need[i] -= chosen.counts[i];
      }
    }
    return hands;
  }
}

/** Times more layouts to draw than needed when they have to be weighed against the picker's choice. */
const SPARES = 3;

/**
 * Builds `n` equally plausible full states consistent with what `seat` knows
 * about `h`. Only the redacted view is used, so the true hidden cards have no
 * influence. Very plausible layouts may appear more than once.
 */
export function sampleWorlds(h: TrumpState, seat: Seat, n: number, rng: Rng): TrumpState[] {
  const view = redact(h, seat);
  if (view.phase === 'pick') return Array.from({ length: n }, () => dealRest(view, seat, rng));
  const hidden = SEATS.filter((s) => s !== seat);
  const playedBy = SEATS.map(() => noCards());
  view.plays.forEach((c, i) => addCard(playedBy[view.playSeats[i]], c));
  const need = hidden.map((s) => 13 - handSize(playedBy[s]));
  const dealer = new Dealer(unseenBy(view, seat), need, hidden.map((s) => view.voids[s]));

  const makeWorld = (hands: Holding[]): TrumpState => {
    const world = cloneHand(view);
    hidden.forEach((s, i) => (world.hands[s] = hands[i]));
    return world;
  };
  if (view.picker === seat) return Array.from({ length: n }, () => makeWorld(dealer.deal(rng)));

  const at = hidden.indexOf(view.picker);
  const drawn = Array.from({ length: n * SPARES }, () => {
    const hands = dealer.deal(rng);
    return { hands, weight: explainsPick(hands[at], playedBy[view.picker], view.trump!, rng) };
  });
  return resample(drawn, n, rng).map((d) => makeWorld(d.hands.map((cards) => cards.slice())));
}

/** How well a picker's cards, held and played, explain the trump they named, guessing which five came first. */
function explainsPick(held: Holding, played: Holding, trump: Suit, rng: Rng): number {
  const cards = toCards(held.map((ranks, s) => ranks | played[s]));
  for (let i = 0; i < 5; i++) {
    const j = i + ((rng() * (cards.length - i)) | 0);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return pickLikelihood(toHolding(cards.slice(0, 5)), trump);
}

/** Completes the deal for a picker who has seen only five cards. */
function dealRest(view: TrumpState, seat: Seat, rng: Rng): TrumpState {
  const mine = view.hands[seat];
  const pool: Card[] = [];
  for (const s of SUITS) for (let r = 0; r < 13; r++) if (((FULL_SUIT & ~mine[s]) >> r) & 1) pool.push(makeCard(s, r));
  shuffle(pool, rng);
  const hands = SEATS.map(() => noCards());
  hands[seat] = mine.slice();
  let next = 0;
  for (const s of SEATS) {
    for (let need = s === seat ? 8 : 13; need > 0; need--) addCard(hands[s], pool[next++]);
  }
  const world = cloneHand(view);
  world.deal = { hands, first: view.deal.first };
  return world;
}

/** Something with a plausibility relative to others. */
interface Weighted {
  weight: number;
}

/** Trims weighted items to `n` equally likely ones by systematic resampling. */
function resample<T extends Weighted>(items: T[], n: number, rng: Rng): T[] {
  const step = items.reduce((sum, w) => sum + w.weight, 0) / n;
  const out: T[] = [];
  let at = rng() * step;
  let sum = 0;
  for (const item of items) {
    sum += item.weight;
    while (at < sum && out.length < n) {
      out.push(item);
      at += step;
    }
  }
  // Rounding can leave the last place empty.
  while (out.length < n) out.push(items[items.length - 1]);
  return out;
}
