/** Post-game analysis: how the game swung, the costly moments, and a replay of every hand. */
import { useEffect, useMemo, useState } from 'react';
import { replayHand } from '../engine/game';
import { applyAction, cloneHand, partnerOf, teamOf, type HandState } from '../engine/hand';
import { actionLabel, percent } from '../ai/explain';
import { accuracy, GRADES, SKILL_NAMES } from '../ai/grade';
import { solveTricks } from '../ai/solver';
import { winTable } from '../ai/winprob';
import { decisionsIn, judge, withAnalysis, YOU, type Judged } from '../app/game';
import type { GameRecord } from '../app/storage';
import { requestAnalysis } from '../worker/client';
import { AdviceView, GradeBadge } from './Advice';
import { SuitText } from './Cards';
import { Hand } from './Hand';
import { LineChart, type ChartPoint } from './LineChart';
import { resultText, seatNames } from './Play';
import { SeatMarks, Table, Tricks } from './Table';

/** Props of {@link Review}. */
interface ReviewProps {
  game: GameRecord;
  onChange: (update: (game: GameRecord) => GameRecord) => void;
  onBack: () => void;
}

/** A point in the game: a hand and the number of actions already taken in it. */
interface Moment {
  hand: number;
  step: number;
}

/** The review page for a finished or running game. */
export function Review({ game, onChange, onBack }: ReviewProps) {
  const names = useMemo(() => seatNames(game), [game]);
  // Leave out a hand that is still being played, so the review gives nothing away.
  const played = useMemo(() => game.hands.filter((r) => replayHand(game.rules, r).phase === 'done').length, [game]);
  const view = useMemo(() => ({ ...game, hands: game.hands.slice(0, played) }), [game, played]);
  const decisions = useMemo(() => decisionsIn(view), [view]);
  const judged = useMemo(() => judge(view, decisions), [view, decisions]);
  const [moment, setMoment] = useState<Moment | null>(null);
  const missing = decisions.find((d) => !game.analyses[d.key]);
  const missingKey = missing?.key;

  // Fill in anything not analysed during play, one decision at a time.
  useEffect(() => {
    if (!missing) return;
    let live = true;
    void requestAnalysis(missing.state, missing.scores).then((a) => {
      if (live) onChange((g) => withAnalysis(g, missing.key, a));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key identifies the decision
  }, [missingKey]);

  if (moment) {
    return <HandReplay game={view} names={names} judged={judged} moment={moment} onMove={setMoment} onBack={() => setMoment(null)} />;
  }

  const costly = judged.filter((j) => j.grade !== 'best' && j.grade !== 'fine').sort((a, b) => b.cost - a.cost);
  return (
    <main className="page review">
      <button type="button" className="link back" onClick={onBack}>‹ Back</button>
      <h1>{game.winner === null ? 'Game so far' : game.winner === teamOf(YOU) ? 'You won' : 'You lost'}, {game.scores[0]}–{game.scores[1]}</h1>
      <p className="lede">With {names[2]}, against {names[1]} and {names[3]}.</p>
      {missing && <p className="working">Checking your decisions: {judged.length} of {decisions.length} done…</p>}
      {judged.length > 0 && <Report judged={judged} />}
      {played > 0 && <WinChart game={view} />}

      <h2>Where it cost you</h2>
      {costly.length === 0 ? (
        <p>{missing ? 'Nothing yet.' : 'Nothing worth mentioning. Well played.'}</p>
      ) : (
        <ol className="moments">
          {costly.slice(0, 6).map((j) => (
            <li key={j.key}>
              <button type="button" onClick={() => setMoment({ hand: j.hand, step: j.step })}>
                <GradeBadge grade={j.grade} />
                <span className="moment-text">
                  Hand {j.hand + 1}: <SuitText>{actionLabel(j.state, j.chosen)}</SuitText>
                  <small>Better: <SuitText>{actionLabel(j.state, j.analysis.options[0].action)}</SuitText></small>
                </span>
                <span className="num">−{j.cost.toFixed(2)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      <h2>Hand by hand</h2>
      <ol className="hand-list">
        {view.hands.map((record, i) => {
          const h = replayHand(game.rules, record);
          const mine = judged.filter((j) => j.hand === i);
          return (
            <li key={i}>
              <button type="button" onClick={() => setMoment({ hand: i, step: mine[0]?.step ?? 0 })}>
                <span className="hand-no">{i + 1}</span>
                <span className="moment-text">
                  {resultText(h, names)}
                  <small>{record.scoresBefore[0]}–{record.scoresBefore[1]} before</small>
                </span>
                <span className="grade-dots">
                  {mine.map((j) => <GradeBadge key={j.key} grade={j.grade} named={false} />)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="fine-print">
        Moves are judged only on what you could know at the time, never on how the cards turned out. A sound call can still be euchred.
      </p>
    </main>
  );
}

function Report({ judged }: { judged: Judged[] }) {
  const total = judged.reduce((sum, j) => sum + j.cost, 0);
  const bySkill = new Map<Judged['skill'], number>();
  for (const j of judged) bySkill.set(j.skill, (bySkill.get(j.skill) ?? 0) + j.cost);
  const worst = [...bySkill].sort((a, b) => b[1] - a[1])[0];
  return (
    <section className="report">
      <div className="tiles">
        <div className="tile"><b>{Math.round(accuracy(judged.map((j) => j.cost)))}%</b><span>accuracy</span></div>
        <div className="tile"><b>{total.toFixed(1)}</b><span>points given up</span></div>
        <div className="tile"><b>{judged.length}</b><span>decisions</span></div>
      </div>
      <ul className="grade-counts">
        {GRADES.map((g) => (
          <li key={g}><GradeBadge grade={g} /> <b>{judged.filter((j) => j.grade === g).length}</b></li>
        ))}
      </ul>
      {worst && worst[1] >= 0.2 && (
        <p>Most of the cost came from <b>{SKILL_NAMES[worst[0]].toLowerCase()}</b>: {worst[1].toFixed(1)} of {total.toFixed(1)} points.</p>
      )}
    </section>
  );
}

function WinChart({ game }: { game: GameRecord }) {
  const table = winTable(game.rules);
  const points: ChartPoint[] = game.hands.map((r, i) => {
    const y = table.chance(0, r.scoresBefore, r.dealer);
    return { x: i, y, label: `Before hand ${i + 1}, at ${r.scoresBefore[0]}–${r.scoresBefore[1]}: ${percent(y)} to win` };
  });
  const last = game.hands[game.hands.length - 1];
  const h = replayHand(game.rules, last);
  const after: [number, number] = [last.scoresBefore[0], last.scoresBefore[1]];
  if (h.result?.winner != null) after[h.result.winner] += h.result.points;
  const end = table.chance(0, after, ((last.dealer + 1) & 3) as 0);
  points.push({ x: game.hands.length, y: end, label: `After hand ${game.hands.length}, at ${after[0]}–${after[1]}: ${percent(end)} to win` });
  return (
    <section>
      <h2>Your chance of winning</h2>
      <LineChart
        points={points}
        min={0}
        max={1}
        baseline={0.5}
        ticks={[{ value: 0, label: '0%' }, { value: 0.5, label: '50%' }, { value: 1, label: '100%' }]}
        from="Start"
        to={`Hand ${game.hands.length}`}
        description="Line chart of your chance of winning the game before each hand. The hand list below has the scores."
      />
    </section>
  );
}

interface HandReplayProps {
  game: GameRecord;
  names: string[];
  judged: Judged[];
  moment: Moment;
  onMove: (moment: Moment) => void;
  onBack: () => void;
}

function HandReplay({ game, names, judged, moment, onMove, onBack }: HandReplayProps) {
  const [reveal, setReveal] = useState(false);
  const record = game.hands[moment.hand];
  const state = useMemo(() => replayHand(game.rules, record, moment.step), [game.rules, record, moment.step]);
  const final = useMemo(() => replayHand(game.rules, record), [game.rules, record]);
  const mine = judged.filter((j) => j.hand === moment.hand);
  const here = mine.find((j) => j.step === moment.step);
  const nextKey = mine.find((j) => j.step > moment.step);
  const steps = record.actions.length;
  const go = (step: number): void => onMove({ hand: moment.hand, step: Math.min(Math.max(step, 0), steps) });
  const upcoming = moment.step < steps ? record.actions[moment.step] : null;
  const actor = state.turn === YOU ? 'You' : names[state.turn];

  return (
    <main className="page replay">
      <button type="button" className="link back" onClick={onBack}>‹ Whole game</button>
      <h1>Hand {moment.hand + 1}</h1>
      <p className="lede">{resultText(final, names)}</p>
      <div className="replay-grid">
        <div>
          <div className="replay-table">
            <Table hand={state} names={names} reveal={reveal} holdTrick />
            <div className="you-bar">
              <span className="nameplate"><span className="name">You</span><SeatMarks hand={state} seat={YOU} /></span>
              <Tricks n={state.trickWinners.filter((w) => w === YOU).length} />
            </div>
            <Hand hand={state} selected={here && 'card' in here.chosen ? here.chosen.card : null} />
          </div>
          <div className="stepper">
            <button type="button" className="btn" onClick={() => go(moment.step - 1)} disabled={moment.step === 0} aria-label="Step back">‹</button>
            <span>{upcoming ? <SuitText>{`${actor}: ${actionLabel(state, upcoming)}`}</SuitText> : 'End of hand'}</span>
            <button type="button" className="btn" onClick={() => go(moment.step + 1)} disabled={moment.step === steps} aria-label="Step forward">›</button>
          </div>
          <div className="replay-tools">
            <label className="switch">
              <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />
              <span>Show everyone’s cards</span>
            </label>
            {nextKey ? (
              <button type="button" className="btn" onClick={() => go(nextKey.step)}>Your next decision</button>
            ) : moment.hand < game.hands.length - 1 ? (
              <button type="button" className="btn" onClick={() => onMove({ hand: moment.hand + 1, step: judged.find((j) => j.hand === moment.hand + 1)?.step ?? 0 })}>Next hand</button>
            ) : null}
          </div>
        </div>
        <div className="replay-advice">
          {here ? (
            <AdviceView key={here.key} hand={here.state} scores={here.scores} analysis={here.analysis} chosen={here.chosen} />
          ) : (
            <p>Step to one of your own decisions to see what the analysis thought of it.</p>
          )}
          <Hindsight final={final} record={record} />
        </div>
      </div>
    </main>
  );
}

/** What perfect play with open cards would have given, for perspective. */
function Hindsight({ final, record }: { final: HandState; record: GameRecord['hands'][number] }) {
  const tricks = useMemo(() => {
    if (final.trump === null) return null;
    const h = replayHand(final.rules, { ...record, actions: [] });
    for (const a of record.actions) {
      if (h.phase === 'play') break;
      applyAction(h, a);
    }
    return solveTricks(cloneHand(h));
  }, [final, record]);
  if (tricks === null || final.maker === null || !final.result) return null;
  const ours = teamOf(final.maker) === teamOf(YOU);
  const side = final.maker === YOU || final.maker === partnerOf(YOU) ? 'your side' : 'their side';
  const actual = final.result.makerTricks;
  return (
    <p className="hindsight">
      <b>In hindsight:</b> with all cards face up and perfect play, {side} takes {tricks} of 5 tricks.{' '}
      {actual === tricks ? 'That is what happened.' : actual > tricks === ours ? `You did better than that: it went ${actual}.` : `It actually went ${actual}.`}
    </p>
  );
}
