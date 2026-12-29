/** What the player could work out from the table: cards gone, voids shown, bids made. */
import { effectiveSuit, has, isTrump, JOKER, makeCard, RANK_LABELS, SUIT_NAMES, SUITS } from '../engine/cards';
import { SEATS, type HandState } from '../engine/hand';
import { shownVoids, unseenBy } from '../ai/policy';
import { SuitIcon } from './Cards';
import { bidText } from './Table';

/** Card tracker and table notes, from the point of view of seat 0. */
export function Tracker({ hand: h, names }: { hand: HandState; names: string[] }) {
  const mine = h.hands[0];
  const unseen = unseenBy(h, 0);
  const upKnown = h.deal.upcard;
  const cell = (card: number) => {
    const state = has(mine, card) ? 'mine' : has(h.played, card) ? 'gone' : has(unseen, card) ? (card === upKnown ? 'up' : 'unseen') : 'gone';
    const trump = h.trump !== null && isTrump(card, h.trump);
    const names = { mine: 'yours', gone: 'gone', up: 'the upcard', unseen: 'not seen' };
    return (
      <td key={card} className={`track ${state} ${trump ? 'trump' : ''}`} aria-label={names[state]}>
        {card === JOKER ? '★' : RANK_LABELS[card % 6]}
      </td>
    );
  };
  const trumpOut = h.trump === null ? null : Array.from({ length: 25 }, (_, c) => c).filter((c) => has(unseen, c) && effectiveSuit(c, h.trump!) === h.trump).length;
  const voids = SEATS.filter((s) => s !== 0).flatMap((s) => shownVoids(h, s).map((suit) => ({ seat: s, suit })));
  return (
    <div className="tracker">
      <table>
        <tbody>
          {SUITS.map((s) => (
            <tr key={s}>
              <th scope="row"><SuitIcon suit={s} /></th>
              {[5, 4, 3, 2, 1, 0].map((r) => cell(makeCard(s, r)))}
            </tr>
          ))}
          {h.rules.joker && (
            <tr>
              <th scope="row">Benny</th>
              {cell(JOKER)}
            </tr>
          )}
        </tbody>
      </table>
      <p className="legend">
        <span className="track mine">A</span> yours <span className="track unseen">A</span> not seen <span className="track gone">A</span> gone
      </p>
      {trumpOut !== null && (
        <p><b>{trumpOut}</b> trump you haven’t seen{trumpOut > 0 ? ' (some may be buried in the kitty)' : ''}.</p>
      )}
      {voids.length > 0 && (
        <ul className="plain">
          {voids.map((v) => (
            <li key={`${v.seat}${v.suit}`}>{names[v.seat]} has no <SuitIcon suit={v.suit} /> {SUIT_NAMES[v.suit]}.</li>
          ))}
        </ul>
      )}
      <h3>Bidding</h3>
      <ul className="plain">
        {h.bids.length === 0 && <li>No bids yet.</li>}
        {h.bids.map((b, i) => (
          <li key={i}>
            {names[b.seat]}, round {b.round}: {b.action.type === 'pass' ? 'pass' : bidText({ ...h, bids: [b] }, b.seat)}
          </li>
        ))}
      </ul>
    </div>
  );
}
