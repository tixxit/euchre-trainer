/** Creating and advancing games of Trump, reviewing the player's decisions in them, and saving them. */
import type { Grade } from '../ai/grade';
import type { Scores } from '../engine/game';
import { randomSeed, seededRng } from '../engine/rng';
import { isForced, type TrumpAnalysis } from '../trump/analyze';
import { gameWinner, nextDealer, replayHand, scoresAfter, type TrumpHandRecord } from '../trump/game';
import { accuracy, gradeOption, optionFor, skillOf, type TrumpSkill } from '../trump/grade';
import { applyAction, isLegal, partnerOf, randomDeal, teamOf, type Seat, type Team, type TrumpAction, type TrumpState } from '../trump/hand';
import type { TrumpRules } from '../trump/rules';
import { YOU } from './game';
import { decisionKey, GameStore, type Settings } from './storage';

/** A game of Trump in progress or finished. Seat 0 is the person playing. */
export interface TrumpGame {
  id: string;
  startedAt: number;
  rules: TrumpRules;
  /** Character ids by seat; seat 0 holds "you". */
  players: string[];
  hands: TrumpHandRecord[];
  scores: Scores;
  winner: Team | null;
  /** Analyses of the player's decisions, by {@link decisionKey}. */
  analyses: Record<string, TrumpAnalysis>;
}

/** One graded decision, as kept for long-term statistics. */
export interface TrumpDecisionLog {
  skill: TrumpSkill;
  grade: Grade;
  /** Share of a hand given up. */
  cost: number;
}

/** Hands of one kind, and how many of them the player's side won. */
export interface HandCount {
  played: number;
  won: number;
}

/** Summary of a finished game, kept after the full record is dropped. */
export interface TrumpSummary {
  id: string;
  finishedAt: number;
  won: boolean;
  scores: Scores;
  players: string[];
  accuracy: number;
  decisions: TrumpDecisionLog[];
  /** Hands on which the player, their partner or an opponent picked trump. Redeals do not count. */
  youPicked: HandCount;
  partnerPicked: HandCount;
  theyPicked: HandCount;
}

/** Saved games of Trump. They are larger than games of euchre, so fewer are kept in full. */
export const trumpStore = new GameStore<TrumpGame, TrumpSummary>('trump.', 10);

/** Starts a game with the first hand dealt by a random seat. */
export function newGame(settings: Settings): TrumpGame {
  const seed = randomSeed();
  const rng = seededRng(seed);
  const dealer = ((rng() * 4) | 0) as Seat;
  return {
    id: `t${Date.now().toString(36)}-${seed.toString(36)}`,
    startedAt: Date.now(),
    rules: settings.trumpRules,
    players: ['you', settings.left, settings.partner, settings.right],
    hands: [{ dealer, deal: randomDeal(rng), actions: [], scoresBefore: [0, 0] }],
    scores: [0, 0],
    winner: null,
    analyses: {},
  };
}

/** Replays the hand now being played (or just finished). */
export function currentHand(game: TrumpGame): TrumpState {
  return replayHand(game.rules, game.hands[game.hands.length - 1]);
}

/**
 * A copy of the game after one more action. Finishing a hand updates the
 * scores and the winner, but does not deal the next hand.
 * @throws if the action is illegal.
 */
export function withAction(game: TrumpGame, action: TrumpAction): TrumpGame {
  const h = currentHand(game);
  if (!isLegal(h, action)) throw new Error(`Illegal action: ${JSON.stringify(action)}`);
  applyAction(h, action);
  const last = game.hands[game.hands.length - 1];
  const hands = [...game.hands.slice(0, -1), { ...last, actions: [...last.actions, action] }];
  if (h.phase !== 'done') return { ...game, hands };
  const scores = scoresAfter(last.scoresBefore, h);
  return { ...game, hands, scores, winner: gameWinner(game.rules, scores) };
}

