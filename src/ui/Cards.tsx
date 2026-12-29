/** Drawing cards, suits and small card labels. */
import type { ReactNode } from 'react';
import { cardName, isRed, JOKER, printedSuit, RANK_LABELS, rankOf, SUIT_NAMES, type Card, type Suit } from '../engine/cards';

const SUIT_PATHS = [
  'M12 2.6a4.5 4.5 0 0 0-3.7 7.1 4.6 4.6 0 1 0 2.6 7.5c-.2 1.8-.9 3.1-2.2 4.2h6.6c-1.3-1.1-2-2.4-2.2-4.2a4.6 4.6 0 1 0 2.6-7.5A4.5 4.5 0 0 0 12 2.6Z',
  'M12 2 19.6 12 12 22 4.4 12Z',
  'M12 21.2C6.2 16.4 2.6 13 2.6 8.8A4.9 4.9 0 0 1 7.5 3.8c1.9 0 3.5 1 4.5 2.7 1-1.7 2.6-2.7 4.5-2.7a4.9 4.9 0 0 1 4.9 5c0 4.2-3.6 7.6-9.4 12.400Z',
  'M12 2.400C9 6.4 3 9.6 3 14.100a4.2 4.2 0 0 0 7.7 2.400c-.1 2-.8 3.7-2.1 5h6.800c-1.3-1.3-2-3-2.1-5A4.2 4.2 0 0 0 21 14.100C21 9.6 15 6.4 12 2.400Z',
];

/** A suit symbol that scales with the surrounding text. */
export function SuitIcon({ suit }: { suit: Suit }) {
  return (
    <svg className={`suit ${isRed(suit) ? 'red' : 'black'}`} viewBox="0 0 24 24" role="img" aria-label={SUIT_NAMES[suit]}>
      <path d={SUIT_PATHS[suit]} />
    </svg>
  );
}

/** Props of {@link CardFace}. */
interface CardFaceProps {
  card: Card;
  /** Makes the card a button. */
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  /** Greyed out, but still readable. */
  dim?: boolean;
  /** Small marker under the index, such as "trump". */
  tag?: string;
  className?: string;
}

/** A face-up playing card; its size follows the `--cw` CSS variable. */
export function CardFace({ card, onClick, disabled, selected, dim, tag, className = '' }: CardFaceProps) {
  const joker = card === JOKER;
  const classes = ['card', joker ? 'joker' : isRed(printedSuit(card)) ? 'red' : 'black', className];
  if (selected) classes.push('selected');
  if (dim) classes.push('dim');
  const body = joker ? (
    <>
      <span className="index">★</span>
      <span className="pip joker-pip">Benny</span>
    </>
  ) : (
    <>
      <span className="index">
        {RANK_LABELS[rankOf(card)]}
        <SuitIcon suit={printedSuit(card)} />
      </span>
      <span className="pip">
        <SuitIcon suit={printedSuit(card)} />
      </span>
    </>
  );
  const mark = tag ? <span className="card-tag">{tag}</span> : null;
  if (!onClick) {
    return (
      <span className={classes.join(' ')} role="img" aria-label={cardName(card)}>
        {body}
        {mark}
      </span>
    );
  }
  return (
    <button type="button" className={classes.join(' ')} onClick={onClick} disabled={disabled} aria-label={cardName(card)} aria-pressed={selected}>
      {body}
      {mark}
    </button>
  );
}

/** A face-down card. */
export function CardBack() {
  return <span className="card back" aria-hidden="true" />;
}

/** Inline card label with a coloured suit, for running text. */
export function CardText({ card }: { card: Card }) {
  if (card === JOKER) return <b className="card-text">Joker</b>;
  return (
    <b className="card-text">
      {RANK_LABELS[rankOf(card)]}
      <SuitIcon suit={printedSuit(card)} />
    </b>
  );
}

const GLYPHS: Record<string, Suit> = { '♣': 0, '♦': 1, '♥': 2, '♠': 3 };

/** Text in which suit glyphs are replaced by coloured suit icons, each kept on the line of the rank before it. */
export function SuitText({ children }: { children: string }) {
  const parts: ReactNode[] = children
    .split(/(\w*[♣♦♥♠])/)
    .map((part, i) => {
      const suit = GLYPHS[part.at(-1) ?? ''];
      return suit === undefined ? part : <span key={i} className="card-text">{part.slice(0, -1)}<SuitIcon suit={suit} /></span>;
    });
  return <>{parts}</>;
}
