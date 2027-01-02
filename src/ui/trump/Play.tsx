/** Playing Trump: the table, the player's hand, advice on request, and hand summaries. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { SUIT_NAMES } from '../../engine/cards';
import { randomSeed, seededRng } from '../../engine/rng';
import { isForced, type TrumpAnalysis } from '../../trump/analyze';
import { toCards } from '../../trump/cards';
import { actionLabel, costText } from '../../trump/explain';
import { nextDealer } from '../../trump/game';
import { gradeOption, optionFor } from '../../trump/grade';
import { playable, rightOf, teamOf, type Seat, type TrumpAction, type TrumpState } from '../../trump/hand';
import { decide, trumpPersonaById, type TrumpPersona } from '../../trump/personas';
import { trumpWinTable } from '../../trump/winprob';
import { YOU } from '../../app/game';
import { decisionKey, type Settings } from '../../app/storage';
import { currentHand, decisionsInHand, judge, withActionAt, withAnalysis, withNextHand, type TrumpGame } from '../../app/trump';
import { requestTrumpAnalysis } from '../../worker/client';
import { GradeBadge } from '../Advice';
import { SuitText } from '../Cards';
import { HandSummary } from '../HandSummary';
import { ScoreBar } from '../Score';
import { Sheet } from '../Sheet';
import { usePlay } from '../usePlay';
import { TrumpAdviceView } from './Advice';
import { TrumpHand } from './Cards';
import { PickPanel } from './PickPanel';
import { TrickRace, TrumpSeatMarks, TrumpTable } from './Table';
import { TrumpTracker } from './Tracker';

/** Names shown at the table for a game's players. */
export function seatNames(game: TrumpGame): string[] {
  return game.players.map((id, seat) => (seat === YOU ? 'You' : trumpPersonaById(id).name));
}

/** Props of {@link TrumpPlay}. */
interface TrumpPlayProps {
  game: TrumpGame;
  settings: Settings;
  onChange: (update: (game: TrumpGame) => TrumpGame) => void;
  onLeave: () => void;
  onReview: (game: TrumpGame) => void;
  onNewGame: () => void;
}

const rng = seededRng(randomSeed());

/** The game screen. */
export function TrumpPlay({ game, settings, onChange, onLeave, onReview, onNewGame }: TrumpPlayProps) {
  const hand = useMemo(() => currentHand(game), [game]);
  const names = useMemo(() => seatNames(game), [game]);
  const handIndex = game.hands.length - 1;
  const record = game.hands[handIndex];
  const key = decisionKey(handIndex, record.actions.length);
  const over = hand.phase === 'done';
  const yourTurn = !over && hand.turn === YOU;
  const forced = yourTurn && isForced(hand);
  const [player, setPlayer] = useState<TrumpPersona | null>(null);
  const analysis = game.analyses[key];

  const request = useCallback((state: TrumpState) => requestTrumpAnalysis(state, record.scoresBefore), [record.scoresBefore]);
  const onAction = useCallback((at: string, action: TrumpAction) => onChange((g) => withActionAt(g, at, action)), [onChange]);
  const onAnalysis = useCallback((at: string, result: TrumpAnalysis) => onChange((g) => withAnalysis(g, at, result)), [onChange]);
  const play = usePlay<TrumpState, TrumpAction, TrumpAnalysis>({
    hand,
    decision: key,
    analyses: game.analyses,
    yourTurn,
    forced,
    trickDone: hand.plays.length > 0 && hand.plays.length === hand.trickStart,
    over,
    coaching: settings.coaching,
    pace: settings.pace,
    autoMove: () => {
      if (!yourTurn) return decide(trumpPersonaById(game.players[hand.turn]), hand, record.scoresBefore, rng);
      const mine = toCards(hand.hands[YOU]);
      return mine.length === 1 ? { type: 'play', card: mine[0] } : null;
    },
    request,
    isCostly: (result, action) => ['mistake', 'blunder'].includes(gradeOption(optionFor(result, action))),
    onAction,
    onAnalysis,
  });
  const { holding, panel, setPanel, warning, verdictKey, choose } = play;
  const closeAdvice = (): void => {
    setPanel(null);
    play.clearVerdict();
  };

  const done = over && !holding;
  const acting = yourTurn && !holding;
  const verdict = verdictKey?.startsWith(`${handIndex}:`) ? game.analyses[verdictKey] : undefined;
  const verdictAction = verdictKey !== null ? record.actions[Number(verdictKey.split(':')[1])] : undefined;

  return (
    <div className="game trump">
      <header className="game-head">
        <button type="button" className="icon-btn" onClick={() => setPanel('menu')} aria-label="Menu">☰</button>
        <ScoreBar us={game.scores[0]} them={game.scores[1]} target={game.rules.target} />
        <button type="button" className="icon-btn" onClick={() => setPanel('tracker')} aria-label="Table notes">☷</button>
      </header>
      <TrickRace hand={hand} />

      <TrumpTable hand={hand} names={names} holdTrick={holding} onTapTrick={play.collect} onTapPlayer={(seat: Seat) => setPlayer(trumpPersonaById(game.players[seat]))}>
        {acting && hand.phase === 'pick' && <PickPanel hand={hand} onAction={choose} />}
      </TrumpTable>

      <section className="you" aria-label="Your hand">
        <div className="you-bar">
          <span className={`nameplate ${acting ? 'acting' : ''}`}>
            <span className="name">{acting ? 'Your turn' : 'You'}</span>
            <TrumpSeatMarks hand={hand} seat={YOU} />
          </span>
          {verdict && verdictAction && (
            <button type="button" className="verdict" onClick={() => setPanel('advice')}>
              <GradeBadge grade={gradeOption(optionFor(verdict, verdictAction))} />
            </button>
          )}
          <button type="button" className="btn analyze" disabled={!acting || forced} onClick={play.ask}>Analyze</button>
        </div>
        <TrumpHand
          cards={hand.hands[YOU]}
          trump={hand.trump}
          legal={acting && hand.phase === 'play' ? playable(hand) : undefined}
          dimIllegal={acting && hand.phase === 'play'}
          onChoose={(card) => choose({ type: 'play', card })}
        />
      </section>

      {panel === 'advice' && (
        <Sheet title="Analysis" onClose={closeAdvice}>
          {verdict ? (
            <VerdictAdvice game={game} verdictKey={verdictKey!} />
          ) : analysis && yourTurn ? (
            <TrumpAdviceView hand={hand} scores={record.scoresBefore} analysis={analysis} />
          ) : play.problem ? (
            <p role="alert">The analysis did not run: {play.problem}. Close this and try again.</p>
          ) : (
            <p className="working">Playing out the possible hands…</p>
          )}
        </Sheet>
      )}
      {panel === 'tracker' && (
        <Sheet title="Table notes" onClose={() => setPanel(null)}>
          <TrumpTracker hand={hand} names={names} />
        </Sheet>
      )}
      {panel === 'menu' && (
        <Sheet title="Game" onClose={() => setPanel(null)}>
          <p>
            Hand {game.hands.length}, playing to {game.rules.target}. You win from here about{' '}
            <b>{Math.round(trumpWinTable(game.rules).chance(teamOf(YOU), record.scoresBefore, hand.picker) * 100)}%</b> of the time between equal teams, counting from the start of this hand.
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
        <Sheet title="Sure about that?" onClose={play.dismissWarning}>
          <p>
            <GradeBadge grade={gradeOption(optionFor(warning.analysis, warning.action))} />{' '}
            <SuitText>{actionLabel(hand, warning.action)}</SuitText> gives up about {costText(optionFor(warning.analysis, warning.action).cost)}.
          </p>
          <div className="stack">
            <button type="button" className="btn primary" onClick={play.dismissWarning}>Think again</button>
            <button type="button" className="btn" onClick={() => { play.dismissWarning(); setPanel('advice'); }}>Show me why</button>
            <button type="button" className="btn" onClick={() => play.act(warning.action)}>Play it anyway</button>
          </div>
        </Sheet>
      )}
      {done && panel === 'summary' && (
        <TrumpSummaryPanel
          game={game}
          hand={hand}
          names={names}
          onAnalyse={play.analyse}
          onNext={() => { closeAdvice(); onChange(withNextHand); }}
          onReview={() => onReview(game)}
          onNewGame={onNewGame}
        />
      )}
    </div>
  );
}

