import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/app/storage';
import { cardName, parseCard } from '../src/engine/cards';
import { applyAction, type HandState } from '../src/engine/hand';
import { BASELINE_RULES, DEFAULT_RULES, type Rules } from '../src/engine/rules';
import { BidPanel } from '../src/ui/BidPanel';
import { Guide } from '../src/ui/Guide';
import { Hand } from '../src/ui/Hand';
import { Home } from '../src/ui/Home';
import { RulesPicker } from '../src/ui/RulesPicker';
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

describe('choosing house rules', () => {
  const render = (rules: Rules): string => renderToStaticMarkup(<RulesPicker rules={rules} onChange={() => undefined} />);
  /** Each rule set shown, as [selected, name, summary]. */
  const choices = (html: string): string[][] =>
    [...html.matchAll(/class="choice" aria-pressed="(\w+)"><b>([^<]+)<\/b><small>([^<]+)</g)].map((m) => m.slice(1));

  it('summarizes every rule set, not only the selected one', () => {
    expect(choices(render(DEFAULT_RULES))).toEqual([
      ['true', 'Canadian', 'Play to 10 with stick the dealer, and you must play alone if you order up your partner.'],
      ['false', 'Stick the dealer', 'Play to 10, and the dealer must name trump if everyone passes twice.'],
      ['false', 'Classic', 'Play to 10, and the hand is thrown in and redealt if everyone passes twice.'],
      ['false', 'British', 'Play to 11, with a joker (the Benny) added as the highest trump.'],
    ]);
  });

  it('selects no rule set and says so when the rules are a custom mix', () => {
    const html = render({ ...DEFAULT_RULES, target: 7 });
    expect(choices(html).map(([selected]) => selected)).toEqual(['false', 'false', 'false', 'false']);
    expect(html).toContain('You’re using your own mix of rules.');
    expect(render(DEFAULT_RULES)).not.toContain('own mix');
  });
});

describe('setting up a game', () => {
  it('asks about coaching before house rules', () => {
    const ignore = (): void => undefined;
    const html = renderToStaticMarkup(<Home settings={DEFAULT_SETTINGS} game={null} onStart={ignore} onChange={ignore} onResume={ignore} />);
    expect([...html.matchAll(/<h2>([^<]+)</g)].map((m) => m[1])).toEqual(['Who’s at the table', 'Coaching', 'House rules']);
  });
});

describe('the guide', () => {
  const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  /** The lede, the first-round table row and the advice for the dealer's partner. */
  const partnerAdvice = (rules: Rules): string[] => {
    const html = renderToStaticMarkup(<Guide rules={rules} />);
    return [/<p class="lede">.*?<\/p>/, /<tr><th scope="row">Dealer’s partner.*?<\/tr>/, /<li><b>Dealer’s partner:.*?<\/li>/].map((r) => text(html.match(r)![0]));
  };

  it('tells the dealer’s partner when to go alone under Canadian rules', () => {
    expect(partnerAdvice(DEFAULT_RULES)).toEqual([
      'The figures here come from simulated hands with four sound players, under Canadian rules.',
      'Dealer’s partner, alone −0.96 pass +0.55 +0.53 pass +0.46 +1.71 pass +0.28',
      'Dealer’s partner: ordering up means going alone, and the upcard sits out with the dealer. With three trump, go if you have the right bower or an outside ace. With four, nearly always go. With two, nearly always pass.',
    ]);
  });

  it('counts on the dealer’s help under other rules', () => {
    expect(partnerAdvice(BASELINE_RULES)).toEqual([
      'The figures here come from simulated hands with four sound players, under stick-the-dealer rules.',
      'Dealer’s partner +0.62 pass +0.55 +1.14 pass +0.46 +1.49 pass +0.28',
      'Dealer’s partner: the upcard joins your side, so two good trump and an ace are often enough.',
    ]);
  });
});
