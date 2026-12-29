/// <reference lib="webworker" />
/** Runs analyses and match-ups off the page's main thread. */
import { analyze } from '../ai/analyze';
import { playMatch } from '../ai/match';
import type { Reply, Request } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = (event: MessageEvent<Request>) => {
  const request = event.data;
  const reply: Reply = { id: request.id };
  try {
    reply.result =
      request.kind === 'analyze'
        ? analyze(request.state, request.scores, { layouts: request.layouts, seed: 1 })
        : playMatch(request);
  } catch (e) {
    reply.error = e instanceof Error ? e.message : String(e);
  }
  self.postMessage(reply);
};
