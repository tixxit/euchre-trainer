import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/app/storage';
import { HEARTS } from '../src/engine/cards';
import { analyze } from '../src/trump/analyze';
import { parseHolding } from '../src/trump/cards';
import { applyAction, startHand } from '../src/trump/hand';
import { DEFAULT_TRUMP_RULES } from '../src/trump/rules';
import { Home } from '../src/ui/Home';
import { TrumpAdviceView } from '../src/ui/trump/Advice';
import { HandDiagram, TrumpHand } from '../src/ui/trump/Cards';
import { TrumpGuide } from '../src/ui/trump/Guide';
import { PickPanel } from '../src/ui/trump/PickPanel';
import { nextPickText, resultText } from '../src/ui/trump/Play';
import { TrickRace } from '../src/ui/trump/Table';
import { ONE_SUIT_EACH, play, trumpDeal, trumpHand } from './trump-helpers';

const NAMES = ['You', 'Lucky Lou', 'Grandma Dot', 'Aunt Bea'];
const DEAL = trumpDeal(['C:AKQ D:432 H:5432 S:432', 'C:432 D:AKQ H:876 S:8765', 'C:8765 D:765 H:AKQ S:JT9', 'C:JT9 D:JT98 H:JT9 S:AKQ']);
const ignore = (): void => undefined;
const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('choosing a game', () => {
  const home = (game: 'euchre' | 'trump'): string =>
    renderToStaticMarkup(<Home settings={{ ...DEFAULT_SETTINGS, game }} open={null} onStart={ignore} onChange={ignore} onResume={ignore} />);
  const pressed = (html: string): string[] => [...html.matchAll(/aria-pressed="true"><b>([^<]+)<\/b>/g)].map((m) => m[1]);

  it('marks the chosen game and shows its rules and characters', () => {
    expect(pressed(home('euchre'))).toEqual(['Euchre', 'Canadian']);
    expect(home('euchre')).toContain('Never met a hand he didn’t like.');
    expect(pressed(home('trump'))).toEqual(['Trump']);
    expect(home('trump')).toContain('Falls in love with an ace.');
    expect(home('trump')).toContain('Seven straight');
    expect(home('trump')).not.toContain('Stick the dealer');
  });
});

describe('the table', () => {
  it('splits a full hand into rows of seven and six, and keeps seven in one', () => {
    const rows = (cards: string): number[] => {
      const html = renderToStaticMarkup(<TrumpHand cards={parseHolding(cards)} trump={HEARTS} />);
      return html.split('class="hand-row"').slice(1).map((r) => (r.match(/class="card /g) ?? []).length);
    };
    expect(rows('S:AKQJT98765432')).toEqual([7, 6]);
    expect(rows('S:AKQJT98')).toEqual([7, 0]);
  });

  it('offers a redeal only when it is allowed', () => {
    const weak = trumpDeal(ONE_SUIT_EACH, { 3: 'S:65432' });
    const panel = (weakRedeal: boolean): string => text(renderToStaticMarkup(<PickPanel hand={startHand({ ...DEFAULT_TRUMP_RULES, weakRedeal }, 0, weak)} onAction={ignore} />));
    expect(panel(true)).toBe('Ask for a redeal');
    expect(panel(false)).toBe('');
  });

  it('reads out the tricks and trump', () => {
    const html = renderToStaticMarkup(<TrickRace hand={trumpHand(DEAL, 0, HEARTS, 'AS JS 5S 2S')} />);
    expect(html).toContain('aria-label="Tricks: you 0, them 1, hearts are trump"');
  });

  it('writes out a hand by suit', () => {
    expect(text(renderToStaticMarkup(<HandDiagram cards={parseHolding('S:A104 H:K')} trump={null} />))).toBe('A 10 4 K – –');
  });
});

describe('results', () => {
  const sweep = trumpDeal(ONE_SUIT_EACH);
  /** Each seat plays its own suit from the top, so whoever holds trump wins every trick. */
  const finished = (dealer: 0 | 2, suit: 0 | 3, rules = DEFAULT_TRUMP_RULES) => {
    const h = trumpHand(sweep, dealer, suit, '', rules);
    while (h.phase === 'play') applyAction(h, play('AKQJT98765432'[h.trickWinners.length] + 'CDHS'[h.turn]));
    return h;
  };

  it('say who picked, the tricks and the points', () => {
    const won = finished(0, 3);
    expect(resultText(won, NAMES)).toBe('Aunt Bea picked spades and won 7–0: 1 point to their side.');
    expect(nextPickText(won, NAMES)).toBe('Aunt Bea picks again.');
    const lost = finished(2, 0);
    expect(resultText(lost, NAMES)).toBe('Lucky Lou picked clubs and lost 0–7: 1 point to your side.');
    expect(nextPickText(lost, NAMES)).toBe('The deal moves to the right, so you pick next.');
    expect(resultText(finished(0, 3, { ...DEFAULT_TRUMP_RULES, allThirteen: true }), NAMES)).toBe('Aunt Bea picked spades and won 13–0, taking all thirteen: 3 points to their side.');
  });
});

describe('advice', () => {
  it('lists equal cards together and marks the player’s choice among them', () => {
    const h = trumpHand(DEAL, 0, HEARTS, 'JD 5D');
    const html = renderToStaticMarkup(<TrumpAdviceView hand={h} scores={[0, 0]} analysis={analyze(h, [0, 0], { layouts: 50 })} chosen={play('KD')} />);
    expect(text(html)).toContain('You chose Play Q , K or A');
    expect(html.match(/class="option-row"/g)).toHaveLength(1);
  });
});

describe('the guide', () => {
  it('mentions optional rules only when they are in use', () => {
    const guide = (rules = DEFAULT_TRUMP_RULES): string => text(renderToStaticMarkup(<TrumpGuide rules={rules} />));
    expect(guide()).not.toContain('Seven straight:');
    expect(guide({ ...DEFAULT_TRUMP_RULES, sevenStraight: true })).toContain('Seven straight: taking the first seven tricks without losing one scores 2.');
    expect(guide()).toContain('3 60% 68% 76%');
  });
});
