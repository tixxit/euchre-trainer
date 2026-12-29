/**
 * Guesses at the hidden cards. Deals the unseen cards at random in every way
 * consistent with what one player knows, then favours deals in which the other
 * players' bids and plays so far would have made sense.
 */
import { bit, count, firstCard, suitSet, SUITS, toCards, type Card, type CardSet } from '../engine/cards';
import {
  applyAction,
  cloneHand,
  deckFor,
  isSitting,
  playable,
  SEATS,
  startHand,
  type Action,
  type HandState,
  type Seat,
} from '../engine/hand';
import { shuffle, type Rng } from '../engine/rng';
import { bidValues, chooseCard, SOLID } from './policy';
import { customaryDiscard } from './bidding';

/** A possible complete deal, with its plausibility relative to others. */
export interface World {
  state: HandState;
  /** The deal that would have led here. */
  dealt: CardSet[];
  weight: number;
}

/** What one player can legitimately see: everyone else's cards are blanked. */
export function redact(h: HandState, seat: Seat): HandState {
  const view = cloneHand(h);
  view.deal = {
    ...h.deal,
    hands: h.deal.hands.map((cards, s) => (s === seat ? cards : 0)),
    kitty: 0,
  };
  for (const s of SEATS) if (s !== seat) view.hands[s] = 0;
  if (seat !== h.dealer) view.discard = null;
  return view;
}

/** Whether the dealer took the upcard into hand. */
export function dealerPickedUp(h: HandState): boolean {
  const last = h.bids[h.bids.length - 1];
  return last !== undefined && last.action.type === 'order' && !isSitting(h, h.dealer);
}

/** The unseen cards and how they must be shared out, from one player's view. */
interface Puzzle {
  seat: Seat;
  pool: Card[];
  /** Cards each hidden seat still needs. */
  need: number[];
  /** Cards each hidden seat may hold, given the suits it has shown out of. */
  allowed: CardSet[];
  /** Cards already known to be in each hidden hand. */
  known: CardSet[];
  /** Whether the dealer's hand needs an extra card to stand for its discard. */
  hiddenDiscard: boolean;
  playedBy: CardSet[];
}

function makePuzzle(h: HandState, seat: Seat): Puzzle {
  const playedBy = [0, 0, 0, 0];
  h.plays.forEach((c, i) => (playedBy[h.playSeats[i]] |= bit(c)));
  const pickedUp = dealerPickedUp(h);
  const upcard = bit(h.deal.upcard);
  const known = [0, 0, 0, 0];
  let gone = h.played | h.hands[seat] | upcard;
  if (seat === h.dealer && h.discard !== null) gone |= bit(h.discard);

  const allowed = [0, 0, 0, 0];
  const need = [0, 0, 0, 0];
  let hiddenDiscard = false;
  for (const s of SEATS) {
    if (s === seat) continue;
    let ok = deckFor(h.rules);
    if (h.trump !== null) {
      for (const suit of SUITS) if ((h.voids[s] >>> suit) & 1) ok &= ~suitSet(suit, h.trump);
    }
    allowed[s] = ok;
    need[s] = 5 - count(playedBy[s]);
    if (s === h.dealer && pickedUp && h.phase !== 'discard') {
      hiddenDiscard = true;
      const stillHeld = (h.played & upcard) === 0 && (ok & upcard) !== 0 && need[s] > 0;
      if (stillHeld) {
        known[s] = upcard;
        need[s]--;
      }
      // If it can be in neither place, the upcard itself was the discard.
      if ((h.played & upcard) === 0 && !stillHeld) hiddenDiscard = false;
    }
  }
  return { seat, pool: toCards(deckFor(h.rules) & ~gone), need, allowed, known, hiddenDiscard, playedBy };
}

/** Deals the pool to the hidden seats within their constraints, or null if this try got stuck. */
function dealOut(p: Puzzle, rng: Rng): CardSet[] | null {
  const pool = shuffle(p.pool.slice(), rng);
  const hands = p.known.slice();
  let left = pool.reduce((set, c) => set | bit(c), 0);
  // Fill the most restricted hands first, so that dead ends are rare.
  const order = SEATS.filter((s) => p.need[s] > 0).sort(
    (a, b) => count(p.allowed[a] & left) - p.need[a] - (count(p.allowed[b] & left) - p.need[b]),
  );
  for (const s of order) {
    let need = p.need[s];
    for (const c of pool) {
      if (need === 0) break;
      if (left & p.allowed[s] & bit(c)) {
        hands[s] |= bit(c);
        left &= ~bit(c);
        need--;
      }
    }
    if (need > 0) return null;
  }
  return hands;
}

const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));

/** How sharply bids are assumed to follow hand values, in points. */
const BID_SPREAD = 0.3;

/** How plausible it is that the seat to act, holding its cards, made this bid. */
export function bidLikelihood(h: HandState, action: Action): number {
  const v = bidValues(h);
  const best = Math.max(v.withPartner, v.alone);
  const callChance = sigmoid((best - v.pass) / BID_SPREAD);
  if (action.type === 'pass') return 0.03 + 0.97 * (1 - callChance);
  let p = 0.03 + 0.97 * callChance;
  if (action.type === 'call' && action.suit !== v.suit) p *= 0.12;
  if (action.type === 'order' || action.type === 'call') {
    const aloneChance = sigmoid((v.alone - v.withPartner) / BID_SPREAD);
    p *= 0.05 + 0.95 * (action.alone ? aloneChance : 1 - aloneChance);
  }
  return p;
}