/** Advice for a decision already made, looked up by key. */
function VerdictAdvice({ game, verdictKey }: { game: TrumpGame; verdictKey: string }) {
  const decision = decisionsInHand(game, Number(verdictKey.split(':')[0])).find((d) => d.key === verdictKey);
  const analysis = game.analyses[verdictKey];
  if (!decision || !analysis) return null;
  return <TrumpAdviceView hand={decision.state} scores={decision.scores} analysis={analysis} chosen={decision.chosen} />;
}

/** Plain-language result of a finished hand. */
export function resultText(h: TrumpState, names: string[]): string {
  const r = h.result!;
  const who = h.picker === YOU ? 'You' : names[h.picker];
  if (r.redealt) return `${who} asked for a redeal. Nobody scores.`;
  const pickerTeam = teamOf(h.picker);
  const won = r.winner === pickerTeam;
  const count = `${h.tricks[pickerTeam]}–${h.tricks[1 - pickerTeam]}`;
  const how = r.points === 3 ? ', taking all thirteen' : r.points === 2 ? ', with the first seven straight' : '';
  const points = `${r.points} point${r.points === 1 ? '' : 's'} to ${r.winner === teamOf(YOU) ? 'your side' : 'their side'}`;
  return `${who} picked ${SUIT_NAMES[h.trump!]} and ${won ? 'won' : 'lost'} ${count}${how}: ${points}.`;
}

/** Who picks trump next after a finished hand, and why. */
export function nextPickText(h: TrumpState, names: string[]): string {
  const next = rightOf(nextDealer(h));
  const picks = next === YOU ? 'You pick' : `${names[next]} picks`;
  if (next === h.picker) return `${picks} again.`;
  return `The deal moves to the right, so ${next === YOU ? 'you pick' : picks} next.`;
}

interface SummaryPanelProps {
  game: TrumpGame;
  hand: TrumpState;
  names: string[];
  onAnalyse: (key: string, state: TrumpState) => Promise<TrumpAnalysis>;
  onNext: () => void;
  onReview: () => void;
  onNewGame: () => void;
}

function TrumpSummaryPanel({ game, hand, names, onAnalyse, ...actions }: SummaryPanelProps) {
  const index = game.hands.length - 1;
  const decisions = useMemo(() => decisionsInHand(game, index), [game, index]);
  const judged = judge(game, decisions);

  useEffect(() => {
    for (const d of decisions) if (!game.analyses[d.key]) void onAnalyse(d.key, d.state).catch(() => undefined);
  }, [decisions, game.analyses, onAnalyse]);

  const us = teamOf(YOU);
  const { winner } = hand.result!;
  const finished = game.winner !== null;
  const title = finished ? (game.winner === us ? 'You win the game' : 'They win the game') : winner === null ? 'New deal' : winner === us ? 'Your side wins the hand' : 'Their side wins the hand';
  return (
    <HandSummary
      title={title}
      lines={[resultText(hand, names), finished ? `Final score ${game.scores[0]}–${game.scores[1]}.` : nextPickText(hand, names)]}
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
