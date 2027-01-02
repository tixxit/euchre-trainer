/** Page-side access to the analysis workers. */
import type { Analysis } from '../ai/analyze';
import { redact } from '../ai/sampler';
import type { Scores } from '../engine/game';
import type { HandState } from '../engine/hand';
import type { TrumpAnalysis } from '../trump/analyze';
import type { TrumpState } from '../trump/hand';
import { redact as redactTrump } from '../trump/sampler';
import type { Job, MatchRequest, MatchResult, Reply } from './protocol';

/** Layouts sampled for every hint and review: enough to put the error near 0.02 points. */
export const LAYOUTS = 3000;

interface Pending {
  resolve: (value: never) => void;
  reject: (reason: Error) => void;
}

/** One worker thread that answers requests in order. Started on first use. */
class WorkerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();

  request<T>(message: Job): Promise<T> {
    const worker = (this.worker ??= this.start());
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as Pending['resolve'], reject });
      worker.postMessage({ ...message, id });
    });
  }

  private start(): Worker {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<Reply>) => {
      const { id, result, error } = event.data;
      const p = this.pending.get(id);
      this.pending.delete(id);
      if (error !== undefined) p?.reject(new Error(error));
      else p?.resolve(result as never);
    };
    worker.onerror = (event) => {
      for (const p of this.pending.values()) p.reject(new Error(event.message || 'The analysis worker failed'));
      this.pending.clear();
    };
    return worker;
  }
}

const analysis = new WorkerClient();
const lab = new WorkerClient();

/** Analyses the decision facing the seat to act, from that seat's own view. */
export function requestAnalysis(state: HandState, scores: Scores, layouts = LAYOUTS): Promise<Analysis> {
  return analysis.request<Analysis>({ kind: 'analyze', state: redact(state, state.turn), scores, layouts });
}

/** Layouts for every hint and review in Trump: the error in a cost is then about a quarter of a percent of a hand. */
export const TRUMP_LAYOUTS = 3000;

/** Analyses the decision in Trump facing the seat to act, from that seat's own view. */
export function requestTrumpAnalysis(state: TrumpState, scores: Scores, layouts = TRUMP_LAYOUTS): Promise<TrumpAnalysis> {
  return analysis.request<TrumpAnalysis>({ kind: 'analyze-trump', state: redactTrump(state, state.turn), scores, layouts });
}

/** Runs a style match-up without holding up hints. */
export function requestMatch(request: Omit<MatchRequest, 'kind'>): Promise<MatchResult> {
  return lab.request<MatchResult>({ kind: 'match', ...request });
}
