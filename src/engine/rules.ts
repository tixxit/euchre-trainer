/** House rules of a game. */
export interface Rules {
  /** Points needed to win. */
  target: number;
  /** The dealer must name trump if everyone passes twice. */
  stickTheDealer: boolean;
  /** Adds the joker (Benny) as the highest trump. */
  joker: boolean;
  /** Ordering up your partner obliges you to play alone. */
  canadianLoner: boolean;
  /** A defender may go alone against a lone caller, for 4 points if it works. */
  defendAlone: boolean;
}

/** A named set of house rules. */
export interface RulesPreset {
  id: string;
  name: string;
  /** One sentence saying how this set plays, for someone who doesn't know its name. */
  summary: string;
  rules: Rules;
}

/** Game lengths offered in the interface. */
export const TARGETS = [5, 7, 10, 11, 15] as const;

/** Ready-made rule sets; the first is the default. */
export const PRESETS: readonly RulesPreset[] = [
  {
    id: 'canadian',
    name: 'Canadian',
    summary: 'Play to 10 with stick the dealer, and you must play alone if you order up your partner.',
    rules: { target: 10, stickTheDealer: true, joker: false, canadianLoner: true, defendAlone: false },
  },
  {
    id: 'stick',
    name: 'Stick the dealer',
    summary: 'Play to 10, and the dealer must name trump if everyone passes twice.',
    rules: { target: 10, stickTheDealer: true, joker: false, canadianLoner: false, defendAlone: false },
  },
  {
    id: 'classic',
    name: 'Classic',
    summary: 'Play to 10, and the hand is thrown in and redealt if everyone passes twice.',
    rules: { target: 10, stickTheDealer: false, joker: false, canadianLoner: false, defendAlone: false },
  },
  {
    id: 'british',
    name: 'British',
    summary: 'Play to 11, with a joker (the Benny) added as the highest trump.',
    rules: { target: 11, stickTheDealer: false, joker: true, canadianLoner: false, defendAlone: false },
  },
];

/** Rules used when the player has not chosen any. */
export const DEFAULT_RULES: Rules = PRESETS[0].rules;

/**
 * Plain stick-the-dealer rules, under which the bidding models are trained and
 * the guide's figures measured. Independent of what players start with.
 */
export const BASELINE_RULES: Rules = PRESETS.find((p) => p.id === 'stick')!.rules;

/** Whether two rule sets are the same in every respect. */
export function sameRules(a: Rules, b: Rules): boolean {
  return (
    a.target === b.target &&
    a.stickTheDealer === b.stickTheDealer &&
    a.joker === b.joker &&
    a.canadianLoner === b.canadianLoner &&
    a.defendAlone === b.defendAlone
  );
}
