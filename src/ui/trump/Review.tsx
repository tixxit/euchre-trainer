/** Analysis of a game of Trump: how it swung, the costly moments, and a replay of every hand. */
import { useEffect, useMemo, useState } from 'react';
import { percent } from '../../ai/explain';
import { YOU } from '../../app/game';
import { decisionsIn, judge, withAnalysis, type TrumpGame, type TrumpJudged } from '../../app/trump';
import { actionLabel } from '../../trump/explain';
import { gameWinner, nextDealer, replayHand, scoresAfter } from '../../trump/game';
import { accuracy, TRUMP_SKILL_NAMES } from '../../trump/grade';
import { rightOf, teamOf } from '../../trump/hand';
import { trumpWinTable } from '../../trump/winprob';
import { requestTrumpAnalysis } from '../../worker/client';
import { LineChart, type ChartPoint } from '../LineChart';
import { GameReport, ReplayLayout, type Moment, type Verdict } from '../ReviewParts';
import { TrumpAdviceView } from './Advice';
import { TrumpHand } from './Cards';
import { resultText, seatNames } from './Play';
import { TrickRace, TrumpSeatMarks, TrumpTable } from './Table';

/** Props of {@link TrumpReview}. */
interface TrumpReviewProps {
  game: TrumpGame;
  onChange: (update: (game: TrumpGame) => TrumpGame) => void;
  onBack: () => void;
}

/** The review page for a finished or running game. */
export function TrumpReview({ game, onChange, onBack }: TrumpReviewProps) {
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
    void requestTrumpAnalysis(missing.state, missing.scores).then((a) => {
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
    skill: TRUMP_SKILL_NAMES[j.skill],
  }));
  if (moment) {
    const here = judged.find((j) => j.hand === moment.hand && j.step === moment.step);
    return <HandReplay game={view} names={names} verdicts={verdicts} here={here} moment={moment} onMove={setMoment} onBack={() => setMoment(null)} />;
  }
  return (
    <GameReport
      title={`${game.winner === null ? 'Game so far' : game.winner === teamOf(YOU) ? 'You won' : 'You lost'}, ${game.scores[0]}–${game.scores[1]}`}
      lede={`Trump, with ${names[2]}, against ${names[1]} and ${names[3]}.`}
      verdicts={verdicts}
      decisions={decisions.length}
      hands={view.hands.map((r) => ({ text: resultText(replayHand(game.rules, r), names), before: `${r.scoresBefore[0]}–${r.scoresBefore[1]}` }))}
      accuracy={accuracy(judged.map((j) => j.cost))}
      formatCost={(cost) => `−${Math.round(cost * 100)}%`}
      formatTotal={(cost) => cost.toFixed(1)}
      unit="hands given up"
      worthMention={0.1}
      finePrint="Percentages are shares of a hand: −10% means the move turned one win in ten into a loss. Moves are judged only on what you could know at the time, never on how the cards turned out."
      onOpen={setMoment}
      onBack={onBack}
    >
      {played > 0 && <WinChart game={view} />}
    </GameReport>
  );
}

/** Chance of winning the game before each hand and after the last one. */
function WinChart({ game }: { game: TrumpGame }) {
  const table = trumpWinTable(game.rules);
  const us = teamOf(YOU);
  const points: ChartPoint[] = game.hands.map((r, i) => {
    const y = table.chance(us, r.scoresBefore, rightOf(r.dealer));
    return { x: i, y, label: `Before hand ${i + 1}, at ${r.scoresBefore[0]}–${r.scoresBefore[1]}: ${percent(y)} to win` };
  });
  const last = game.hands[game.hands.length - 1];
  const h = replayHand(game.rules, last);
  const after = scoresAfter(last.scoresBefore, h);
  const winner = gameWinner(game.rules, after);
  const end = winner !== null ? (winner === us ? 1 : 0) : table.chance(us, after, rightOf(nextDealer(h)));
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
  game: TrumpGame;
  names: string[];
  verdicts: Verdict[];
  /** The player's decision at this moment, if it is one. */
  here: TrumpJudged | undefined;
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
          <TrickRace hand={state} />
          <TrumpTable hand={state} names={names} reveal={reveal} holdTrick />
          <div className="you-bar">
            <span className="nameplate"><span className="name">You</span><TrumpSeatMarks hand={state} seat={YOU} /></span>
          </div>
          <TrumpHand cards={state.hands[YOU]} trump={state.trump} selected={here?.chosen.type === 'play' ? here.chosen.card : null} />
        </>
      )}
      advice={here ? <TrumpAdviceView key={here.key} hand={here.state} scores={here.scores} analysis={here.analysis} chosen={here.chosen} /> : null}
      onMove={onMove}
      onBack={onBack}
    />
  );
}
