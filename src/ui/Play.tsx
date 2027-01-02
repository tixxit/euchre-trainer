/** Playing a game: the table, the player's hand, advice on request, and hand summaries. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sortForDisplay, SUIT_NAMES } from '../engine/cards';
import { isSitting, playable, teamOf, type Action, type HandState, type Seat } from '../engine/hand';
import { seededRng, randomSeed } from '../engine/rng';
import { isForced, type Analysis } from '../ai/analyze';
import { actionLabel } from '../ai/explain';
import { gradeOption, optionFor } from '../ai/grade';
import { decide, personaById, type Persona } from '../ai/personas';
import { winTable } from '../ai/winprob';
import { currentHand, decisionsInHand, judge, withActionAt, withAnalysis, withNextHand, YOU } from '../app/game';
import { decisionKey, type GameRecord, type Settings } from '../app/storage';
import { requestAnalysis } from '../worker/client';
import { AdviceView, GradeBadge } from './Advice';
import { BidPanel } from './BidPanel';
import { Hand } from './Hand';
import { SuitText } from './Cards';
import { HandSummary } from './HandSummary';
import { ScoreBar } from './Score';
import { Sheet } from './Sheet';
import { SeatMarks, Table, Tricks } from './Table';
import { Tracker } from './Tracker';
import { usePlay } from './usePlay';

/** Names shown at the table for a game's players. */
export function seatNames(game: GameRecord): string[] {
  return game.players.map((id, seat) => (seat === YOU ? 'You' : personaById(id).name));
}

/** Props of {@link Play}. */
interface PlayProps {
  game: GameRecord;
  settings: Settings;
  onChange: (update: (game: GameRecord) => GameRecord) => void;
  onLeave: () => void;
  onReview: (game: GameRecord) => void;
  onNewGame: () => void;
}

const rng = seededRng(randomSeed());

