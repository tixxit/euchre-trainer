/** Creating and advancing games, and reviewing the player's decisions in them. */
import { isForced, type Analysis } from '../ai/analyze';
import { accuracy, gradeOption, optionFor, skillOf, type Grade, type Skill } from '../ai/grade';
import { gameWinner, nextDealer, replayHand, scoresAfter, type Scores } from '../engine/game';
import { applyAction, isLegal, randomDeal, teamOf, type Action, type HandState, type Seat } from '../engine/hand';
import { randomSeed, seededRng } from '../engine/rng';
import { decisionKey, type DecisionLog, type GameRecord, type GameSummary, type Settings } from './storage';

/** The person's seat. */
export const YOU: Seat = 0;

/** Starts a game with the first hand dealt by a random seat. */
export function newGame(settings: Settings): GameRecord {
  const seed = randomSeed();
  const rng = seededRng(seed);
  const dealer = ((rng() * 4) | 0) as Seat;
  return {
    id: `${Date.now().toString(36)}-${seed.toString(36)}`,
    startedAt: Date.now(),
    rules: settings.rules,
    players: ['you', settings.left, settings.partner, settings.right],
    hands: [{ dealer, deal: randomDeal(settings.rules, rng), actions: [], scoresBefore: [0, 0] }],
    scores: [0, 0],
    winner: null,
    analyses: {},
  };
}

/** Replays the hand now being played (or just finished). */
export function currentHand(game: GameRecord): HandState {
  return replayHand(game.rules, game.hands[game.hands.length - 1]);
}

/**
 * A copy of the game after one more action. Finishing a hand updates the
 * scores and the winner, but does not deal the next hand.
 * @throws if the action is illegal.
 */
export function withAction(game: GameRecord, action: Action): GameRecord {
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
export function currentKey(game: GameRecord): string {
  const hand = game.hands.length - 1;
  return decisionKey(hand, game.hands[hand].actions.length);
}

/**
 * Like {@link withAction}, but only if the game is still waiting for the
 * decision `key`. A second tap or a late timer then leaves the game unchanged.
 */
export function withActionAt(game: GameRecord, key: string, action: Action): GameRecord {
  return currentKey(game) === key ? withAction(game, action) : game;
}

/** A copy of the game with the next hand dealt; unchanged if this one is not over or the game is won. */
export function withNextHand(game: GameRecord): GameRecord {
  if (game.winner !== null || currentHand(game).phase !== 'done') return game;
  const last = game.hands[game.hands.length - 1];
  const deal = randomDeal(game.rules, seededRng(randomSeed()));
  const next = { dealer: nextDealer(last.dealer), deal, actions: [], scoresBefore: game.scores };
  return { ...game, hands: [...game.hands, next] };
}

/** A copy of the game with an analysis attached to one decision. */
export function withAnalysis(game: GameRecord, key: string, analysis: Analysis): GameRecord {
  return { ...game, analyses: { ...game.analyses, [key]: analysis } };
}

/** A moment where the player had a real choice. */
export interface Decision {
  key: string;
  hand: number;
  step: number;
  /** State just before the choice. */
  state: HandState;
  scores: Scores;
  chosen: Action;
}

/** Every real choice the player made in one hand of a game. */
export function decisionsInHand(game: GameRecord, hand: number): Decision[] {
  const record = game.hands[hand];
  const out: Decision[] = [];
  for (let step = 0; step < record.actions.length; step++) {
    const state = replayHand(game.rules, record, step);
    if (state.turn !== YOU || isForced(state)) continue;
    out.push({ key: decisionKey(hand, step), hand, step, state, scores: record.scoresBefore, chosen: record.actions[step] });
  }
  return out;
}

/** Every real choice the player made in a game. */
export function decisionsIn(game: GameRecord): Decision[] {
  return game.hands.flatMap((_, i) => decisionsInHand(game, i));
}

/** A decision together with its verdict. */
export interface Judged extends Decision {
  analysis: Analysis;
  grade: Grade;
  cost: number;
  skill: Skill;
}

/** Pairs decisions with their analyses, leaving out any not analysed yet. */
export function judge(game: GameRecord, decisions: Decision[]): Judged[] {
  return decisions.flatMap((d) => {
    const analysis = game.analyses[d.key];
    if (!analysis) return [];
    const option = optionFor(analysis, d.chosen);
    const grade = gradeOption(option);
    // Differences within the noise are not held against the player.
    const cost = grade === 'best' ? 0 : option.cost;
    return [{ ...d, analysis, grade, cost, skill: skillOf(d.state, d.chosen, analysis.options[0].action) }];
  });
}

/** Condenses a finished, analysed game for the long-term record. */
export function summarize(game: GameRecord): GameSummary {
  const judged = judge(game, decisionsIn(game));
  const decisions: DecisionLog[] = judged.map((j) => ({ skill: j.skill, grade: j.grade, cost: j.cost }));
  const summary: GameSummary = {
    id: game.id,
    finishedAt: Date.now(),
    won: game.winner === teamOf(YOU),
    scores: game.scores,
    players: game.players,
    accuracy: accuracy(decisions.map((d) => d.cost)),
    decisions,
    calls: 0,
    callsMade: 0,
    callsEuchred: 0,
    loners: 0,
    lonersSwept: 0,
    hands: game.hands.length,
  };
  for (const record of game.hands) {
    const h = replayHand(game.rules, record);
    if (h.maker !== YOU || !h.result) continue;
    summary.calls++;
    if (h.result.euchred) summary.callsEuchred++;
    else summary.callsMade++;
    if (h.alone) {
      summary.loners++;
      if (h.result.makerTricks === 5) summary.lonersSwept++;
    }
  }
  return summary;
}
