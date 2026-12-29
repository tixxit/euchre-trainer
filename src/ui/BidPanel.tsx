/** Buttons for every phase in which the player chooses something other than a card. */
import { useState } from 'react';
import { SUIT_NAMES, SUITS } from '../engine/cards';
import { isLegal, partnerOf, type Action, type HandState } from '../engine/hand';
import { SuitIcon } from './Cards';

/** Props of {@link BidPanel}. */
interface BidPanelProps {
  hand: HandState;
  /** Display names by seat. */
  names: string[];
  onAction: (action: Action) => void;
}

/** Bidding, lone-defence and discard prompts for the seat to act. */
export function BidPanel({ hand: h, names, onAction }: BidPanelProps) {
  const [alone, setAlone] = useState(false);
  if (h.phase === 'discard') {
    return (
      <div className="bid-panel">
        <p className="called">
          {names[h.maker!]} called <SuitIcon suit={h.trump!} /> {SUIT_NAMES[h.trump!]}{h.alone ? ', alone' : ''}
        </p>
        <p className="prompt">Choose a card to bury.</p>
      </div>
    );
  }
  if (h.phase === 'defend') {
    return (
      <div className="bid-panel">
        <p className="prompt">They are going alone. Defend on your own for 4 points?</p>
        <div className="bid-row">
          <button type="button" className="btn" onClick={() => onAction({ type: 'defend', alone: false })}>With partner</button>
          <button type="button" className="btn" onClick={() => onAction({ type: 'defend', alone: true })}>Defend alone</button>
        </div>
      </div>
    );
  }
  if (h.phase === 'bid1') {
    const mustGoAlone = !isLegal(h, { type: 'order', alone: false });
    const lone = alone || mustGoAlone;
    const verb = h.turn === h.dealer ? 'Pick it up' : 'Order it up';
    return (
      <div className="bid-panel">
        <div className="bid-row">
          <button type="button" className="btn" onClick={() => onAction({ type: 'pass' })}>Pass</button>
          <button type="button" className="btn" onClick={() => onAction({ type: 'order', alone: lone })}>
            {verb}{lone ? ', alone' : ''}
          </button>
        </div>
        <AloneToggle on={lone} locked={mustGoAlone} onChange={setAlone} />
        {mustGoAlone && h.dealer === partnerOf(h.turn) && <p className="hint-line">Canadian rule: ordering up your partner means going alone.</p>}
      </div>
    );
  }
  const canPass = isLegal(h, { type: 'pass' });
  return (
    <div className="bid-panel">
      {!canPass && <p className="prompt">You’re stuck. Name a suit.</p>}
      <div className="bid-row">
        {canPass && <button type="button" className="btn" onClick={() => onAction({ type: 'pass' })}>Pass</button>}
        {SUITS.filter((s) => s !== h.deal.upSuit).map((suit) => (
          <button key={suit} type="button" className="btn suit-btn" aria-label={`Call ${SUIT_NAMES[suit]}${alone ? ' alone' : ''}`} onClick={() => onAction({ type: 'call', suit, alone })}>
            <SuitIcon suit={suit} />
          </button>
        ))}
      </div>
      <AloneToggle on={alone} onChange={setAlone} />
    </div>
  );
}

function AloneToggle({ on, locked, onChange }: { on: boolean; locked?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={on} disabled={locked} onChange={(e) => onChange(e.target.checked)} />
      <span>Go alone</span>
    </label>
  );
}