/** The game screen. */
export function Play({ game, settings, onChange, onLeave, onReview, onNewGame }: PlayProps) {
  const hand = useMemo(() => currentHand(game), [game]);
  const names = useMemo(() => seatNames(game), [game]);
  const handIndex = game.hands.length - 1;
  const record = game.hands[handIndex];
  const step = record.actions.length;
  const key = decisionKey(handIndex, step);
  const yourTurn = hand.phase !== 'done' && hand.turn === YOU;
  const forced = yourTurn && isForced(hand);

  const trickDone = hand.plays.length > 0 && hand.plays.length === hand.trickStart;
  const [player, setPlayer] = useState<Persona | null>(null);
  const analysis = game.analyses[key];

  const request = useCallback((state: HandState) => requestAnalysis(state, record.scoresBefore), [record.scoresBefore]);
  const onAction = useCallback((at: string, action: Action) => onChange((g) => withActionAt(g, at, action)), [onChange]);
  const onAnalysis = useCallback((at: string, result: Analysis) => onChange((g) => withAnalysis(g, at, result)), [onChange]);
  const play = usePlay<HandState, Action, Analysis>({
    hand,
    decision: key,
    analyses: game.analyses,
    yourTurn,
    forced,
    trickDone,
    over: hand.phase === 'done',
    coaching: settings.coaching,
    pace: settings.pace,
    autoMove: () => {
      if (!yourTurn) return decide(personaById(game.players[hand.turn]), hand, record.scoresBefore, rng);
      return forced && hand.trickWinners.length === 4 ? { type: 'play', card: sortForDisplay(hand.hands[YOU], null)[0] } : null;
    },
    request,
    isCostly: (result, action) => ['mistake', 'blunder'].includes(gradeOption(optionFor(result, action))),
    onAction,
    onAnalysis,
  });
  const { holding, panel, setPanel, warning, verdictKey, analyse, choose } = play;

  const done = hand.phase === 'done' && !holding;
  const finished = done && game.winner !== null;

  const legal = yourTurn && !holding ? (hand.phase === 'play' ? playable(hand) : hand.phase === 'discard' ? hand.hands[YOU] : 0) : 0;
  const canAsk = yourTurn && !holding && !forced;
  const verdict = verdictKey !== null ? game.analyses[verdictKey] : undefined;
  const verdictAction = verdictKey !== null ? record.actions[Number(verdictKey.split(':')[1])] : undefined;
  const verdictHere = verdict && verdictAction && verdictKey!.startsWith(`${handIndex}:`);

  return (
    <div className="game">
      <header className="game-head">
        <button type="button" className="icon-btn" onClick={() => setPanel('menu')} aria-label="Menu">☰</button>
        <ScoreBar us={game.scores[0]} them={game.scores[1]} target={game.rules.target} />
        <button type="button" className="icon-btn" onClick={() => setPanel('tracker')} aria-label="Table notes">☷</button>
      </header>

      <Table
        hand={hand}
        names={names}
        holdTrick={holding}
        onTapTrick={play.collect}
        onTapPlayer={(seat: Seat) => setPlayer(personaById(game.players[seat]))}
      >
        {yourTurn && !holding && hand.phase !== 'play' && <BidPanel key={key} hand={hand} names={names} onAction={choose} />}
      </Table>

      <section className="you" aria-label="Your hand">
        <div className="you-bar">
          <span className={`nameplate ${yourTurn && !holding ? 'acting' : ''}`}>
            <span className="name">{yourTurn && !holding ? 'Your turn' : 'You'}</span>
            <SeatMarks hand={hand} seat={YOU} />
          </span>
          <Tricks n={hand.trickWinners.filter((w) => w === YOU).length} />
          {verdictHere && (
            <button type="button" className="verdict" onClick={() => setPanel('advice')}>
              <GradeBadge grade={gradeOption(optionFor(verdict, verdictAction))} />
            </button>
          )}
          <button
            type="button"
            className="btn analyze"
            disabled={!canAsk}
            onClick={play.ask}
          >
            Analyze
          </button>
        </div>
        {isSitting(hand, YOU) && hand.phase !== 'done' ? (
          <p className="sitting">Your partner is going alone. Sit back and watch.</p>
        ) : (
          <Hand
            hand={hand}
            legal={legal}
            dimIllegal={yourTurn && hand.phase === 'play' && !holding}
            onChoose={(card) => choose({ type: hand.phase === 'discard' ? 'discard' : 'play', card })}
          />
        )}
      </section>

      {panel === 'advice' && (
        <Sheet title="Analysis" onClose={() => { setPanel(null); play.clearVerdict(); }}>
          {verdictHere ? (
            <VerdictAdvice game={game} verdictKey={verdictKey!} />
          ) : analysis && yourTurn ? (
            <AdviceView hand={hand} scores={record.scoresBefore} analysis={analysis} />
          ) : play.problem ? (
            <p role="alert">The analysis did not run: {play.problem}. Close this and try again.</p>
          ) : (
            <p className="working">Playing out the possible hands…</p>
          )}
        </Sheet>
      )}
      {panel === 'tracker' && (
        <Sheet title="Table notes" onClose={() => setPanel(null)}>
          <Tracker hand={hand} names={names} />
        </Sheet>
      )}
      {panel === 'menu' && (
        <Sheet title="Game" onClose={() => setPanel(null)}>
          <p>
            Hand {game.hands.length}, playing to {game.rules.target}. You win from here about{' '}
            <b>{Math.round(winTable(game.rules).chance(0, record.scoresBefore, record.dealer) * 100)}%</b> of the time between equal teams, counting from the start of this hand.
          </p>
          <div className="stack">
            <button type="button" className="btn" onClick={() => setPanel(null)}>Keep playing</button>
            <button type="button" className="btn" onClick={onLeave}>Save and leave</button>
            <button type="button" className="btn danger" onClick={onNewGame}>Abandon this game</button>
          </div>
        </Sheet>
      )}
      {player && (
        <Sheet title={player.name} onClose={() => setPlayer(null)}>
          <p className="level">{player.level}</p>
          <p>{player.tagline}</p>
          <p>{player.habits}</p>
        </Sheet>
      )}
      {warning && (
        <Sheet title="Sure about that?" onClose={() => play.dismissWarning()}>
          <p>
            <GradeBadge grade={gradeOption(optionFor(warning.analysis, warning.action))} />{' '}
            <SuitText>{actionLabel(hand, warning.action)}</SuitText> costs about {optionFor(warning.analysis, warning.action).cost.toFixed(2)} points on average.
          </p>
          <div className="stack">
            <button type="button" className="btn primary" onClick={() => play.dismissWarning()}>Think again</button>
            <button type="button" className="btn" onClick={() => { play.dismissWarning(); setPanel('advice'); }}>Show me why</button>
            <button type="button" className="btn" onClick={() => play.act(warning.action)}>Play it anyway</button>
          </div>
        </Sheet>
      )}
      {done && panel === 'summary' && (
        <EuchreSummary
          game={game}
          hand={hand}
          names={names}
          finished={finished}
          onAnalyse={analyse}
          onNext={() => { setPanel(null); play.clearVerdict(); onChange(withNextHand); }}
          onReview={() => onReview(game)}
          onNewGame={onNewGame}
        />
      )}
    </div>
  );
}

