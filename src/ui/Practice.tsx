/** Practice drills: one decision at a time, graded at once. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { playable, type Action } from '../engine/hand';
import { randomSeed, seededRng } from '../engine/rng';
import type { Rules } from '../engine/rules';
import { gradeOption, optionFor } from '../ai/grade';
import { findPuzzle, type Puzzle, type Topic } from '../app/practice';
import { YOU } from '../app/game';
import { AdviceView } from './Advice';
import { BidPanel } from './BidPanel';
import { Hand } from './Hand';
import { SeatMarks, Table } from './Table';

const TOPICS: { id: Topic; name: string }[] = [
  { id: 'mixed', name: 'Mixed' },
  { id: 'bidding', name: 'Calling' },
  { id: 'leading', name: 'Leading' },
  { id: 'defending', name: 'Defending' },
];

const NAMES = ['You', 'West', 'Partner', 'East'];
const rng = seededRng(randomSeed());

/** The practice page. */
export function Practice({ rules }: { rules: Rules }) {
  const [topic, setTopic] = useState<Topic>('mixed');
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [answer, setAnswer] = useState<Action | null>(null);
  const [tally, setTally] = useState({ right: 0, total: 0 });
  const [problem, setProblem] = useState<string | null>(null);
  const request = useRef(0);
  const answerRef = useRef<HTMLDivElement>(null);

  const next = useCallback(() => {
    const id = ++request.current;
    setPuzzle(null);
    setAnswer(null);
    setProblem(null);
    findPuzzle(rules, topic, rng).then(
      (p) => { if (id === request.current) setPuzzle(p); },
      (e: Error) => { if (id === request.current) setProblem(e.message); },
    );
  }, [rules, topic]);

  useEffect(next, [next]);
  useEffect(() => {
    if (answer) answerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [answer]);

  const choose = (action: Action): void => {
    if (!puzzle || answer) return;
    const grade = gradeOption(optionFor(puzzle.analysis, action));
    setAnswer(action);
    setTally((t) => ({ right: t.right + (grade === 'best' || grade === 'fine' ? 1 : 0), total: t.total + 1 }));
  };

  const h = puzzle?.state;
  const legal = !h || answer ? 0 : h.phase === 'play' ? playable(h) : h.phase === 'discard' ? h.hands[YOU] : 0;
  return (
    <main className="page practice">
      <h1>What would you do?</h1>
      <div className="chips" role="group" aria-label="Topic">
        {TOPICS.map((t) => (
          <button key={t.id} type="button" className="chip" aria-pressed={topic === t.id} onClick={() => setTopic(t.id)}>{t.name}</button>
        ))}
        {tally.total > 0 && <span className="tally">{tally.right} of {tally.total} right</span>}
      </div>
      {problem && <p role="alert">{problem}. <button type="button" className="link" onClick={next}>Try again</button></p>}
      {!puzzle && !problem && <p className="working">Looking for a hand with a lesson in it…</p>}
      {puzzle && h && (
        <div className="replay-grid">
          <div>
            <p className="lede">
              {puzzle.scores[0] === puzzle.scores[1] ? `Score ${puzzle.scores[0]} all` : `You ${puzzle.scores[0]}, them ${puzzle.scores[1]}`}, playing to {rules.target}.
            </p>
            <div className="replay-table">
              <Table hand={h} names={NAMES}>
                {!answer && h.phase !== 'play' && <BidPanel hand={h} names={NAMES} onAction={choose} />}
              </Table>
              <div className="you-bar">
                <span className="nameplate acting"><span className="name">Your turn</span><SeatMarks hand={h} seat={YOU} /></span>
              </div>
              <Hand
                hand={h}
                legal={legal}
                dimIllegal={!answer && h.phase === 'play'}
                selected={answer && 'card' in answer ? answer.card : null}
                onChoose={(card) => choose({ type: h.phase === 'discard' ? 'discard' : 'play', card })}
              />
            </div>
          </div>
          <div className="replay-advice" ref={answerRef}>
            {answer ? (
              <>
                <button type="button" className="btn primary next" onClick={next}>Next hand</button>
                <AdviceView hand={h} scores={puzzle.scores} analysis={puzzle.analysis} chosen={answer} />
              </>
            ) : (
              <button type="button" className="link" onClick={next}>Skip this one</button>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
