/** House rules of a game of Trump. */
export interface TrumpRules {
  /** Points needed to win the game. */
  target: number;
  /** Taking the first seven tricks without losing one scores 2 instead of 1. */
  sevenStraight: boolean;
  /** A side that takes the first seven plays on, and all thirteen tricks score 3. */
  allThirteen: boolean;
  /** The picker may ask for a new deal if their first five cards are all below a jack. */
  weakRedeal: boolean;
}

/** Game lengths offered in the interface. */
export const TRUMP_TARGETS = [3, 5, 7, 10] as const;

/** Rules used when the player has not chosen any. */
export const DEFAULT_TRUMP_RULES: TrumpRules = {
  target: 7,
  sevenStraight: false,
  allThirteen: false,
  weakRedeal: false,
};
