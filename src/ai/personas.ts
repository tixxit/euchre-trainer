/** The computer players: a cast with different habits, skill and nerve. */
import type { Scores } from '../engine/game';
import type { Action, HandState } from '../engine/hand';
import type { Rng } from '../engine/rng';
import { bestAction } from './analyze';
import { chooseAction, SOLID, type Style } from './policy';

/** How strong a character is overall. */
export type Level = 'Beginner' | 'Casual' | 'Experienced' | 'Sharp';

/** A computer player. */
export interface Persona {
  id: string;
  name: string;
  level: Level;
  /** One line shown when choosing players. */
  tagline: string;
  /** What to watch for, revealed in the player card. */
  habits: string;
  style: Style;
  /** If set, the character reasons with the analysis engine at this many layouts. */
  engineLayouts?: number;
}

/** Every available character, from weakest to strongest within each temperament. */
export const PERSONAS: readonly Persona[] = [
  {
    id: 'riley',
    name: 'Riley',
    level: 'Beginner',
    tagline: 'Learned the rules last weekend.',
    habits: 'Forgets what has been played, sometimes trumps a partner’s winner, and judges hands by gut.',
    style: { boldness: 0, loneFever: 0, misjudgement: 0.5, positional: 0, memory: 0.35, drawsTrump: 0.35, trustsPartner: 0.6, carelessness: 0.12 },
  },
  {
    id: 'ned',
    name: 'Nervous Ned',
    level: 'Casual',
    tagline: 'Won’t call without a fistful of trump.',
    habits: 'Passes good hands. When Ned does call, believe it. Almost never goes alone.',
    style: { boldness: -0.45, loneFever: -0.6, misjudgement: 0.2, positional: 0.3, memory: 0.65, drawsTrump: 0.6, trustsPartner: 0.95, carelessness: 0.03 },
  },
  {
    id: 'lou',
    name: 'Lucky Lou',
    level: 'Casual',
    tagline: 'Never met a hand he didn’t like.',
    habits: 'Calls thin and goes alone on hope. Keep your trump: you will euchre him often.',
    style: { boldness: 0.45, loneFever: 0.7, misjudgement: 0.3, positional: 0.2, memory: 0.6, drawsTrump: 0.8, trustsPartner: 0.85, carelessness: 0.04 },
  },
  {
    id: 'bea',
    name: 'Aunt Bea',
    level: 'Casual',
    tagline: 'Plays by the sayings she grew up with.',
    habits: 'Counts tricks but ignores position and who gets the upcard. Tidy card play.',
    style: { boldness: 0.05, loneFever: 0.1, misjudgement: 0.15, positional: 0.1, memory: 0.8, drawsTrump: 0.75, trustsPartner: 1, carelessness: 0.02 },
  },
  {
    id: 'dot',
    name: 'Grandma Dot',
    level: 'Experienced',
    tagline: 'Fifty years at this table. Remembers every card.',
    habits: 'Cautious bids, close to perfect memory. Rarely gives a trick away.',
    style: { boldness: -0.2, loneFever: -0.25, misjudgement: 0.08, positional: 0.75, memory: 1, drawsTrump: 0.95, trustsPartner: 1, carelessness: 0 },
  },
  {
    id: 'mack',
    name: 'Mack',
    level: 'Experienced',
    tagline: 'League regular who likes to apply pressure.',
    habits: 'Calls aggressively, knows “next”, and goes alone when it is close.',
    style: { boldness: 0.2, loneFever: 0.25, misjudgement: 0.1, positional: 0.95, memory: 0.92, drawsTrump: 1, trustsPartner: 0.97, carelessness: 0.01 },
  },
  {
    id: 'pat',
    name: 'Professor Pat',
    level: 'Experienced',
    tagline: 'Plays the textbook, position and all.',
    habits: 'Counts trump and bids by seat. Sound, and a little predictable.',
    style: { ...SOLID, misjudgement: 0.05, memory: 0.97 },
  },
  {
    id: 'sage',
    name: 'Sage',
    level: 'Sharp',
    tagline: 'Thinks through the possible hands before every card.',
    habits: 'Uses the same engine as the analysis, with a lighter touch. Punishes loose calls.',
    style: SOLID,
    engineLayouts: 80,
  },
];

/** Looks up a character; unknown ids give the textbook player. */
export function personaById(id: string): Persona {
  return PERSONAS.find((p) => p.id === id) ?? PERSONAS.find((p) => p.id === 'pat')!;
}

/** The move a character makes for the seat to act, seeing only that seat's cards. */
export function decide(persona: Persona, h: HandState, scores: Scores, rng: Rng): Action {
  if (persona.engineLayouts) {
    return bestAction(h, scores, { layouts: persona.engineLayouts, seed: (rng() * 4294967296) >>> 0 });
  }
  return chooseAction(h, persona.style, rng);
}
