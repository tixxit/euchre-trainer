/** What the player could work out from the table: cards gone, trump left, and suits others have run out of. */
import { SUIT_NAMES } from '../../engine/cards';
import { ACE, displaySuits, has, makeCard, RANK_LABELS, size } from '../../trump/cards';
import { SEATS, shownVoids, unseenBy, type TrumpState } from '../../trump/hand';
import { SuitIcon } from '../Cards';

const STATES = { mine: 'yours', gone: 'gone', unseen: 'not seen' };

/** Card tracker and table notes, from the point of view of seat 0. */
export function TrumpTracker({ hand: h, names }: { hand: TrumpState; names: string[] }) {
  const unseen = unseenBy(h, 0);
  const voids = SEATS.filter((s) => s !== 0).flatMap((seat) => shownVoids(h, seat).map((suit) => ({ seat, suit })));
  return (
    <div className="tracker full-deck">
      <table>
        <tbody>
          {displaySuits(h.trump).map((s) => (
            <tr key={s}>
              <th scope="row"><SuitIcon suit={s} /></th>
              {Array.from({ length: ACE + 1 }, (_, i) => {
                const card = makeCard(s, ACE - i);
                const state = has(h.hands[0], card) ? 'mine' : has(h.played, card) ? 'gone' : 'unseen';
                return (
                  <td key={card} className={`track ${state} ${s === h.trump ? 'trump' : ''}`} aria-label={`${RANK_LABELS[ACE - i]} ${STATES[state]}`}>
                    {RANK_LABELS[ACE - i]}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="legend">
        <span className="track mine">A</span> yours <span className="track unseen">A</span> not seen <span className="track gone">A</span> gone
      </p>
      {h.trump !== null && <p><b>{size(unseen[h.trump])}</b> trump you haven’t seen.</p>}
      {voids.length > 0 && (
        <ul className="plain">
          {voids.map((v) => (
            <li key={`${v.seat}${v.suit}`}>{names[v.seat]} has no <SuitIcon suit={v.suit} /> {SUIT_NAMES[v.suit]}.</li>
          ))}
        </ul>
      )}
      <h3>Trump</h3>
      <p>
        {h.trump === null
          ? `${names[h.picker]} ${h.picker === 0 ? 'pick' : 'picks'} this hand.`
          : `${names[h.picker]} picked ${SUIT_NAMES[h.trump]}.`}{' '}
        {names[h.dealer]} dealt. Play goes to the right.
      </p>
    </div>
  );
}
