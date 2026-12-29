import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cardName, parseCard } from '../src/engine/cards';
import { applyAction, type HandState } from '../src/engine/hand';
import { BidPanel } from '../src/ui/BidPanel';
import { Hand } from '../src/ui/Hand';
import { dealOf, handAfter } from './helpers';

const NAMES = ['You', 'Lucky Lou', 'Grandma Dot', 'Aunt Bea'];

/** You deal, the ten of spades is turned up, and the first player orders it. */
function orderedUp(alone = false): HandState {
  const deal = dealOf(['JC AS 9H 10H 9D', '9S AH KH 9C 10C', 'JS KS AD KD QD', 'QS QC QH JH AC'], '10S');
  return handAfter(deal, 0, [{ type: 'order', alone }]);
}

/** Accessible names of the suit icons and cards inside `.card` elements, in order. */
function cardsIn(html: string): string[] {
  return [...html.matchAll(/class="card[^"]*"[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]);
}

const names = (...labels: string[]): string[] => labels.map((l) => cardName(parseCard(l)));

describe('the hand while burying', () => {
  it('puts the picked-up card last and marks only it as new', () => {
    const html = renderToStaticMarkup(<Hand hand={orderedUp()} />);
    expect(cardsIn(html)).toEqual(names('JC', 'AS', '10H', '9H', '9D', '10S'));
    expect([...html.matchAll(/card-tag">([^<]+)/g)].map((m) => m[1])).toEqual(['trump', 'new']);
  });

  it('sorts the card in with the other trump once a card is buried', () => {
    const h = orderedUp();
    applyAction(h, { type: 'discard', card: parseCard('9D') });
    const html = renderToStaticMarkup(<Hand hand={h} />);
    expect(cardsIn(html)).toEqual(names('JC', 'AS', '10S', '10H', '9H'));
    expect([...html.matchAll(/card-tag">([^<]+)/g)].map((m) => m[1])).toEqual(['trump']);
  });

  it.each([
    [false, 'Lucky Lou called  spadesChoose a card to bury.'],
    [true, 'Lucky Lou called  spades, aloneChoose a card to bury.'],
  ])('says who called what (alone: %s)', (alone, text) => {
    const html = renderToStaticMarkup(<BidPanel hand={orderedUp(alone)} names={NAMES} onAction={() => undefined} />);
    expect(html.replace(/<[^>]+>/g, '')).toBe(text);
  });
});
