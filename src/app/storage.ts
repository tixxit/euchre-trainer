/** Everything kept between visits, in the browser's local storage. */
import type { Analysis } from '../ai/analyze';
import type { Grade, Skill } from '../ai/grade';
import type { HandRecord, Scores } from '../engine/game';
import type { Team } from '../engine/hand';
import { DEFAULT_RULES, type Rules } from '../engine/rules';
import { DEFAULT_TRUMP_RULES, type TrumpRules } from '../trump/rules';

/** The games the trainer knows. */
export type GameKind = 'euchre' | 'trump';

/** When the trainer speaks up on its own during play. */
export type Coaching = 'ask' | 'warn' | 'grade';

/** Player preferences. */
export interface Settings {
  /** The game chosen on the start page. */
  game: GameKind;
  /** House rules for euchre. */
  rules: Rules;
  /** House rules for Trump. */
  trumpRules: TrumpRules;
  /** Character ids for the seats to the left, across and right. */
  left: string;
  partner: string;
  right: string;
  coaching: Coaching;
  /** Pause between computer moves, in milliseconds. */
  pace: number;
}

/** Preferences before the player changes anything. */
export const DEFAULT_SETTINGS: Settings = {
  game: 'euchre',
  rules: DEFAULT_RULES,
  trumpRules: DEFAULT_TRUMP_RULES,
  left: 'lou',
  partner: 'dot',
  right: 'bea',
  coaching: 'ask',
  pace: 750,
};

/** A game of euchre in progress or finished. Seat 0 is the person playing. */
export interface GameRecord {
  id: string;
  startedAt: number;
  rules: Rules;
  /** Character ids by seat; seat 0 holds "you". */
  players: string[];
  hands: HandRecord[];
  scores: Scores;
  winner: Team | null;
  /** Analyses of the player's decisions, by {@link decisionKey}. */
  analyses: Record<string, Analysis>;
}

/** Key of a decision: hand number and step within it. */
export function decisionKey(hand: number, step: number): string {
  return `${hand}:${step}`;
}

/** One graded decision, as kept for long-term statistics. */
export interface DecisionLog {
  skill: Skill;
  grade: Grade;
  cost: number;
}

/** Summary of a finished game, kept after the full record is dropped. */
export interface GameSummary {
  id: string;
  finishedAt: number;
  won: boolean;
  scores: Scores;
  players: string[];
  accuracy: number;
  decisions: DecisionLog[];
  /** Hands on which the player named trump, and how those ended. */
  calls: number;
  callsMade: number;
  callsEuchred: number;
  loners: number;
  lonersSwept: number;
  /** Hands dealt in the game. */
  hands: number;
}

const PREFIX = 'euchre-trainer.';

function read<T>(key: string, fallback: T): T {
  try {
    const text = localStorage.getItem(PREFIX + key);
    return text === null ? fallback : (JSON.parse(text) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    // Four decimals are plenty for analyses and keep stored games small.
    const text = JSON.stringify(value, (_, v) =>
      typeof v === 'number' && !Number.isInteger(v) ? Number(v.toFixed(4)) : v,
    );
    localStorage.setItem(PREFIX + key, text);
    return true;
  } catch {
    return false;
  }
}

/** Saved preferences, with defaults for anything missing. */
export function loadSettings(): Settings {
  const saved = read<Partial<Settings>>('settings', {});
  return { ...DEFAULT_SETTINGS, ...saved, rules: { ...DEFAULT_RULES, ...saved.rules }, trumpRules: { ...DEFAULT_TRUMP_RULES, ...saved.trumpRules } };
}

/** Saves preferences. */
export function saveSettings(settings: Settings): void {
  write('settings', settings);
}

/** What the store needs to know about a game. */
interface StoredGame {
  id: string;
  startedAt: number;
}

/** What the store needs to know about a summary. */
interface StoredSummary {
  id: string;
}

/** Saved games and summaries of one kind of game, kept apart from those of the others. */
export class GameStore<G extends StoredGame, S extends StoredSummary> {
  /** `prefix` starts every key; `kept` is how many finished games to hold in full. */
  constructor(
    private readonly prefix: string,
    readonly kept: number,
  ) {}

  /** The unfinished game, if there is one. */
  loadCurrent(): G | null {
    return read<G | null>(`${this.prefix}current`, null);
  }

  /** Saves the unfinished game, or clears it with null. */
  saveCurrent(game: G | null): void {
    if (game === null) localStorage.removeItem(`${PREFIX}${this.prefix}current`);
    else write(`${this.prefix}current`, game);
  }

  /** Finished games that can still be reviewed in full, newest first. */
  loadGames(): G[] {
    return read<G[]>(`${this.prefix}games`, []);
  }

  /** Adds or updates a finished game, dropping the oldest if space runs short. */
  saveGame(game: G): void {
    const games = [game, ...this.loadGames().filter((g) => g.id !== game.id)]
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, this.kept);
    while (!write(`${this.prefix}games`, games) && games.length > 1) games.pop();
  }

  /** Summaries of every finished game, newest first. */
  loadSummaries(): S[] {
    return read<S[]>(`${this.prefix}summaries`, []);
  }

  /** Adds or replaces the summary of a game. */
  saveSummary(summary: S): void {
    write(`${this.prefix}summaries`, [summary, ...this.loadSummaries().filter((s) => s.id !== summary.id)]);
  }

  /** Forgets all finished games and statistics. */
  clear(): void {
    localStorage.removeItem(`${PREFIX}${this.prefix}games`);
    localStorage.removeItem(`${PREFIX}${this.prefix}summaries`);
  }
}

/** Saved games of euchre. */
export const euchreStore = new GameStore<GameRecord, GameSummary>('', 20);