/** Advice for a decision already made, looked up by key. */
function VerdictAdvice({ game, verdictKey }: { game: GameRecord; verdictKey: string }) {
  const [handNo] = verdictKey.split(':').map(Number);
  const decision = decisionsInHand(game, handNo).find((d) => d.key === verdictKey);
  const analysis = game.analyses[verdictKey];
  if (!decision || !analysis) return null;
  return <AdviceView hand={decision.state} scores={decision.scores} analysis={analysis} chosen={decision.chosen} />;
}

/** Plain-language result of a finished hand. */
export function resultText(hand: HandState, names: string[]): string {
  const r = hand.result!;
  if (r.thrownIn) return 'Everyone passed. The hand is thrown in.';
  const who = hand.maker === YOU ? 'You' : names[hand.maker!];
  const call = `${who} called ${SUIT_NAMES[hand.trump!]}${hand.alone ? ' alone' : ''}`;
  const points = `${r.points} point${r.points === 1 ? '' : 's'}`;
  const side = r.winner === teamOf(YOU) ? 'your side' : 'their side';
  if (r.euchred) return `${call} and got euchred: ${points} to ${side}.`;
  return `${call} and took ${r.makerTricks === 5 ? 'all five tricks' : `${r.makerTricks} tricks`}: ${points} to ${side}.`;
}

interface EuchreSummaryProps {
  game: GameRecord;
  hand: HandState;
  names: string[];
  finished: boolean;
  onAnalyse: (key: string, state: HandState) => Promise<Analysis>;
  onNext: () => void;
  onReview: () => void;
  onNewGame: () => void;
}

function EuchreSummary({ game, hand, names, finished, onAnalyse, ...actions }: EuchreSummaryProps) {
  const index = game.hands.length - 1;
  const decisions = useMemo(() => decisionsInHand(game, index), [game, index]);
  const judged = judge(game, decisions);

  useEffect(() => {
    for (const d of decisions) if (!game.analyses[d.key]) void onAnalyse(d.key, d.state).catch(() => undefined);
  }, [decisions, game.analyses, onAnalyse]);

  const won = game.winner === teamOf(YOU);
  const title = finished ? (won ? 'You win the game' : 'They win the game') : hand.result!.thrownIn ? 'Thrown in' : hand.result!.winner === teamOf(YOU) ? 'Your side scores' : 'Their side scores';
  return (
    <HandSummary
      title={title}
      lines={[resultText(hand, names), ...(finished ? [`Final score ${game.scores[0]}–${game.scores[1]}.`] : [])]}
      finished={finished}
      decisions={decisions.length}
      waiting={decisions.length - judged.length}
      slips={judged
        .filter((j) => j.grade !== 'best' && j.grade !== 'fine')
        .map((j) => ({ key: j.key, grade: j.grade, cost: j.cost, text: `${actionLabel(j.state, j.chosen)}. Better: ${actionLabel(j.state, j.analysis.options[0].action)}.` }))}
      {...actions}
    />
  );
}