/** Relative weight of a play the solid policy would not have chosen. */
const SURPRISE = 0.35;

/** Settings of {@link sampleWorlds}. */
export interface SampleOptions {
  /** Learn from the bids others made (default true). */
  readBids?: boolean;
  /** Learn from the cards others chose (default false: it did not improve play in tests). */
  readPlays?: boolean;
}

/**
 * Builds up to `n` weighted worlds consistent with what `seat` knows about
 * `h`. Only information in the redacted view is used, so the true hidden cards
 * have no influence.
 */
export function sampleWorlds(h: HandState, seat: Seat, n: number, rng: Rng, options: SampleOptions = {}): World[] {
  const { readBids = true, readPlays = false } = options;
  const view = redact(h, seat);
  const puzzle = makePuzzle(view, seat);
  const worlds: World[] = [];
  const steps = readBids || readPlays ? actionsSoFar(view) : [];
  const informative = steps.some((s) => s.seat !== seat);
  for (let tries = 0; worlds.length < n && tries < n * 20; tries++) {
    const hands = dealOut(puzzle, rng);
    if (!hands) continue;
    const world = completeWorld(view, puzzle, hands, rng);
    if (informative) world.weight *= plausibility(view, seat, world, steps, readBids, readPlays, rng);
    worlds.push(world);
  }
  return worlds;
}

/** Turns dealt-out hands into a full state, inventing the dealer's discard if it is hidden. */
function completeWorld(view: HandState, p: Puzzle, hands: CardSet[], rng: Rng): World {
  const state = cloneHand(view);
  const upcard = bit(view.deal.upcard);
  let weight = 1;
  for (const s of SEATS) if (s !== p.seat) state.hands[s] = hands[s];
  const used = hands.reduce((a, b) => a | b, 0);
  let kitty = p.pool.reduce((set, c) => (used & bit(c) ? set : set | bit(c)), 0);

  const dealer = view.dealer;
  if (p.hiddenDiscard) {
    // The buried card is one of the leftovers: favour those the dealer would have buried.
    const kept = hands[dealer] | p.playedBy[dealer];
    const natural = toCards(kitty).filter((c) => customaryDiscard(kept | bit(c), view.trump!) === c);
    const from = natural.length > 0 ? natural : toCards(kitty);
    state.discard = from[(rng() * from.length) | 0];
    kitty &= ~bit(state.discard);
    // Count every buried card that explains the hand, or a token amount if none does.
    weight = natural.length > 0 ? natural.length : 0.15;
  } else if (dealerPickedUp(view) && dealer !== p.seat && view.phase !== 'discard') {
    state.discard = view.deal.upcard;
  }

  const dealt = SEATS.map((s) => {
    if (s === p.seat) return view.deal.hands[s];
    let cards = state.hands[s] | p.playedBy[s];
    if (s === dealer && dealerPickedUp(view)) {
      if (state.discard !== null) cards |= bit(state.discard);
      cards &= ~upcard;
    }
    return cards;
  });
  state.deal = { ...view.deal, hands: dealt, kitty };
  return { state, dealt, weight };
}

/** One recorded action and who took it. */
interface Step {
  seat: Seat;
  action: Action;
}

/** Reconstructs the order of public actions from a state. */
function actionsSoFar(h: HandState): Step[] {
  const steps: Step[] = h.bids.map((b) => ({ seat: b.seat, action: b.action }));
  h.plays.forEach((card, i) => steps.push({ seat: h.playSeats[i], action: { type: 'play', card } }));
  return steps;
}

/** How well a world explains everything the other players have done. */
function plausibility(
  view: HandState,
  me: Seat,
  world: World,
  steps: Step[],
  readBids: boolean,
  readPlays: boolean,
  rng: Rng,
): number {
  let weight = 1;
  const h = startHand(view.rules, view.dealer, world.state.deal);
  for (const step of steps) {
    if (h.phase === 'discard') applyAction(h, { type: 'discard', card: world.state.discard ?? firstCard(h.hands[h.turn]) });
    while (h.phase === 'defend') applyAction(h, { type: 'defend', alone: view.loneDefender === h.turn });
    const other = step.seat !== me;
    if (step.action.type !== 'play') {
      if (other && readBids) weight *= bidLikelihood(h, step.action);
    } else {
      if (!readPlays) break;
      if (other) {
        const legal = playable(h);
        if ((legal & (legal - 1)) !== 0 && chooseCard(h, SOLID, rng) !== step.action.card) weight *= SURPRISE;
      }
    }
    applyAction(h, step.action);
  }
  return weight;
}

/**
 * Trims weighted worlds to `n` equally likely ones by systematic resampling.
 * Very plausible worlds may appear more than once.
 */
export function resample(worlds: World[], n: number, rng: Rng): World[] {
  const total = worlds.reduce((sum, w) => sum + w.weight, 0);
  const out: World[] = [];
  const step = total / n;
  let at = rng() * step;
  let sum = 0;
  for (const w of worlds) {
    sum += w.weight;
    while (at < sum && out.length < n) {
      out.push(w);
      at += step;
    }
  }
  return out;
}
