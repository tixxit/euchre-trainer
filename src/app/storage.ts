/** Everything kept between visits, in the browser's local storage. */
import type { Analysis } from '../ai/analyze';
import type { Grade, Skill } from '../ai/grade';
import type { HandRecord, Scores } from '../engine/game';
import type { Team } from '../engine/hand';
import { DEFAULT_RULES, type Rules } from '../engine/rules';

/** When the trainer speaks up on its own during play. */
export type Coaching = 'ask' | 'warn' | 'grade';

/** Player preferences. */
export interface Settings {
  rules: Rules;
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
  rules: DEFAULT_RULES,
  left: 'lou',
  partner: 'dot',
  right: 'bea',
  coaching: 'ask',
  pace: 750,
};

/** A game in progress or finished. Seat 0 is the person playing. */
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
const KEPT_GAMES = 20;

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
  return { ...DEFAULT_SETTINGS, ...saved, rules: { ...DEFAULT_RULES, ...saved.rules } };
}

/** Saves preferences. */
export function saveSettings(settings: Settings): void {
  write('settings', settings);
}

/** The unfinished game, if there is one. */
export function loadCurrentGame(): GameRecord | null {
  return read<GameRecord | null>('current', null);
}

/** Saves the unfinished game, or clears it with null. */
export function saveCurrentGame(game: GameRecord | null): void {
  if (game === null) localStorage.removeItem(PREFIX + 'current');
  else write('current', game);
}

/** Finished games that can still be reviewed in full, newest first. */
export function loadGames(): GameRecord[] {
  return read<GameRecord[]>('games', []);
}

/** Adds or updates a finished game, dropping the oldest if space runs short. */
export function saveGame(game: GameRecord): void {
  const games = [game, ...loadGames().filter((g) => g.id !== game.id)]
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, KEPT_GAMES);
  while (!write('games', games) && games.length > 1) games.pop();
}

/** Summaries of every finished game, newest first. */
export function loadSummaries(): GameSummary[] {
  return read<GameSummary[]>('summaries', []);
}

/** Adds or replaces the summary of a game. */
export function saveSummary(summary: GameSummary): void {
  write('summaries', [summary, ...loadSummaries().filter((s) => s.id !== summary.id)]);
}

/** Forgets all finished games and statistics. */
export function clearHistory(): void {
  localStorage.removeItem(PREFIX + 'games');
  localStorage.removeItem(PREFIX + 'summaries');
}
