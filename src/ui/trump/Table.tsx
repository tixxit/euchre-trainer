/** The card table for Trump: seats, the current trick, trump, and the race to seven tricks. */
import type { ReactNode } from 'react';
import { SUIT_NAMES } from '../../engine/cards';
import { handSize } from '../../trump/cards';
import { SEATS, TRICKS_TO_WIN, type Seat, type TrumpState } from '../../trump/hand';
import { CardBack, SuitIcon } from '../Cards';
import { HandDiagram, TrumpCard } from './Cards';

/** Compass position of each seat on screen. Play goes to the right: south, east, north, west. */
const PLACES = ['south', 'west', 'north', 'east'] as const;

/** Props of {@link TrumpTable}. */
interface TrumpTableProps {
  hand: TrumpState;
  /** Display names by seat. */
  names: string[];
  /** Keep showing the last completed trick, with its winner marked. */
  holdTrick?: boolean;
  /** Show everyone's cards. */
  reveal?: boolean;
  /** Shown under the trick, such as the buttons for picking trump. */
  children?: ReactNode;
  /** Called when the held trick is tapped, to move on at once. */
  onTapTrick?: () => void;
  onTapPlayer?: (seat: Seat) => void;
}

/** The table without the player's own hand, which the page draws below it. */
export function TrumpTable({ hand: h, names, holdTrick, reveal, children, onTapTrick, onTapPlayer }: TrumpTableProps) {
  const held = holdTrick && h.trickStart === h.plays.length && h.trickWinners.length > 0;
  const from = held ? h.trickStart - 4 : h.trickStart;
  const winner = held ? h.trickWinners[h.trickWinners.length - 1] : null;
  const trick = h.plays.slice(from).map((card, i) => ({ card, seat: h.playSeats[from + i] }));
  return (
    <div className="table">
      {([1, 2, 3] as Seat[]).map((seat) => (
        <div key={seat} className={`seat ${PLACES[seat]} ${h.turn === seat && h.phase !== 'done' && !held ? 'acting' : ''}`}>
          <button type="button" className="nameplate" onClick={onTapPlayer && (() => onTapPlayer(seat))} disabled={!onTapPlayer}>
            <span className="name">{names[seat]}</span>
            <TrumpSeatMarks hand={h} seat={seat} />
          </button>
          {reveal ? (
            <HandDiagram cards={h.hands[seat]} trump={h.trump} />
          ) : (
            <div className="backs many" aria-label={`${handSize(h.hands[seat])} cards`}>
              {Array.from({ length: handSize(h.hands[seat]) }, (_, i) => <CardBack key={i} />)}
            </div>
          )}
        </div>
      ))}

      {/* Tapping only skips the pause, so it needs no keyboard equivalent. */}
      <div className="center" onClick={onTapTrick}>
        {h.phase === 'pick' && (
          <p className="table-note">
            {h.turn === 0 ? 'You pick trump from your first five cards.' : `${names[h.turn]} is picking trump from five cards.`}
          </p>
        )}
        {h.trump !== null && h.plays.length === 0 && (
          <p className="table-note called">
            {h.picker === 0 ? 'You' : names[h.picker]} picked <SuitIcon suit={h.trump} /> {SUIT_NAMES[h.trump]}
          </p>
        )}
        {SEATS.map((seat) => {
          const play = trick.find((t) => t.seat === seat);
          return play && (
            <span key={`${seat}-${play.card}`} className={`played ${PLACES[seat]} ${winner === seat ? 'winner' : winner !== null ? 'loser' : ''}`}>
              <TrumpCard card={play.card} />
            </span>
          );
        })}
      </div>
      {children && <div className="table-panel">{children}</div>}
    </div>
  );
}

/** Dealer button and trump badge next to a name. */
export function TrumpSeatMarks({ hand: h, seat }: { hand: TrumpState; seat: Seat }) {
  return (
    <>
      {h.dealer === seat && <span className="mark dealer" title="Dealer" aria-label="dealer">D</span>}
      {h.picker === seat && h.trump !== null && (
        <span className="mark maker" title="Picked trump" aria-label={`picked ${SUIT_NAMES[h.trump]}`}>
          <SuitIcon suit={h.trump} />
        </span>
      )}
    </>
  );
}

/** Both sides' tricks on the way to seven, with trump between them. */
export function TrickRace({ hand: h }: { hand: TrumpState }) {
  const [us, them] = h.tricks;
  const pips = (n: number) => Array.from({ length: TRICKS_TO_WIN }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />);
  const trump = h.trump === null ? 'no trump yet' : `${SUIT_NAMES[h.trump]} are trump`;
  return (
    <div className="race" role="status" aria-label={`Tricks: you ${us}, them ${them}, ${trump}`}>
      <span className="race-side"><b>{us}</b>{pips(us)}</span>
      <span className="race-trump">{h.trump === null ? 'Tricks' : <>Trump <SuitIcon suit={h.trump} /></>}</span>
      <span className="race-side them">{pips(them)}<b>{them}</b></span>
    </div>
  );
}
