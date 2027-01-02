/** The turn-by-turn logic of a game screen, shared by every card game the trainer knows. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Coaching } from '../app/storage';

/** Panels that can slide over the table. */
export type Panel = 'advice' | 'tracker' | 'menu' | 'summary' | null;

/** A costly move held back for confirmation. */
export interface Warning<A, N> {
  /** Decision it belongs to; it lapses once the game moves on. */
  key: string;
  action: A;
  analysis: N;
}

/** What the hook needs to know about a game: hands `H`, actions `A` and analyses `N`. */
export interface PlayTable<H, A, N> {
  hand: H;
  /** Key of the decision the game is waiting for. It changes with every move. */
  decision: string;
  analyses: Record<string, N>;
  yourTurn: boolean;
  /** The player has only one legal move. */
  forced: boolean;
  /** The last card completed a trick. */
  trickDone: boolean;
  /** The hand is over. */
  over: boolean;
  coaching: Coaching;
  /** Pause between moves, in milliseconds. */
  pace: number;
  /** The move that is made without asking the player, or null to wait for them. */
  autoMove: () => A | null;
  request: (state: H) => Promise<N>;
  /** Whether a move should be held back for confirmation when the player asked to be warned. */
  isCostly: (analysis: N, action: A) => boolean;
  onAction: (decision: string, action: A) => void;
  onAnalysis: (decision: string, analysis: N) => void;
}

/** What a game screen needs to draw itself and respond. */
export interface PlayControls<H, A, N> {
  /** A completed trick is still lying on the table. */
  holding: boolean;
  /** Clears the completed trick at once. */
  collect: () => void;
  panel: Panel;
  setPanel: (panel: Panel) => void;
  warning: Warning<A, N> | null;
  dismissWarning: () => void;
  /** Decision whose verdict is on show, when every move is graded. */
  verdictKey: string | null;
  clearVerdict: () => void;
  /** Why the last analysis failed, if it did. */
  problem: string | null;
  /** Analyses a decision once and stores the result with the game. */
  analyse: (decision: string, state: H) => Promise<N>;
  /** Opens the advice for the current decision. */
  ask: () => void;
  /** Makes a move, subject to the player's coaching settings. */
  choose: (action: A) => void;
  /** Makes a move without any check. */
  act: (action: A) => void;
}

/** Runs the computer players, pauses, analyses and coaching of a game screen. */
export function usePlay<H, A, N>(table: PlayTable<H, A, N>): PlayControls<H, A, N> {
  const { hand, decision, analyses, yourTurn, forced, trickDone, over, coaching, pace, request, isCostly, onAction, onAnalysis } = table;
  // After a trick is completed it stays on the table briefly.
  const [collected, setCollected] = useState(trickDone ? decision : '');
  const holding = trickDone && collected !== decision;
  const [panel, setPanel] = useState<Panel>(null);
  const [warning, setWarning] = useState<Warning<A, N> | null>(null);
  const [verdictKey, setVerdictKey] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => setCollected(decision), pace * 1.7);
    return () => clearTimeout(timer);
  }, [holding, decision, pace]);

  // Computer players, and the player's own last card, move by themselves. The
  // newest callbacks are read from a ref so that a redraw doesn't restart the pause.
  const latest = useRef(table);
  useEffect(() => {
    latest.current = table;
  });
  useEffect(() => {
    if (holding || over) return;
    const timer = setTimeout(() => {
      const action = latest.current.autoMove();
      if (action !== null) latest.current.onAction(decision, action);
    }, pace);
    return () => clearTimeout(timer);
  }, [holding, over, decision, pace]);

  const inFlight = useRef(new Map<string, Promise<N>>());
  const analyse = useCallback(
    (at: string, state: H): Promise<N> => {
      const known = analyses[at];
      if (known) return Promise.resolve(known);
      let running = inFlight.current.get(at);
      if (!running) {
        running = request(state).then((result) => {
          onAnalysis(at, result);
          return result;
        });
        inFlight.current.set(at, running);
        running.catch((e: Error) => {
          inFlight.current.delete(at);
          setProblem(e.message);
        });
      }
      return running;
    },
    [analyses, request, onAnalysis],
  );

  const act = useCallback(
    (action: A) => {
      setPanel(null);
      setWarning(null);
      onAction(decision, action);
    },
    [onAction, decision],
  );
  // The decision whose answer is being checked, so that a second tap is ignored.
  const checking = useRef<string | null>(null);

  const choose = (action: A): void => {
    if (!yourTurn || holding || checking.current === decision) return;
    if (forced) return act(action);
    const running = analyse(decision, hand);
    if (coaching === 'warn') {
      checking.current = decision;
      void running.then((result) => {
        if (!isCostly(result, action)) return act(action);
        // Free the player to choose again. After an accepted move it stays
        // blocked, since a tap may still arrive before the table is redrawn.
        checking.current = null;
        setWarning({ key: decision, action, analysis: result });
      }, () => act(action));
      return;
    }
    if (coaching === 'grade') setVerdictKey(decision);
    act(action);
  };

  const done = over && !holding;
  const handKey = decision.split(':')[0];
  useEffect(() => {
    if (done) setPanel('summary');
  }, [done, handKey]);

  return {
    holding,
    collect: () => {
      if (holding) setCollected(decision);
    },
    panel,
    setPanel,
    warning: warning?.key === decision ? warning : null,
    dismissWarning: () => setWarning(null),
    verdictKey,
    clearVerdict: () => setVerdictKey(null),
    problem,
    analyse,
    ask: () => {
      setVerdictKey(null);
      setPanel('advice');
      void analyse(decision, hand).catch(() => undefined);
    },
    choose,
    act,
  };
}
