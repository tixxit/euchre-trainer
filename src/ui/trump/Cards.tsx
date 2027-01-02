/** Drawing cards of the full deck, and hands of up to thirteen. */
import { SUIT_NAMES, type Suit } from '../../engine/cards';
import { cardName, displaySuits, handSize, has, RANK_LABELS, rankOf, sortForDisplay, suitOf, type Card, type Holding } from '../../trump/cards';
import { SuitedCard, SuitIcon, type CardOptions } from '../Cards';

/** A face-up card of the full deck. */
export function TrumpCard({ card, ...rest }: CardOptions & { card: Card }) {
  return <SuitedCard name={cardName(card)} rank={RANK_LABELS[rankOf(card)]} suit={suitOf(card)} {...rest} />;
}

/** Most cards shown in one row on a phone. */
const ROW = 7;

/** Props of {@link TrumpHand}. */
interface TrumpHandProps {
  cards: Holding;
  trump: Suit | null;
  /** Cards that can be tapped. */
  legal?: Holding;
  /** Grey out the cards that can't be tapped. */
  dimIllegal?: boolean;
  /** Card to mark as chosen. */
  selected?: Card | null;
  /** Called with the tapped card. Without it the cards aren't buttons. */
  onChoose?: (card: Card) => void;
}

/** The player's hand with trump first. Phones show more than seven cards as two rows, so that each is easy to tap. */
export function TrumpHand({ cards, trump, legal, dimIllegal = false, selected = null, onChoose }: TrumpHandProps) {
  const sorted = sortForDisplay(cards, trump);
  const split = sorted.length > ROW ? Math.ceil(sorted.length / 2) : sorted.length;
  const canPlay = (c: Card): boolean => legal !== undefined && has(legal, c);
  return (
    <div className="hand full-deck">
      {[sorted.slice(0, split), sorted.slice(split)].map((row, i) => (
        <div key={i} className="hand-row">
          {row.map((c) => (
            <TrumpCard
              key={c}
              card={c}
              selected={selected === c}
              dim={dimIllegal && !canPlay(c)}
              disabled={!canPlay(c)}
              onClick={onChoose && (() => onChoose(c))}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** A hand as text, one line per suit, as in a newspaper bridge column. */
export function HandDiagram({ cards, trump }: { cards: Holding; trump: Suit | null }) {
  return (
    <div className="hand-diagram" aria-label={`${handSize(cards)} cards`}>
      {displaySuits(trump).map((s) => {
        const one: Holding = [0, 0, 0, 0];
        one[s] = cards[s];
        const ranks = sortForDisplay(one, null).map((c) => RANK_LABELS[rankOf(c)]);
        return (
          <span key={s} aria-label={`${SUIT_NAMES[s]}: ${ranks.join(' ') || 'none'}`}>
            <SuitIcon suit={s} /> {ranks.join(' ') || '–'}
          </span>
        );
      })}
    </div>
  );
}
