/** Post-game analysis: how the game swung, the costly moments, and a replay of every hand. */
import { useEffect, useMemo, useState } from 'react';
import { replayHand } from '../engine/game';
import { applyAction, cloneHand, partnerOf, teamOf, type HandState } from '../engine/hand';
import { actionLabel, percent } from '../ai/explain';
import { accuracy, SKILL_NAMES } from '../ai/grade';
import { solveTricks } from '../ai/solver';
import { winTable } from '../ai/winprob';
import { decisionsIn, judge, withAnalysis, YOU, type Judged } from '../app/game';
import type { GameRecord } from '../app/storage';
import { requestAnalysis } from '../worker/client';
import { AdviceView } from './Advice';
import { Hand } from './Hand';
import { LineChart, type ChartPoint } from './LineChart';
import { resultText, seatNames } from './Play';
import { GameReport, ReplayLayout, type Moment, type Verdict } from './ReviewParts';
import { SeatMarks, Table, Tricks } from './Table';

/** Props of {@link Review}. */
interface ReviewProps {
  game: GameRecord;
  onChange: (update: (game: GameRecord) => GameRecord) => void;
  onBack: () => void;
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

  const verdicts = judged.map((j): Verdict => ({
    key: j.key,
    hand: j.hand,
    step: j.step,
    grade: j.grade,
    cost: j.cost,
    chosen: actionLabel(j.state, j.chosen),
    better: actionLabel(j.state, j.analysis.options[0].action),
    skill: SKILL_NAMES[j.skill],
  }));
  if (moment) {
    const here = judged.find((j) => j.hand === moment.hand && j.step === moment.step);
    return <HandReplay game={view} names={names} verdicts={verdicts} here={here} moment={moment} onMove={setMoment} onBack={() => setMoment(null)} />;
  }
  return (
    <GameReport
      title={`${game.winner === null ? 'Game so far' : game.winner === teamOf(YOU) ? 'You won' : 'You lost'}, ${game.scores[0]}–${game.scores[1]}`}
      lede={`With ${names[2]}, against ${names[1]} and ${names[3]}.`}
      verdicts={verdicts}
      decisions={decisions.length}
      hands={view.hands.map((r) => ({ text: resultText(replayHand(game.rules, r), names), before: `${r.scoresBefore[0]}–${r.scoresBefore[1]}` }))}
      accuracy={accuracy(judged.map((j) => j.cost))}
      formatCost={(cost) => `−${cost.toFixed(2)}`}
      formatTotal={(cost) => cost.toFixed(1)}
      unit="points given up"
      worthMention={0.2}
      finePrint="Moves are judged only on what you could know at the time, never on how the cards turned out. A sound call can still be euchred."
      onOpen={setMoment}
      onBack={onBack}
    >
      {played > 0 && <WinChart game={view} />}
    </GameReport>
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
  verdicts: Verdict[];
  /** The player's decision at this moment, if it is one. */
  here: Judged | undefined;
  moment: Moment;
  onMove: (moment: Moment) => void;
  onBack: () => void;
}

function HandReplay({ game, names, verdicts, here, moment, onMove, onBack }: HandReplayProps) {
  const record = game.hands[moment.hand];
  const state = useMemo(() => replayHand(game.rules, record, moment.step), [game.rules, record, moment.step]);
  const final = useMemo(() => replayHand(game.rules, record), [game.rules, record]);
  const steps = record.actions.length;
  const actor = state.turn === YOU ? 'You' : names[state.turn];
  return (
    <ReplayLayout
      moment={moment}
      steps={steps}
      hands={game.hands.length}
      verdicts={verdicts}
      result={resultText(final, names)}
      upcoming={moment.step < steps ? `${actor}: ${actionLabel(state, record.actions[moment.step])}` : null}
      table={(reveal) => (
        <>
          <Table hand={state} names={names} reveal={reveal} holdTrick />
          <div className="you-bar">
            <span className="nameplate"><span className="name">You</span><SeatMarks hand={state} seat={YOU} /></span>
            <Tricks n={state.trickWinners.filter((w) => w === YOU).length} />
          </div>
          <Hand hand={state} selected={here && 'card' in here.chosen ? here.chosen.card : null} />
        </>
      )}
      advice={here ? <AdviceView key={here.key} hand={here.state} scores={here.scores} analysis={here.analysis} chosen={here.chosen} /> : null}
      footer={<Hindsight final={final} record={record} />}
      onMove={onMove}
      onBack={onBack}
    />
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