/** Key of the decision the game is now waiting for. */
export function currentKey(game: TrumpGame): string {
  const hand = game.hands.length - 1;
  return decisionKey(hand, game.hands[hand].actions.length);
}

/**
 * Like {@link withAction}, but only if the game is still waiting for the
 * decision `key`. A second tap or a late timer then leaves the game unchanged.
 */
export function withActionAt(game: TrumpGame, key: string, action: TrumpAction): TrumpGame {
  return currentKey(game) === key ? withAction(game, action) : game;
}

/** A copy of the game with the next hand dealt; unchanged if this one is not over or the game is won. */
export function withNextHand(game: TrumpGame): TrumpGame {
  const h = currentHand(game);
  if (game.winner !== null || h.phase !== 'done') return game;
  const deal = randomDeal(seededRng(randomSeed()));
  return { ...game, hands: [...game.hands, { dealer: nextDealer(h), deal, actions: [], scoresBefore: game.scores }] };
}

/** A copy of the game with an analysis attached to one decision. */
export function withAnalysis(game: TrumpGame, key: string, analysis: TrumpAnalysis): TrumpGame {
  return { ...game, analyses: { ...game.analyses, [key]: analysis } };
}

/** A moment where the player had a real choice. */
export interface TrumpDecision {
  key: string;
  hand: number;
  step: number;
  /** State just before the choice. */
  state: TrumpState;
  scores: Scores;
  chosen: TrumpAction;
}

/** Every real choice the player made in one hand of a game. */
export function decisionsInHand(game: TrumpGame, hand: number): TrumpDecision[] {
  const record = game.hands[hand];
  const out: TrumpDecision[] = [];
  for (let step = 0; step < record.actions.length; step++) {
    const state = replayHand(game.rules, record, step);
    if (state.turn !== YOU || isForced(state)) continue;
    out.push({ key: decisionKey(hand, step), hand, step, state, scores: record.scoresBefore, chosen: record.actions[step] });
  }
  return out;
}

/** Every real choice the player made in a game. */
export function decisionsIn(game: TrumpGame): TrumpDecision[] {
  return game.hands.flatMap((_, i) => decisionsInHand(game, i));
}

/** A decision together with its verdict. */
export interface TrumpJudged extends TrumpDecision {
  analysis: TrumpAnalysis;
  grade: Grade;
  cost: number;
  skill: TrumpSkill;
}

/** Pairs decisions with their analyses, leaving out any not analysed yet. */
export function judge(game: TrumpGame, decisions: TrumpDecision[]): TrumpJudged[] {
  return decisions.flatMap((d) => {
    const analysis = game.analyses[d.key];
    if (!analysis) return [];
    const option = optionFor(analysis, d.chosen);
    const grade = gradeOption(option);
    // Differences within the noise are not held against the player.
    return [{ ...d, analysis, grade, cost: grade === 'best' ? 0 : option.cost, skill: skillOf(d.state) }];
  });
}

/** Condenses a finished, analysed game for the long-term record. */
export function summarize(game: TrumpGame): TrumpSummary {
  const decisions = judge(game, decisionsIn(game)).map((j): TrumpDecisionLog => ({ skill: j.skill, grade: j.grade, cost: j.cost }));
  const summary: TrumpSummary = {
    id: game.id,
    finishedAt: Date.now(),
    won: game.winner === teamOf(YOU),
    scores: game.scores,
    players: game.players,
    accuracy: accuracy(decisions.map((d) => d.cost)),
    decisions,
    youPicked: { played: 0, won: 0 },
    partnerPicked: { played: 0, won: 0 },
    theyPicked: { played: 0, won: 0 },
  };
  for (const record of game.hands) {
    const h = replayHand(game.rules, record);
    if (!h.result || h.result.winner === null) continue;
    const count = h.picker === YOU ? summary.youPicked : h.picker === partnerOf(YOU) ? summary.partnerPicked : summary.theyPicked;
    count.played++;
    if (h.result.winner === teamOf(YOU)) count.won++;
  }
  return summary;
}
