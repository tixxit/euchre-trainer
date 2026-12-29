/** The card table: seats, the current trick, and what has been called. */
import type { ReactNode } from 'react';
import { count, JOKER, sortForDisplay, SUIT_NAMES } from '../engine/cards';
import { isSitting, partnerOf, SEATS, type HandState, type Seat } from '../engine/hand';
import { CardBack, CardFace, SuitIcon } from './Cards';

/** Compass position of each seat on screen. */
const PLACES = ['south', 'west', 'north', 'east'] as const;

/** Short text for a player's latest bid. */
export function bidText(h: HandState, seat: Seat): string | null {
  const last = h.bids.filter((b) => b.seat === seat).at(-1);
  if (!last) return null;
  const a = last.action;
  if (a.type === 'pass') return 'Pass';
  if (a.type === 'order') {
    const verb = seat === h.dealer ? 'I’ll pick it up' : seat === partnerOf(h.dealer) ? 'I’ll assist' : 'Pick it up';
    return a.alone ? `${verb}, alone` : verb;
  }
  if (a.type === 'call') return `${SUIT_NAMES[a.suit][0].toUpperCase()}${SUIT_NAMES[a.suit].slice(1)}${a.alone ? ', alone' : ''}`;
  return null;
}

/** Props of {@link Table}. */
export interface TableProps {
  hand: HandState;
  /** Display names by seat. */
  names: string[];
  /** Keep showing the last completed trick, with its winner marked. */
  holdTrick?: boolean;
  /** Show everyone's cards. */
  reveal?: boolean;
  /** Shown under the trick, such as bid buttons. */
  children?: ReactNode;
  /** Called when the held trick is tapped, to move on at once. */
  onTapTrick?: () => void;
  onTapPlayer?: (seat: Seat) => void;
}

/** The table without the player's own hand, which the page draws below it. */
export function Table({ hand: h, names, holdTrick, reveal, children, onTapTrick, onTapPlayer }: TableProps) {
  const bidding = h.phase === 'bid1' || h.phase === 'bid2';
  let from = h.trickStart;
  let to = h.plays.length;
  let winner: Seat | null = null;
  if (holdTrick && from === to && h.trickWinners.length > 0) {
    from = to - (4 - count(h.sitting));
    winner = h.trickWinners.at(-1)!;
  }
  to = h.plays.length;
  const cardAt = (seat: Seat): number | null => {
    for (let i = from; i < to; i++) if (h.playSeats[i] === seat) return h.plays[i];
    return null;
  };
  const tricksBy = (seat: Seat): number => h.trickWinners.filter((w) => w === seat).length;

  return (
    <div className="table">
      {([1, 2, 3] as Seat[]).map((seat) => (
        <div key={seat} className={`seat ${PLACES[seat]} ${h.turn === seat && h.phase !== 'done' && !holdTrick ? 'acting' : ''}`}>
          <button type="button" className="nameplate" onClick={onTapPlayer && (() => onTapPlayer(seat))} disabled={!onTapPlayer}>
            <span className="name">{names[seat]}</span>
            <SeatMarks hand={h} seat={seat} />
          </button>
          {reveal ? (
            <div className="mini-hand">
              {sortForDisplay(h.hands[seat], h.trump).map((c) => (
                <CardFace key={c} card={c} dim={isSitting(h, seat)} />
              ))}
            </div>
          ) : (
            <div className="backs" aria-label={`${count(h.hands[seat])} cards`}>
              {isSitting(h, seat) ? (
                <span className="sitting-note">Sitting out</span>
              ) : (
                Array.from({ length: count(h.hands[seat]) }, (_, i) => <CardBack key={i} />)
              )}
            </div>
          )}
          <Tricks n={tricksBy(seat)} />
          {(bidding || h.phase === 'discard') && bidText(h, seat) && <span className="bubble">{bidText(h, seat)}</span>}
        </div>
      ))}

      {/* Tapping only skips the pause, so it needs no keyboard equivalent. */}
      <div className="center" onClick={onTapTrick}>
        {bidding && (
          <div className="kitty">
            <CardFace card={h.deal.upcard} className={h.phase === 'bid2' ? 'turned' : ''} />
            <span className="kitty-note">
              {h.phase === 'bid1' ? `${names[h.dealer]} deal${h.dealer === 0 ? '' : 's'}` : 'Turned down'}
              {h.deal.upcard === JOKER && h.phase === 'bid1' && (
                <>
                  {' '}
                  · stands for <SuitIcon suit={h.deal.upSuit} />
                </>
              )}
            </span>
          </div>
        )}
        {!bidding &&
          SEATS.map((seat) => {
            const c = cardAt(seat);
            return c === null ? null : (
              <span key={`${seat}-${c}`} className={`played ${PLACES[seat]} ${winner === seat ? 'winner' : winner !== null ? 'loser' : ''}`}>
                <CardFace card={c} />
              </span>
            );
          })}
      </div>
      {children && <div className="table-panel">{children}</div>}
    </div>
  );
}

/** Dealer button and trump badge next to a name. */
export function SeatMarks({ hand: h, seat }: { hand: HandState; seat: Seat }) {
  return (
    <>
      {h.dealer === seat && (
        <span className="mark dealer" title="Dealer" aria-label="dealer">
          D
        </span>
      )}
      {h.maker === seat && h.trump !== null && (
        <span className="mark maker" title="Called trump" aria-label={`called ${SUIT_NAMES[h.trump]}${h.alone ? ' alone' : ''}`}>
          <SuitIcon suit={h.trump} />
          {h.alone && 'alone'}
        </span>
      )}
      {h.loneDefender === seat && <span className="mark maker">defends alone</span>}
    </>
  );
}

/** Tricks taken, as small face-down packets. */
export function Tricks({ n }: { n: number }) {
  if (n === 0) return null;
  return (
    <span className="tricks" aria-label={`${n} trick${n === 1 ? '' : 's'}`}>
      {Array.from({ length: n }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}
