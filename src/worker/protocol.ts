/** Messages between the page and its analysis workers. */
import type { Analysis } from '../ai/analyze';
import type { Style } from '../ai/policy';
import type { Scores } from '../engine/game';
import type { HandState } from '../engine/hand';
import type { Rules } from '../engine/rules';
import type { TrumpAnalysis } from '../trump/analyze';
import type { TrumpState } from '../trump/hand';

/** Request to analyse the decision facing the seat to act. */
export interface AnalyzeRequest {
  kind: 'analyze';
  /** State as that seat sees it; hidden cards should already be blanked. */
  state: HandState;
  scores: Scores;
  layouts: number;
}

/** Request to analyse a decision in Trump facing the seat to act. */
export interface AnalyzeTrumpRequest {
  kind: 'analyze-trump';
  /** State as that seat sees it; hidden cards should already be blanked. */
  state: TrumpState;
  scores: Scores;
  layouts: number;
}

/** Request to play two styles against each other over duplicate deals. */
export interface MatchRequest {
  kind: 'match';
  rules: Rules;
  a: Style;
  b: Style;
  deals: number;
  seed: number;
}

/** How one side fared in a match. */
export interface SideStats {
  /** Share of hands on which this side named trump. */
  called: number;
  /** Share of its calls that were euchred. */
  euchred: number;
  /** Share of its calls that took all five tricks. */
  marched: number;
  /** Share of its calls that were played alone. */
  alone: number;
}

/** Result of a match between two styles. */
export interface MatchResult {
  /** Average points per hand by which A beats B. */
  edge: number;
  /** Standard error of `edge`. */
  error: number;
  /** Estimated chance that A wins a full game. */
  gameChance: number;
  hands: number;
  a: SideStats;
  b: SideStats;
}

/** What a worker can be asked to do. */
export type Job = AnalyzeRequest | AnalyzeTrumpRequest | MatchRequest;

/** Any request, with an id that the reply repeats. */
export type Request = { id: number } & Job;

/** Reply to a request, carrying either its result or an error message. */
export interface Reply {
  id: number;
  result?: Analysis | TrumpAnalysis | MatchResult;
  error?: string;
}
