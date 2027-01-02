/** How the shared cast of characters plays Trump. */
import { PERSONAS, personaById, type Persona } from '../ai/personas';
import type { Scores } from '../engine/game';
import type { Rng } from '../engine/rng';
import { bestAction } from './analyze';
import type { TrumpAction, TrumpState } from './hand';
import { chooseAction, SOLID, type TrumpStyle } from './policy';

/** A character's side of things when the game is Trump. */
export interface TrumpPersona extends Pick<Persona, 'id' | 'name' | 'level'> {
  /** One line shown when choosing players. */
  tagline: string;
  /** What to watch for, revealed in the player card. */
  habits: string;
  style: TrumpStyle;
  /** If set, the character reasons with the analysis engine at this many layouts. */
  engineLayouts?: number;
}

const PLAY: Record<string, Omit<TrumpPersona, 'id' | 'name' | 'level'>> = {
  riley: {
    tagline: 'Learned the rules last weekend.',
    habits: 'Forgets what has been played, sometimes trumps a partner’s winner, and picks trump by gut.',
    style: { picksBy: 'sound', misjudgement: 0.1, memory: 0.35, drawsTrump: 0.35, trustsPartner: 0.6, carelessness: 0.12 },
  },
  ned: {
    tagline: 'Saves his trump for a rainy day.',
    habits: 'Names his longest suit, then hardly ever leads it. Expect his small trumps to turn up late.',
    style: { picksBy: 'length', misjudgement: 0, memory: 0.65, drawsTrump: 0.1, trustsPartner: 0.95, carelessness: 0.03 },
  },
  lou: {
    tagline: 'Falls in love with an ace.',
    habits: 'Names the suit with the highest cards, even when another is longer. He often runs out of trump.',
    style: { picksBy: 'honours', misjudgement: 0.02, memory: 0.6, drawsTrump: 0.8, trustsPartner: 0.85, carelessness: 0.04 },
  },
  bea: {
    tagline: 'Plays by the sayings she grew up with.',
    habits: 'Longest suit for trump, no exceptions. Tidy card play, but she loses count late in the hand.',
    style: { picksBy: 'length', misjudgement: 0, memory: 0.75, drawsTrump: 0.75, trustsPartner: 1, carelessness: 0.02 },
  },
  dot: {
    tagline: 'Fifty years at this table. Remembers every card.',
    habits: 'Perfect memory, and never trumps your winner. Rarely gives a trick away.',
    style: { picksBy: 'sound', misjudgement: 0.01, memory: 1, drawsTrump: 0.9, trustsPartner: 1, carelessness: 0 },
  },
  mack: {
    tagline: 'League regular who likes to apply pressure.',
    habits: 'Pulls trump whenever he can. Once it is gone, his high cards run.',
    style: { picksBy: 'sound', misjudgement: 0.02, memory: 0.92, drawsTrump: 1, trustsPartner: 0.97, carelessness: 0.01 },
  },
  pat: {
    tagline: 'Plays the textbook, card by card.',
    habits: 'Counts trump and plays low in second seat. Sound, and a little predictable.',
    style: { ...SOLID, misjudgement: 0.01, memory: 0.97 },
  },
  sage: {
    tagline: 'Thinks through the possible hands before every card.',
    habits: 'Uses the same engine as the analysis, with a lighter touch.',
    style: SOLID,
    engineLayouts: 60,
  },
};

/** The whole cast, in the same order as for euchre. */
export const TRUMP_PERSONAS: readonly TrumpPersona[] = PERSONAS.map(({ id, name, level }) => ({ id, name, level, ...PLAY[id] }));

/** Looks up a character; unknown ids give the textbook player. */
export function trumpPersonaById(id: string): TrumpPersona {
  const known = personaById(id).id;
  return TRUMP_PERSONAS.find((p) => p.id === known)!;
}

/** The move a character makes for the seat to act, seeing only that seat's cards. */
export function decide(persona: TrumpPersona, h: TrumpState, scores: Scores, rng: Rng): TrumpAction {
  if (persona.engineLayouts) {
    return bestAction(h, scores, { layouts: persona.engineLayouts, seed: (rng() * 4294967296) >>> 0 });
  }
  return chooseAction(h, persona.style, rng);
}
