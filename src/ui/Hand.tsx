/** The player's own cards, face up. */
import { has, isTrump, JOKER, printedSuit, sortForDisplay, type Card, type CardSet } from '../engine/cards';
import { pickedUp, type HandState } from '../engine/hand';
import { YOU } from '../app/game';
import { CardFace } from './Cards';

/** Props of {@link Hand}. */
interface HandProps {
  hand: HandState;
  /** Cards that can be tapped. */
  legal?: CardSet;
  /** Grey out the cards that can't be tapped. */
  dimIllegal?: boolean;
  /** Card to mark as chosen. */
  selected?: Card | null;
  /** Called with the tapped card. Without it the cards aren't buttons. */
  onChoose?: (card: Card) => void;
}

/**
 * The player's hand, sorted with trump first. While they choose what to bury
 * as dealer, the card they picked up stands apart at the end, marked "new".
 */
export function Hand({ hand: h, legal = 0, dimIllegal = false, selected = null, onChoose }: HandProps) {
  const fresh = h.turn === YOU ? pickedUp(h) : null;
  const sorted = sortForDisplay(h.hands[YOU], h.trump);
  const cards = fresh === null ? sorted : [...sorted.filter((c) => c !== fresh), fresh];
  const tagFor = (c: Card): string | undefined => {
    if (c === fresh) return 'new';
    // Trump that doesn't look it: the left bower and the joker.
    return h.trump !== null && isTrump(c, h.trump) && (c === JOKER || printedSuit(c) !== h.trump) ? 'trump' : undefined;
  };
  return (
    <div className={`hand n${cards.length}`}>
      {cards.map((c) => (
        <CardFace
          key={c}
          card={c}
          className={c === fresh ? 'new' : ''}
          tag={tagFor(c)}
          selected={selected === c}
          dim={dimIllegal && !has(legal, c)}
          disabled={!has(legal, c)}
          onClick={onChoose && (() => onChoose(c))}
        />
      ))}
    </div>
  );
}
