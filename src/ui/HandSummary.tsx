/** The panel shown when a hand ends: the result, and how the player's decisions held up. */
import type { Grade } from '../ai/grade';
import { GradeBadge } from './Advice';
import { SuitText } from './Cards';
import { Sheet } from './Sheet';

/** A decision that cost something. */
export interface Slip {
  key: string;
  grade: Grade;
  cost: number;
  /** What the player did, and what was better. */
  text: string;
}

/** Props of {@link HandSummary}. */
interface HandSummaryProps {
  title: string;
  /** Sentences describing the result. */
  lines: string[];
  /** The game is over, not just the hand. */
  finished: boolean;
  /** Real choices the player had, and how many are still being analysed. */
  decisions: number;
  waiting: number;
  slips: Slip[];
  onNext: () => void;
  onReview: () => void;
  onNewGame: () => void;
}

/** Result of a hand with the player's slips, costliest first. */
export function HandSummary({ title, lines, finished, decisions, waiting, slips, onNext, onReview, onNewGame }: HandSummaryProps) {
  return (
    <Sheet title={title} onClose={finished ? onReview : onNext}>
      {lines.map((line) => <p key={line}>{line}</p>)}
      <h3>Your decisions</h3>
      {decisions === 0 ? (
        <p>You had no real choices this hand.</p>
      ) : waiting > 0 ? (
        <p className="working">Checking {waiting} decision{waiting === 1 ? '' : 's'}…</p>
      ) : slips.length === 0 ? (
        <p>All {decisions} were sound.</p>
      ) : (
        <ul className="slips">
          {[...slips].sort((a, b) => b.cost - a.cost).map((s) => (
            <li key={s.key}>
              <GradeBadge grade={s.grade} />
              <span><SuitText>{s.text}</SuitText></span>
            </li>
          ))}
        </ul>
      )}
      <div className="stack">
        {finished ? (
          <>
            <button type="button" className="btn primary" onClick={onReview}>Review the game</button>
            <button type="button" className="btn" onClick={onNewGame}>New game</button>
          </>
        ) : (
          <>
            <button type="button" className="btn primary" onClick={onNext}>Next hand</button>
            {decisions > 0 && <button type="button" className="btn" onClick={onReview}>Review so far</button>}
          </>
        )}
      </div>
    </Sheet>
  );
}
