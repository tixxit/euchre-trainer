/** The pages of a game review, shared by every card game the trainer knows. */
import { useState, type ReactNode } from 'react';
import { GRADES, type Grade } from '../ai/grade';
import { GradeBadge } from './Advice';
import { SuitText } from './Cards';

/** A point in the game: a hand and the number of actions already taken in it. */
export interface Moment {
  hand: number;
  step: number;
}

/** A judged decision, in words. */
export interface Verdict extends Moment {
  key: string;
  grade: Grade;
  cost: number;
  /** What the player did, and the best option. */
  chosen: string;
  better: string;
  /** Name of the skill it tested. */
  skill: string;
}

/** A played hand, in words. */
export interface HandLine {
  text: string;
  /** Score before it, such as "3–2". */
  before: string;
}

/** Props of {@link GameReport}. */
interface GameReportProps {
  title: string;
  lede: string;
  verdicts: Verdict[];
  /** Decisions to judge in all; fewer verdicts than this means some are still being checked. */
  decisions: number;
  hands: HandLine[];
  accuracy: number;
  /** A cost with its sign but no unit, as used in lists. */
  formatCost: (cost: number) => string;
  /** Total cost, for the tile and the sentence about the weakest skill. */
  formatTotal: (cost: number) => string;
  /** What the total counts, such as "points given up". */
  unit: string;
  /** Total cost from which the weakest skill is worth a mention. */
  worthMention: number;
  finePrint: string;
  /** The chart of winning chances. */
  children?: ReactNode;
  onOpen: (moment: Moment) => void;
  onBack: () => void;
}

