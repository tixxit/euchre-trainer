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
  summary: string;
  rules: Rules;
}

/** Game lengths offered in the interface. */
export const TARGETS = [5, 7, 10, 11, 15] as const;

/** Ready-made rule sets; the first is the default. */
export const PRESETS: readonly RulesPreset[] = [
  {
    id: 'stick',
    name: 'Stick the dealer',
    summary: 'To 10. The dealer has to call if everyone passes twice.',
    rules: { target: 10, stickTheDealer: true, joker: false, canadianLoner: false, defendAlone: false },
  },
  {
    id: 'classic',
    name: 'Classic',
    summary: 'To 10. If everyone passes twice, the hand is thrown in.',
    rules: { target: 10, stickTheDealer: false, joker: false, canadianLoner: false, defendAlone: false },
  },
  {
    id: 'canadian',
    name: 'Canadian',
    summary: 'To 10. Order up your partner and you must play it alone.',
    rules: { target: 10, stickTheDealer: true, joker: false, canadianLoner: true, defendAlone: false },
  },
  {
    id: 'british',
    name: 'British',
    summary: 'To 11, with a joker (the Benny) as the top trump.',
    rules: { target: 11, stickTheDealer: false, joker: true, canadianLoner: false, defendAlone: false },
  },
];

/** Rules used when the player has not chosen any. */
export const DEFAULT_RULES: Rules = PRESETS[0].rules;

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
