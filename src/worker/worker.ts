/// <reference lib="webworker" />
/** Runs analyses and match-ups off the page's main thread. */
import { analyze } from '../ai/analyze';
import { playMatch } from '../ai/match';
import { analyze as analyzeTrump } from '../trump/analyze';
import type { Job, Reply, Request } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

/** Does one job and returns its result. */
function run(job: Job): Reply['result'] {
  switch (job.kind) {
    case 'analyze':
      return analyze(job.state, job.scores, { layouts: job.layouts, seed: 1 });
    case 'analyze-trump':
      return analyzeTrump(job.state, job.scores, { layouts: job.layouts, seed: 1 });
    case 'match':
      return playMatch(job);
  }
}

self.onmessage = (event: MessageEvent<Request>) => {
  const request = event.data;
  const reply: Reply = { id: request.id };
  try {
    reply.result = run(request);
  } catch (e) {
    reply.error = e instanceof Error ? e.message : String(e);
  }
  self.postMessage(reply);
};
