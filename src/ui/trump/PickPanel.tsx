/** Buttons for naming trump. */
import { SUIT_NAMES, SUITS } from '../../engine/cards';
import { isLegal, type TrumpAction, type TrumpState } from '../../trump/hand';
import { SuitIcon } from '../Cards';

/** One button per suit, and one for a redeal when the rules and the cards allow it. */
export function PickPanel({ hand, onAction }: { hand: TrumpState; onAction: (action: TrumpAction) => void }) {
  return (
    <div className="bid-panel">
      <div className="bid-row">
        {SUITS.map((suit) => (
          <button key={suit} type="button" className="btn suit-btn" aria-label={`Pick ${SUIT_NAMES[suit]}`} onClick={() => onAction({ type: 'pick', suit })}>
            <SuitIcon suit={suit} />
          </button>
        ))}
      </div>
      {isLegal(hand, { type: 'redeal' }) && (
        <div className="bid-row">
          <button type="button" className="btn" onClick={() => onAction({ type: 'redeal' })}>Ask for a redeal</button>
        </div>
      )}
    </div>
  );
}