/** Overview of a game: accuracy, the costly moments, and every hand. */
export function GameReport(props: GameReportProps) {
  const { title, lede, verdicts, decisions, hands, formatCost, finePrint, children, onOpen, onBack } = props;
  const waiting = verdicts.length < decisions;
  const costly = verdicts.filter((v) => v.grade !== 'best' && v.grade !== 'fine').sort((a, b) => b.cost - a.cost);
  return (
    <main className="page review">
      <button type="button" className="link back" onClick={onBack}>‹ Back</button>
      <h1>{title}</h1>
      <p className="lede">{lede}</p>
      {waiting && <p className="working">Checking your decisions: {verdicts.length} of {decisions} done…</p>}
      {verdicts.length > 0 && <Report {...props} />}
      {children}

      <h2>Where it cost you</h2>
      {costly.length === 0 ? (
        <p>{waiting ? 'Nothing yet.' : 'Nothing worth mentioning. Well played.'}</p>
      ) : (
        <ol className="moments">
          {costly.slice(0, 6).map((v) => (
            <li key={v.key}>
              <button type="button" onClick={() => onOpen({ hand: v.hand, step: v.step })}>
                <GradeBadge grade={v.grade} />
                <span className="moment-text">
                  Hand {v.hand + 1}: <SuitText>{v.chosen}</SuitText>
                  <small>Better: <SuitText>{v.better}</SuitText></small>
                </span>
                <span className="num">{formatCost(v.cost)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      <h2>Hand by hand</h2>
      <ol className="hand-list">
        {hands.map((hand, i) => {
          const mine = verdicts.filter((v) => v.hand === i);
          return (
            <li key={i}>
              <button type="button" onClick={() => onOpen({ hand: i, step: mine[0]?.step ?? 0 })}>
                <span className="hand-no">{i + 1}</span>
                <span className="moment-text">
                  {hand.text}
                  <small>{hand.before} before</small>
                </span>
                <span className="grade-dots">
                  {mine.map((v) => <GradeBadge key={v.key} grade={v.grade} named={false} />)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="fine-print">{finePrint}</p>
    </main>
  );
}

function Report({ verdicts, accuracy, formatTotal, unit, worthMention }: GameReportProps) {
  const total = verdicts.reduce((sum, v) => sum + v.cost, 0);
  const bySkill = new Map<string, number>();
  for (const v of verdicts) bySkill.set(v.skill, (bySkill.get(v.skill) ?? 0) + v.cost);
  const worst = [...bySkill].sort((a, b) => b[1] - a[1])[0];
  return (
    <section className="report">
      <div className="tiles">
        <div className="tile"><b>{Math.round(accuracy)}%</b><span>accuracy</span></div>
        <div className="tile"><b>{formatTotal(total)}</b><span>{unit}</span></div>
        <div className="tile"><b>{verdicts.length}</b><span>decisions</span></div>
      </div>
      <ul className="grade-counts">
        {GRADES.map((g) => (
          <li key={g}><GradeBadge grade={g} /> <b>{verdicts.filter((v) => v.grade === g).length}</b></li>
        ))}
      </ul>
      {worst && worst[1] >= worthMention && (
        <p>Most of the cost came from <b>{worst[0].toLowerCase()}</b>: {formatTotal(worst[1])} of {formatTotal(total)}.</p>
      )}
    </section>
  );
}

/** Props of {@link ReplayLayout}. */
interface ReplayLayoutProps {
  moment: Moment;
  /** Actions in this hand, and hands in the game. */
  steps: number;
  hands: number;
  verdicts: Verdict[];
  result: string;
  /** The move about to be made, such as "Dot: Lead 4♣", or null at the end of the hand. */
  upcoming: string | null;
  /** Draws the table and the player's cards. */
  table: (reveal: boolean) => ReactNode;
  /** What the analysis thought of the move about to be made, if it was the player's. */
  advice: ReactNode | null;
  /** Shown under the advice. */
  footer?: ReactNode;
  onMove: (moment: Moment) => void;
  onBack: () => void;
}

/** Steps through one hand, move by move. */
export function ReplayLayout({ moment, steps, hands, verdicts, result, upcoming, table, advice, footer, onMove, onBack }: ReplayLayoutProps) {
  const [reveal, setReveal] = useState(false);
  const next = verdicts.find((v) => v.hand === moment.hand && v.step > moment.step);
  const go = (step: number): void => onMove({ hand: moment.hand, step: Math.min(Math.max(step, 0), steps) });
  return (
    <main className="page replay">
      <button type="button" className="link back" onClick={onBack}>‹ Whole game</button>
      <h1>Hand {moment.hand + 1}</h1>
      <p className="lede">{result}</p>
      <div className="replay-grid">
        <div>
          <div className="replay-table">{table(reveal)}</div>
          <div className="stepper">
            <button type="button" className="btn" onClick={() => go(moment.step - 1)} disabled={moment.step === 0} aria-label="Step back">‹</button>
            <span>{upcoming === null ? 'End of hand' : <SuitText>{upcoming}</SuitText>}</span>
            <button type="button" className="btn" onClick={() => go(moment.step + 1)} disabled={moment.step === steps} aria-label="Step forward">›</button>
          </div>
          <div className="replay-tools">
            <label className="switch">
              <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />
              <span>Show everyone’s cards</span>
            </label>
            {next ? (
              <button type="button" className="btn" onClick={() => go(next.step)}>Your next decision</button>
            ) : moment.hand < hands - 1 ? (
              <button type="button" className="btn" onClick={() => onMove({ hand: moment.hand + 1, step: verdicts.find((v) => v.hand === moment.hand + 1)?.step ?? 0 })}>Next hand</button>
            ) : null}
          </div>
        </div>
        <div className="replay-advice">
          {advice ?? <p>Step to one of your own decisions to see what the analysis thought of it.</p>}
          {footer}
        </div>
      </div>
    </main>
  );
}

/** Page shown for a game that is no longer stored in full. */
export function GameNotFound({ kept }: { kept: number }) {
  return (
    <main className="page">
      <h1>Game not found</h1>
      <p>Only the {kept} most recent games are kept in full. <a href="#/stats">See your record</a>.</p>
    </main>
  );
}
