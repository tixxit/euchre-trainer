/**
 * Puts an analysis into words: what to do, why, and what is wrong or right
 * with the alternatives. Reasons come from the cards the player can see; the
 * numbers come from the simulations.
 */
import {
  ACE,
  bit,
  cardLabel,
  cardPower,
  count,
  effectiveSuit,
  isTrump,
  JACK,
  JOKER,
  KING,
  makeCard,
  printedSuit,
  rankOf,
  sameColor,
  SUIT_GLYPHS,
  SUIT_NAMES,
  SUITS,
  suitSet,
  toCards,
  type Card,
  type CardSet,
  type Suit,
} from '../engine/cards';
import type { Scores } from '../engine/game';
import {
  activeSeats,
  isSitting,
  partnerOf,
  positionOf,
  teamOf,
  trickSize,
  winningIndex,
  type Action,
  type HandState,
} from '../engine/hand';
import type { Analysis, OptionResult } from './analyze';
import { customaryDiscard } from './bidding';
import { gradeOption, type Grade } from './grade';
import { isBoss, unseenBy } from './policy';

/** One option as shown to the player. */
export interface OptionNote {
  option: OptionResult;
  label: string;
  grade: Grade;
  /** Why this option is good, or what it gives up. */
  note: string;
}

/** Advice for one decision. */
export interface Advice {
  /** Short instruction, such as "Order it up". */
  headline: string;
  /** How clear-cut the choice is. */
  verdict: 'clear' | 'close' | 'open';
  /** Sentence describing how clear-cut it is. */
  summary: string;
  /** Reasons for the best option, most important first. */
  reasons: string[];
  /** Every option, best first. */
  options: OptionNote[];
}

/** Button-style label for an action. */
export function actionLabel(h: HandState, a: Action): string {
  switch (a.type) {
    case 'pass':
      return 'Pass';
    case 'order': {
      const verb = h.turn === h.dealer ? 'Pick it up' : 'Order it up';
      return a.alone ? `${verb}, alone` : verb;
    }
    case 'call':
      return `Call ${SUIT_NAMES[a.suit]}${a.alone ? ' alone' : ''}`;
    case 'discard':
      return `Bury ${cardLabel(a.card)}`;
    case 'defend':
      return a.alone ? 'Defend alone' : 'Defend together';
    case 'play':
      return `${trickSize(h) === 0 ? 'Lead' : 'Play'} ${cardLabel(a.card)}`;
  }
}

/** Percentage without decimals. */
export function percent(p: number): string {
  return `${Math.round(p * 100)}%`;
}

