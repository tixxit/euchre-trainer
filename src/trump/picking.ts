/** How good five cards are for naming each suit, from a model fitted to simulated hands. */
import { SUITS, type Suit } from '../engine/cards';
import { ACE, highest, KING, QUEEN, size, TEN, type Holding } from './cards';
import facts from './facts.json';

/** Names of the inputs of the picking model, in the order of its weights. */
export const PICK_FEATURES = [
  'trump0', 'trump1', 'trump2', 'trump3', 'trump4', 'trump5',
  'trumpTen', 'trumpJack', 'trumpQueen', 'trumpKing', 'trumpAce',
  'sideQueens', 'sideKings', 'sideAces', 'sideVoids',
] as const;

/**
 * Inputs of the picking model for naming `trump` with these five cards: how
 * many trumps (one of six flags), which of the top five trumps, then counts of
 * queens, kings, aces and missing suits outside trump.
 */
export function pickFeatures(five: Holding, trump: Suit): number[] {
  const out = new Array<number>(PICK_FEATURES.length).fill(0);
  out[size(five[trump])] = 1;
  for (let r = TEN; r <= ACE; r++) out[6 + r - TEN] = (five[trump] >> r) & 1;
  for (const s of SUITS) {
    if (s === trump) continue;
    for (let r = QUEEN; r <= ACE; r++) out[11 + r - QUEEN] += (five[s] >> r) & 1;
    if (five[s] === 0) out[14]++;
  }
  return out;
}

/** Estimated chance, 0 to 1, that the picker's side wins after naming `trump` with these five cards. */
export function pickValue(five: Holding, trump: Suit): number {
  const x = pickFeatures(five, trump);
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i] * facts.pick[i];
  return sum;
}

/** Ways of choosing a trump suit: by the fitted model, by length alone, or by high cards. */
export type PickMethod = 'sound' | 'length' | 'honours';

/** Score of a suit under a method, on roughly the scale of a winning chance. */
export function pickScore(five: Holding, trump: Suit, method: PickMethod): number {
  const ranks = five[trump];
  switch (method) {
    case 'sound':
      return pickValue(five, trump);
    case 'length':
      // The top card only settles ties.
      return size(ranks) / 10 + (ranks === 0 ? 0 : highest(ranks) / 1000);
    case 'honours':
      return [[ACE, 0.12], [KING, 0.08], [QUEEN, 0.04]].reduce((sum, [r, v]) => sum + ((ranks >> r) & 1) * v, size(ranks) / 50);
  }
}

/** Spread, in winning chance, assumed when judging why a player picked a suit. */
const PICK_SPREAD = 0.025;

/** How likely a sound picker holding these five cards is to have named `suit`. */
export function pickLikelihood(five: Holding, suit: Suit): number {
  let total = 0;
  let mine = 0;
  for (const s of SUITS) {
    const weight = Math.exp(pickValue(five, s) / PICK_SPREAD);
    total += weight;
    if (s === suit) mine = weight;
  }
  return 0.01 + 0.99 * (mine / total);
}