/** Signed points with two decimals, using a true minus sign. */
export function signed(points: number): string {
  const text = Math.abs(points).toFixed(2);
  if (text === '0.00') return '0.00';
  return (points < 0 ? '−' : '+') + text;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function list(items: string[], joiner = 'and'): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${joiner} ${items[items.length - 1]}`;
}

const isCall = (a: Action): a is Extract<Action, { type: 'order' | 'call' }> => a.type === 'order' || a.type === 'call';

/** Describes a hand's strength for a trump suit, such as "3 trump with the right bower, and an outside ace". */
export function describeHand(cards: CardSet, trump: Suit): string {
  const trumps = cards & suitSet(trump, trump);
  const n = count(trumps);
  const tops: string[] = [];
  if (cards & bit(JOKER)) tops.push('the joker');
  if (cards & bit(makeCard(trump, JACK))) tops.push('the right bower');
  if (cards & bit(makeCard(sameColor(trump), JACK))) tops.push('the left bower');
  if (tops.length === 0 && cards & bit(makeCard(trump, ACE))) tops.push('the ace');
  const parts = [n === 0 ? 'no trump' : `${n} trump${tops.length > 0 ? ` with ${list(tops)}` : ''}`];
  const side = SUITS.filter((s) => s !== trump);
  const aces = side.filter((s) => cards & bit(makeCard(s, ACE))).length;
  if (aces > 0) parts.push(aces === 1 ? 'an outside ace' : `${aces} outside aces`);
  const voids = side.filter((s) => (cards & suitSet(s, trump)) === 0);
  if (n > 0 && voids.length > 0) parts.push(`no ${list(voids.map((s) => SUIT_NAMES[s]), 'or')}`);
  return list(parts);
}

/** The five cards the player would play with after a call. */
function handAfterCall(h: HandState, suit: Suit): CardSet {
  const hand = h.hands[h.turn];
  if (h.phase !== 'bid1' || h.turn !== h.dealer) return hand;
  const six = hand | bit(h.deal.upcard);
  return six & ~bit(customaryDiscard(six, suit));
}

function findOption(a: Analysis, test: (x: Action) => boolean): OptionResult | undefined {
  return a.options.find((o) => test(o.action));
}

/** Works out everything the advice panel shows for the seat to act. */
export function explain(h: HandState, scores: Scores, analysis: Analysis): Advice {
  const best = analysis.options[0];
  const rest = analysis.options.slice(1);
  const nearBest = rest.filter((o) => gradeOption(o) === 'best' || gradeOption(o) === 'fine');
  const next = rest[0];
  let verdict: Advice['verdict'];
  let summary: string;
  if (!next) {
    verdict = 'clear';
    summary = 'There is only one legal choice.';
  } else if (nearBest.length === 0) {
    verdict = 'clear';
    summary = `Clear choice: the next best costs about ${next.cost.toFixed(2)} points a hand.`;
  } else if (nearBest.length === rest.length) {
    verdict = 'open';
    summary = 'It hardly matters: every option comes out about the same.';
  } else {
    verdict = 'close';
    const close = nearBest.slice(0, 2);
    const names = close.map((o) => actionLabel(h, o.action)).join(' and ');
    const gap = Math.max(...close.map((o) => o.cost), 0.01).toFixed(2);
    summary = `Close call. Nearly as good, within ${gap} points: ${names}.`;
  }

  const reasons = h.phase === 'bid1' || h.phase === 'bid2' ? bidReasons(h, scores, analysis) : cardReasons(h, best);
  if (h.phase === 'play' || h.phase === 'defend') reasons.push(oddsLine(h, best));

  return {
    headline: actionLabel(h, best.action),
    verdict,
    summary,
    reasons,
    options: analysis.options.map((option, i) => ({
      option,
      label: actionLabel(h, option.action),
      grade: gradeOption(option),
      note: i === 0 ? reasons[0] ?? '' : contrast(h, best, option),
    })),
  };
}

function bidReasons(h: HandState, scores: Scores, analysis: Analysis): string[] {
  const seat = h.turn;
  const best = analysis.options[0];
  const pass = findOption(analysis, (a) => a.type === 'pass');
  const reasons: string[] = [];
  const position = positionOf(seat, h.dealer);
  const up = h.deal.upcard;
  const upName = cardLabel(up);

  if (isCall(best.action)) {
    const suit = best.action.type === 'call' ? best.action.suit : h.deal.upSuit;
    const alone = best.action.alone;
    reasons.push(`You would have ${describeHand(handAfterCall(h, suit), suit)}.`);
    reasons.push(
      `It scores ${percent(best.scores)} of the time and is euchred ${percent(best.euchre)}, for ${signed(best.points)} points a hand${pass ? ` against ${signed(pass.points)} for passing` : ''}.`,
    );
    const twin = findOption(analysis, (a) => isCall(a) && a.alone !== alone && (a.type === 'order' || a.suit === suit));
    if (alone) {
      reasons.push(
        `Alone, you sweep all five ${percent(best.march)} of the time, and a lone sweep pays 4 instead of 2${twin ? `. With partner it averages ${signed(twin.points)}` : ''}.`,
      );
    } else if (twin && twin.cost < 0.5) {
      reasons.push(`Going alone is tempting, but it sweeps only ${percent(twin.march)} of the time.`);
    }
    if (h.phase === 'bid1' && !alone) {
      if (seat === partnerOf(h.dealer)) reasons.push(`The ${upName} goes to your partner, which adds a trump to your side.`);
      else if (seat !== h.dealer) reasons.push(`It does give the dealer the ${upName}, but your hand is good enough to absorb that.`);
    }
    if (h.phase === 'bid2') reasons.push(...secondRoundLore(h, suit, position));
    if (!pass) reasons.push('You are stuck: as dealer you have to name something, so this is the least bad suit.');
  } else {
    const call = analysis.options.find((o) => isCall(o.action))!;
    const action = call.action as Extract<Action, { type: 'order' | 'call' }>;
    const suit = action.type === 'call' ? action.suit : h.deal.upSuit;
    reasons.push(
      `${h.phase === 'bid1' ? 'For this suit' : `Your best suit is ${SUIT_NAMES[suit]}, and there`} you have ${describeHand(handAfterCall(h, suit), suit)}, which is not enough.`,
    );
    reasons.push(
      `Calling would be euchred ${percent(call.euchre)} of the time and average ${signed(call.points)} points, against ${signed(best.points)} for passing.`,
    );
    if (h.phase === 'bid1' && seat !== h.dealer) {
      if (seat !== partnerOf(h.dealer)) reasons.push(`Ordering would also hand the ${upName} to an opponent.`);
      else reasons.push('If your partner likes the suit, they can still pick it up themselves.');
    }
    if (best.euchre > 0.2 && best.weCall < 0.5) {
      reasons.push(`Your cards may do better on defence: whoever calls is euchred ${percent(best.euchre)} of the time.`);
    }
  }

  const byPoints = analysis.options.reduce((a, b) => (b.points > a.points ? b : a));
  if (byPoints !== best && byPoints.points - best.points > 0.04) {
    const us = scores[teamOf(seat)];
    const them = scores[1 - teamOf(seat)];
    reasons.push(
      `The score matters here: at ${us}–${them}, “${actionLabel(h, byPoints.action)}” averages more points, but this wins more games (${percent(best.winChance)} against ${percent(byPoints.winChance)}).`,
    );
  }
  return reasons;
}

/** The classic positional advice for second-round calls. */
function secondRoundLore(h: HandState, suit: Suit, position: number): string[] {
  const next = suit === sameColor(h.deal.upSuit);
  const down = SUIT_NAMES[h.deal.upSuit];
  if (position === 0 && next) {
    return [`This is “next”: the dealer’s side turned down ${down}, so they probably lack its same-coloured bowers too.`];
  }
  if (position === 1 && !next) {
    return [`Your partner turned down ${down}, so is probably short of that colour. Crossing to the other colour suits this seat.`];
  }
  return [];
}

/** The word for how a player relates to whoever called. */
function role(h: HandState): 'maker' | 'partner' | 'defender' {
  if (h.maker === h.turn) return 'maker';
  return h.maker === partnerOf(h.turn) ? 'partner' : 'defender';
}

function oddsLine(h: HandState, o: OptionResult): string {
  if (role(h) === 'defender') {
    return `Your side euchres them ${percent(o.euchre)} of the time from here, and they sweep ${percent(o.march)}.`;
  }
  return `Your side makes it ${percent(1 - o.euchre)} of the time from here, and sweeps ${percent(o.march)}.`;
}

function trumpLeft(h: HandState): number {
  return count(unseenBy(h, h.turn) & suitSet(h.trump!, h.trump!));
}

/** Reasons for playing, leading or burying a particular card. */
function cardReasons(h: HandState, o: OptionResult): string[] {
  const a = o.action;
  if (a.type === 'defend') {
    return [
      a.alone
        ? `You have ${describeHand(h.hands[h.turn], h.trump!)}. A euchre pays 4 instead of 2 without your partner.`
        : 'Two hands stop a loner more often than one, and that is worth more than the bonus.',
    ];
  }
  if (a.type === 'discard') return discardReasons(h, a.card);
  if (a.type !== 'play') return [];
  return trickSize(h) === 0 ? leadReasons(h, a.card) : followReasons(h, a.card);
}

function discardReasons(h: HandState, card: Card): string[] {
  const trump = h.trump!;
  const kept = h.hands[h.turn] & ~bit(card);
  const out: string[] = [];
  if (isTrump(card, trump)) return ['You have nothing but trump, so the smallest goes.'];
  const suit = effectiveSuit(card, trump);
  if ((kept & suitSet(suit, trump)) === 0) {
    out.push(`Burying it leaves you with no ${SUIT_NAMES[suit]}, so you can trump the first ${SUIT_NAMES[suit].slice(0, -1)} led.`);
  } else {
    out.push('It is the card least likely to take a trick.');
  }
  out.push(`You keep ${describeHand(kept, trump)}.`);
  return out;
}

function leadReasons(h: HandState, card: Card): string[] {
  const trump = h.trump!;
  const hand = h.hands[h.turn];
  const unseen = unseenBy(h, h.turn);
  const boss = isBoss(card, unseen, trump);
  const r = role(h);
  const label = cardLabel(card);
  const out: string[] = [];
  if (isTrump(card, trump)) {
    const left = trumpLeft(h);
    if (left === 0) return [`No other trump is left, so ${label} is a sure trick.`];
    const others = `${plural(left, 'trump')} ${left === 1 ? 'is' : 'are'} still unseen`;
    if (r === 'maker') {
      out.push(
        boss
          ? `It cannot be beaten, and it pulls the defenders’ trump (${others}) before they can use it on your other winners.`
          : `It makes the defenders spend their high trump (${others}) while you keep yours.`,
      );
    } else if (r === 'partner') {
      out.push(`Your partner called, so leading trump helps: it strips the defenders (${others}) and lets partner’s side cards win.`);
    } else {
      out.push(
        boss
          ? `It cannot be beaten, and it takes trump away from the callers (${others}).`
          : `Making the callers use their trump now leaves them short later (${others}).`,
      );
    }
    return out;
  }
  const suit = effectiveSuit(card, trump);
  const outThere = count(unseen & suitSet(suit, trump));
  if (boss) {
    out.push(
      outThere > 0
        ? `It is the highest ${SUIT_NAMES[suit].slice(0, -1)} left, with ${plural(outThere, 'other')} unseen, so there is a fair chance everyone follows.`
        : `It is the last ${SUIT_NAMES[suit].slice(0, -1)}, so only a trump can beat it.`,
    );
  } else if (count(hand & suitSet(suit, trump)) === 1 && count(hand & suitSet(trump, trump)) > 0) {
    out.push(`It is your only ${SUIT_NAMES[suit].slice(0, -1)}. Once it is gone you can trump that suit.`);
  } else {
    out.push('You have no sure winner to lead, and this gives up the least.');
  }
  if (r === 'defender' && count(hand & suitSet(trump, trump)) > 0) {
    out.push('Holding your trump back keeps it for when it can do damage.');
  }
  return out;
}

function followReasons(h: HandState, card: Card): string[] {
  const trump = h.trump!;
  const hand = h.hands[h.turn];
  const at = winningIndex(h);
  const current = h.plays[at];
  const partnerWinning = teamOf(h.playSeats[at]) === teamOf(h.turn);
  const last = trickSize(h) === activeSeats(h) - 1;
  const takes = winsNow(h, card);
  const led = effectiveSuit(h.plays[h.trickStart], trump);
  const label = cardLabel(card);
  const unseen = unseenBy(h, h.turn);

  if (partnerWinning && !takes) {
    const safe = last || isBoss(current, unseen, trump);
    return [
      `Your partner is winning with ${cardLabel(current)}${safe ? '' : ', and may well hold on'}, so there is no need to spend anything.`,
      ...sluffReason(h, card, led),
    ];
  }
  if (partnerWinning) {
    return [
      last
        ? 'Taking over from your partner puts you on lead, which is worth more here than the card.'
        : `Your partner’s ${cardLabel(current)} may not hold up with a player still to come. ${label} makes the trick safer.`,
    ];
  }
  if (takes) {
    const legalWinners = toCards(hand).filter((c) => isLegalFollow(h, c) && winsNow(h, c));
    const cheapest = legalWinners.every((c) => cardPower(c, trump) >= cardPower(card, trump));
    if (last) return [cheapest ? 'You play last, and this is the cheapest card that wins.' : 'It wins the trick, and leaves you better placed than winning with a smaller one.'];
    if (isTrump(card, trump) && led !== trump) {
      return [
        `You have no ${SUIT_NAMES[led]}, so you can trump in and take the trick${cheapest ? ' with a small one' : ''}.`,
        ...(cheapest ? [] : ['Going higher guards against being overtrumped.']),
      ];
    }
    return [
      isBoss(card, unseen, trump)
        ? `Nothing left in that suit beats ${label}${led === trump ? '' : ', so only a trump can stop it'}.`
        : `It beats ${cardLabel(current)}, and makes the next player find something better.`,
    ];
  }
  const couldWin = toCards(hand).some((c) => isLegalFollow(h, c) && winsNow(h, c));
  if (couldWin) {
    const partnerNext = !last && !isSitting(h, partnerOf(h.turn)) && trickSize(h) === 1;
    return [
      partnerNext
        ? 'Your partner has yet to play and may win this anyway. Your stronger cards are worth more later.'
        : 'Winning this would cost a card that does more for you later.',
      ...sluffReason(h, card, led),
    ];
  }
  return [`You cannot beat ${cardLabel(current)}, so let go of the least useful card.`, ...sluffReason(h, card, led)];
}

/** Why a losing card is the right one to let go. */
function sluffReason(h: HandState, card: Card, led: Suit): string[] {
  const trump = h.trump!;
  const suit = effectiveSuit(card, trump);
  if (suit === led || suit === trump) return [];
  const kept = h.hands[h.turn] & ~bit(card);
  if ((kept & suitSet(suit, trump)) === 0 && (kept & suitSet(trump, trump)) !== 0) {
    return [`Throwing it leaves you with no ${SUIT_NAMES[suit]}, so you can trump that suit later.`];
  }
  return [];
}

function isLegalFollow(h: HandState, card: Card): boolean {
  const trump = h.trump!;
  const led = suitSet(effectiveSuit(h.plays[h.trickStart], trump), trump);
  const follow = h.hands[h.turn] & led;
  return follow === 0 || (follow & bit(card)) !== 0;
}

/** Whether a card would be winning the trick once played. */
function winsNow(h: HandState, card: Card): boolean {
  const trump = h.trump!;
  const current = h.plays[winningIndex(h)];
  if (effectiveSuit(card, trump) === effectiveSuit(current, trump)) return cardPower(card, trump) > cardPower(current, trump);
  return isTrump(card, trump);
}

/** What an inferior option gives up compared with the best one. */
function contrast(h: HandState, best: OptionResult, o: OptionResult): string {
  const grade = gradeOption(o);
  if (grade === 'best') return 'Just as good, as far as the simulations can tell.';
  const parts: string[] = [];
  const a = o.action;
  const b = best.action;

  if (a.type === 'play' && b.type === 'play') {
    const specific = cardMistake(h, a.card, b.card);
    if (specific) parts.push(specific);
  } else if (a.type === 'pass') {
    parts.push('Gives up a hand that is worth calling.');
  } else if (isCall(a) && b.type === 'pass') {
    parts.push(`Too thin: it is euchred ${percent(o.euchre)} of the time.`);
  } else if (isCall(a) && isCall(b)) {
    if (a.alone && !b.alone) parts.push(`Alone you sweep only ${percent(o.march)} of the time, and are euchred ${percent(o.euchre)}.`);
    else if (!a.alone && b.alone && (a.type === 'order' || (b.type === 'call' && a.suit === b.suit))) parts.push('Leaves points behind: this hand is strong enough to go alone.');
    else if (a.type === 'call') parts.push(`A weaker suit for you: ${describeHand(h.hands[h.turn], a.suit)}.`);
  } else if (a.type === 'discard') {
    parts.push(isTrump(a.card, h.trump!) ? 'Throws away a trump.' : rankOf(a.card) === ACE ? 'Throws away an ace that may well take a trick.' : discardNote(h, a.card, b));
  } else if (a.type === 'defend') {
    parts.push(a.alone ? 'Too risky without your partner’s cards.' : 'Misses the chance of a 4-point euchre.');
  }

  if (h.phase === 'play') {
    const mine = role(h) === 'defender';
    const lost = mine ? best.euchre - o.euchre : o.euchre - best.euchre;
    const sweep = mine ? o.march - best.march : best.march - o.march;
    if (lost >= 0.02) parts.push(mine ? `You euchre them ${percent(lost)} less often.` : `You get euchred ${percent(lost)} more often.`);
    else if (sweep >= 0.02) parts.push(mine ? `They sweep ${percent(sweep)} more often.` : `You sweep ${percent(sweep)} less often.`);
  }
  if (parts.length === 0) parts.push(grade === 'fine' ? 'Nearly as good.' : 'Comes out behind in the simulations.');
  return parts.join(' ');
}

/** Whether burying a card leaves its suit empty while trumps remain to use the void. */
function makesVoid(h: HandState, card: Card): boolean {
  const trump = h.trump!;
  const suit = effectiveSuit(card, trump);
  const kept = h.hands[h.turn] & ~bit(card);
  return suit !== trump && (kept & suitSet(suit, trump)) === 0 && (kept & suitSet(trump, trump)) !== 0;
}

function discardNote(h: HandState, card: Card, best: Action): string {
  const better = best.type === 'discard' ? best.card : card;
  if (makesVoid(h, better) && !makesVoid(h, card)) {
    return `Leaves you stuck with ${cardLabel(better)}, a likely loser, instead of a void.`;
  }
  if (cardPower(card, h.trump!) > cardPower(better, h.trump!)) return 'Buries a better card than you need to.';
  return 'The card you would keep instead is less use.';
}

/** Names a recognisable error in playing `card` when `better` was right. */
function cardMistake(h: HandState, card: Card, better: Card): string | null {
  const trump = h.trump!;
  const hand = h.hands[h.turn];
  const lead = trickSize(h) === 0;
  const power = cardPower(card, trump);
  if (lead) {
    if (isTrump(card, trump) && !isTrump(better, trump)) {
      return role(h) === 'defender' ? 'Spends a trump you could use to stop them later.' : 'Uses up trump you need for later tricks.';
    }
    if (!isTrump(card, trump) && isTrump(better, trump)) {
      return trumpLeft(h) > 0 ? 'Leaves trump out there to beat your side cards.' : 'Gives up the lead while you still hold a sure trick.';
    }
    if (!isTrump(card, trump) && !isBoss(card, unseenBy(h, h.turn), trump) && isBoss(better, unseenBy(h, h.turn), trump)) {
      return 'Leads a card that can be beaten when you have one that is high.';
    }
    if (isTrump(card, trump) && isTrump(better, trump)) {
      return power < cardPower(better, trump) ? 'A smaller trump can lose the trick.' : 'Spends a bigger trump than you need to.';
    }
    return null;
  }
  const at = winningIndex(h);
  const partnerWinning = teamOf(h.playSeats[at]) === teamOf(h.turn);
  const takes = winsNow(h, card);
  const betterTakes = winsNow(h, better);
  if (partnerWinning && takes && !betterTakes) {
    return isTrump(card, trump) && !isTrump(better, trump)
      ? 'Trumps a trick your partner was already winning.'
      : 'Beats your partner’s card for no gain.';
  }
  if (!takes && betterTakes) return 'Passes up a trick you could take.';
  if (takes && !betterTakes) return 'Wins the trick, but spends a card you need later.';
  if (takes && betterTakes) return power > cardPower(better, trump) ? 'Wins with more than you need.' : 'Wins for now, but is easier to beat.';
  if (isTrump(card, trump) && !isTrump(better, trump)) return 'Wastes a trump on a trick you are not winning.';
  if (power === ACE && cardPower(better, trump) < ACE) return 'Throws away an ace.';
  const suit = printedSuit(card);
  if (power === KING && count(hand & suitSet(suit, trump)) > 1) return 'Gives up a card that could win later.';
  return null;
}

/** Label for a suit with its glyph, such as "♠ spades". */
export function suitLabel(suit: Suit): string {
  return `${SUIT_GLYPHS[suit]} ${SUIT_NAMES[suit]}`;
}
