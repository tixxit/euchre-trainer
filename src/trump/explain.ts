/**
 * Puts an analysis of a Trump decision into words: what to do, why, and what
 * is wrong or right with the alternatives. Reasons come from the cards the
 * player can see; the numbers come from the simulations.
 */
import { SUIT_NAMES, SUITS, type Suit } from '../engine/cards';
import type { Grade } from '../ai/grade';
import { percent as rounded } from '../ai/explain';
import type { Scores } from '../engine/game';
import { equalCards, type TrumpAnalysis, type TrumpOption } from './analyze';
import { above, ACE, cardLabel, FULL_SUIT, has, highest, JACK, KING, lowest, QUEEN, rankOf, size, suitOf, toCards, type Card, type RankSet } from './cards';
import { gradeOption } from './grade';
import { partnerOf, playable, shownVoids, suitLed, teamOf, TRICKS_TO_WIN, trickSize, unseenBy, winningIndex, type Seat, type TrumpAction, type TrumpState } from './hand';
import { isBoss, takesLead } from './policy';

/** One choice as shown to the player. Cards that are sure to do the same job share one. */
export interface TrumpNote {
  option: TrumpOption;
  /** Every action this stands for. */
  actions: TrumpAction[];
  label: string;
  grade: Grade;
  /** Why this option is good, or what it gives up. */
  note: string;
}

/** Advice for one decision. */
export interface TrumpAdvice {
  /** Short instruction, such as "Pick spades". */
  headline: string;
  /** Sentence describing how clear-cut the choice is. */
  summary: string;
  /** Reasons for the best option, most important first. */
  reasons: string[];
  /** Every distinct option, best first. */
  options: TrumpNote[];
}

/** Percentage without decimals that never rounds a mere near-certainty up to 100% or down to 0%. */
export function percent(p: number): string {
  if (p > 0.995 && p < 1) return 'over 99%';
  if (p < 0.005 && p > 0) return 'under 1%';
  return rounded(p);
}

/** Button-style label for an action. */
export function actionLabel(h: TrumpState, a: TrumpAction): string {
  switch (a.type) {
    case 'pick':
      return `Pick ${SUIT_NAMES[a.suit]}`;
    case 'redeal':
      return 'Ask for a redeal';
    case 'play':
      return `${trickSize(h) === 0 ? 'Lead' : 'Play'} ${cardLabel(a.card)}`;
  }
}

/** A cost as a share of a hand, such as "4% of a hand". */
export function costText(cost: number): string {
  const p = cost * 100;
  return `${p < 0.95 ? 'under 1' : Math.round(p)}% of a hand`;
}

const HONOUR_NAMES: Record<number, string> = { [ACE]: 'ace', [KING]: 'king', [QUEEN]: 'queen', [JACK]: 'jack' };

const oneOf = (suit: Suit): string => SUIT_NAMES[suit].slice(0, -1);

function list(items: string[], joiner = 'and'): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${joiner} ${items[items.length - 1]}`;
}

/** Describes cards of one suit, such as "3 spades with the ace and king". */
export function describeSuit(ranks: RankSet, suit: Suit): string {
  const n = size(ranks);
  const honours: string[] = [];
  for (let r = ACE; r >= JACK; r--) if ((ranks >> r) & 1) honours.push(HONOUR_NAMES[r]);
  const name = n === 1 ? oneOf(suit) : SUIT_NAMES[suit];
  return `${n === 0 ? 'no' : n} ${name}${honours.length > 0 ? ` with the ${list(honours)}` : ''}`;
}

/** Works out everything the advice panel shows for the seat to act. */
export function explain(h: TrumpState, scores: Scores, analysis: TrumpAnalysis): TrumpAdvice {
  const grouped = groupOptions(h, analysis);
  const [best, ...rest] = grouped;
  const near = rest.filter((g) => ['best', 'fine'].includes(gradeOption(g.option)));
  let summary: string;
  if (rest.length === 0) summary = 'Your choices all come to the same thing.';
  else if (near.length === 0) summary = `Clear choice: the next best gives up about ${costText(rest[0].option.cost)}.`;
  else if (near.length === rest.length) summary = 'It hardly matters: every option comes out about the same.';
  else summary = `Close call. Nearly as good: ${list(near.slice(0, 2).map((g) => g.label))}.`;

  const reasons = reasonsFor(h, scores, analysis, best);
  return {
    headline: actionLabel(h, best.actions[0]),
    summary,
    reasons,
    options: grouped.map((g, i) => ({ ...g, grade: gradeOption(g.option), note: i === 0 ? reasons[0] : contrast(h, best.option, g.option) })),
  };
}

/** Options that are sure to come to the same thing, under one label. */
type Group = Pick<TrumpNote, 'option' | 'actions' | 'label'>;

function groupOptions(h: TrumpState, analysis: TrumpAnalysis): Group[] {
  if (h.phase !== 'play') return analysis.options.map((option) => ({ option, actions: [option.action], label: actionLabel(h, option.action) }));
  const verb = trickSize(h) === 0 ? 'Lead' : 'Play';
  const sets = equalCards(h);
  const groups: Group[] = [];
  for (const option of analysis.options) {
    if (option.action.type !== 'play') continue;
    const { card } = option.action;
    const cards = sets.find((set) => set.includes(card))!;
    // One entry per set, made when its lowest card comes up.
    if (cards[0] !== card) continue;
    const labels = cards.map(cardLabel);
    const text = labels.length <= 3 ? list(labels, 'or') : `any of ${labels[0]} to ${labels[labels.length - 1]}`;
    groups.push({ option, actions: cards.map((c) => ({ type: 'play', card: c })), label: `${verb} ${text}` });
  }
  return groups;
}

function reasonsFor(h: TrumpState, scores: Scores, analysis: TrumpAnalysis, best: Group): string[] {
  const action = best.option.action;
  const reasons =
    action.type === 'pick'
      ? pickReasons(h, analysis, action.suit)
      : action.type === 'redeal'
        ? redealReasons(analysis)
        : trickSize(h) === 0
          ? leadReasons(h, action.card)
          : followReasons(h, action.card);
  if (action.type === 'play') {
    if (best.actions.length > 1) {
      const others = best.actions.slice(1).map((a) => (a.type === 'play' ? cardLabel(a.card) : ''));
      reasons.push(`${list(others)} would do the same job.`);
    }
    reasons.push(oddsLine(h, best.option));
  }
  const byHand = analysis.options.reduce((a, b) => (b.winHand > a.winHand ? b : a));
  if (byHand !== best.option && byHand.winHand - best.option.winHand > 0.015) {
    const team = teamOf(h.turn);
    reasons.push(
      `The bonus matters here: at ${scores[team]}–${scores[1 - team]}, “${actionLabel(h, byHand.action)}” wins the hand more often, but this wins more games (${percent(best.option.winGame)} against ${percent(byHand.winGame)}).`,
    );
  }
  return reasons;
}

/** How many more tricks the player's side needs, and how likely it is to get them. */
function oddsLine(h: TrumpState, o: TrumpOption): string {
  const needed = TRICKS_TO_WIN - h.tricks[teamOf(h.turn)];
  const odds = `wins the hand ${percent(o.winHand)} of the time from here`;
  if (needed <= 0) return `You have won the hand and are playing for all thirteen.`;
  return `Your side needs ${needed} more trick${needed === 1 ? '' : 's'}, and ${odds}.`;
}

function pickReasons(h: TrumpState, analysis: TrumpAnalysis, suit: Suit): string[] {
  const five = h.hands[h.turn];
  const n = size(five[suit]);
  const longest = Math.max(...SUITS.map((s) => size(five[s])));
  const ties = SUITS.filter((s) => s !== suit && size(five[s]) === n);
  const reasons: string[] = [];
  const have = `You have ${describeSuit(five[suit], suit)}`;
  if (n < longest) reasons.push(`${have}. It is not your longest suit, but the high cards make up for it.`);
  else if (ties.length === 0) reasons.push(`${have}, your longest suit. Length matters most, since small trumps can still win tricks.`);
  else reasons.push(`${have}. It is no longer than your ${list(ties.map((s) => SUIT_NAMES[s]))}, so the high cards decide it.`);
  // Eight of the 47 unseen cards are still to come.
  const expected = n + ((13 - n) * 8) / 47;
  reasons.push(`Eight more cards are coming, so you can expect about ${expected.toFixed(1)} trumps in all.`);
  const picks = analysis.options.filter((o) => o.action.type === 'pick');
  const next = picks[1];
  if (next.action.type === 'pick') {
    reasons.push(`Your side wins ${percent(picks[0].winHand)} of these hands, against ${percent(next.winHand)} with ${SUIT_NAMES[next.action.suit]}.`);
  }
  return reasons;
}

function redealReasons(analysis: TrumpAnalysis): string[] {
  const pick = analysis.options.find((o) => o.action.type === 'pick')!;
  const redeal = analysis.options.find((o) => o.action.type === 'redeal')!;
  return [
    `You have nothing above a ten, and your best suit would win only ${percent(pick.winHand)} of the time.`,
    `You pick again from a new deal, which wins ${percent(redeal.winHand)} on average.`,
    'A redeal costs you nothing: the score and the dealer stay as they are.',
  ];
}

/** Whether another seat may still hold a suit. */
const mayHold = (h: TrumpState, seat: Seat, suit: Suit): boolean => !shownVoids(h, seat).includes(suit);

function leadReasons(h: TrumpState, card: Card): string[] {
  const trump = h.trump!;
  const seat = h.turn;
  const hand = h.hands[seat];
  const suit = suitOf(card);
  const unseen = unseenBy(h, seat);
  const boss = isBoss(rankOf(card), unseen[suit]);
  const trumpsOut = size(unseen[trump]);
  const label = cardLabel(card);
  const ours = teamOf(h.picker) === teamOf(seat);
  if (suit === trump) {
    if (trumpsOut === 0) return [`No other trump is left, so ${label} is a sure trick.`];
    const others = `${trumpsOut} trump${trumpsOut === 1 ? ' is' : 's are'} still unseen`;
    if (boss) return [`It cannot be beaten, and every trump it pulls is one less to spoil your other winners (${others}).`];
    return [
      ours
        ? `Your side picked trump, so it should have more of them. Leading it wears the other side’s down (${others}).`
        : `It takes trump away from the side that wanted it (${others}).`,
    ];
  }
  const partner = partnerOf(seat);
  const partnerCanTrump = !mayHold(h, partner, suit) && mayHold(h, partner, trump) && trumpsOut > 0;
  const out = size(unseen[suit]);
  if (partnerCanTrump && !boss) return [`Your partner has no ${SUIT_NAMES[suit]} left and can trump it.`];
  if (boss) {
    if (trumpsOut === 0) return ['It cannot be beaten, and no trump is left to take it.'];
    if (out === 0) return [`It is the last ${oneOf(suit)}, so only a trump can beat it.`];
    return [
      `It is the highest ${oneOf(suit)} left, with ${out} other${out === 1 ? '' : 's'} unseen.`,
      out >= 6 ? 'The sooner it is led, the better the chance that everyone still has to follow.' : 'Someone may be out of the suit and trump it, but waiting would only make that likelier.',
    ];
  }
  const reasons: string[] = [];
  const n = size(hand[suit]);
  if (n === 1 && hand[trump] !== 0) reasons.push(`It is your only ${oneOf(suit)}. Once it is gone you can trump that suit.`);
  else if (rankOf(card) >= JACK && n > 1) reasons.push(`You have cards right behind it, so it can push out a higher ${oneOf(suit)} and leave yours on top.`);
  else if (partnerLed(h, suit)) reasons.push(`Your partner led ${SUIT_NAMES[suit]} earlier, so there is a good chance of help there.`);
  else reasons.push(n >= 4 ? `You have no sure winner to lead, and ${SUIT_NAMES[suit]} are your longest side suit.` : 'You have no sure winner to lead, and this gives up the least.');
  if (rankOf(card) < JACK && has(hand, suit * 13 + KING)) reasons.push('Your king stays behind for later.');
  return reasons;
}

function partnerLed(h: TrumpState, suit: Suit): boolean {
  for (let i = 0; i < h.trickStart; i += 4) if (h.playSeats[i] === partnerOf(h.turn) && suitOf(h.plays[i]) === suit) return true;
  return false;
}

function followReasons(h: TrumpState, card: Card): string[] {
  const trump = h.trump!;
  const seat = h.turn;
  const at = winningIndex(h);
  const current = h.plays[at];
  const led = suitLed(h)!;
  const last = trickSize(h) === 3;
  const partnerWinning = teamOf(h.playSeats[at]) === teamOf(seat);
  const takes = takesLead(h, card);
  const unseen = unseenBy(h, seat);
  const label = cardLabel(card);
  const beatable = above(unseen[suitOf(current)], rankOf(current)) !== 0;

  if (partnerWinning) {
    if (takes) {
      return [last ? 'Taking over from your partner puts you on lead, which is worth more here than the card.' : `Your partner’s ${cardLabel(current)} may not hold up with a player still to come. ${label} makes the trick safer.`];
    }
    return [`Your partner is winning with ${cardLabel(current)}${last || !beatable ? '' : ', and may well hold on'}, so there is no need to spend anything.`, ...throwReason(h, card, led)];
  }
  const winners = toCards(playable(h)).filter((c) => takesLead(h, c));
  if (takes) {
    const cheapest = winners.every((c) => suitOf(c) !== suitOf(card) || c >= card);
    if (last) return [cheapest ? 'You play last, and this is the cheapest card that wins.' : 'It wins the trick, and leaves you better placed than winning with a smaller one.'];
    if (suitOf(card) === trump && led !== trump) {
      return [`You have no ${SUIT_NAMES[led]}, so you can trump in and take the trick${cheapest ? ' with a small one' : ''}.`, ...(cheapest ? [] : ['Going higher guards against being overtrumped.'])];
    }
    if (isBoss(rankOf(card), unseen[led])) return [`Nothing left in that suit beats ${label}${led === trump || size(unseen[trump]) === 0 ? '' : ', so only a trump can stop it'}.`];
    return [`It beats ${cardLabel(current)}, and makes the last player find something better.`];
  }
  if (winners.length > 0) {
    return [
      trickSize(h) === 1
        ? 'Your partner has yet to play and may win this anyway. Your stronger cards are worth more later.'
        : 'Winning this would cost a card that does more for you later.',
      ...throwReason(h, card, led),
    ];
  }
  return [`You cannot beat ${cardLabel(current)}, so let go of the least useful card.`, ...throwReason(h, card, led)];
}

/** Why a card from another suit is the right one to throw away. */
function throwReason(h: TrumpState, card: Card, led: Suit): string[] {
  const suit = suitOf(card);
  const hand = h.hands[h.turn];
  if (suit === led || suit === h.trump || size(hand[suit]) !== 1 || hand[h.trump!] === 0) return [];
  return [`Throwing it leaves you with no ${SUIT_NAMES[suit]}, so you can trump that suit later.`];
}

/** What an inferior option gives up compared with the best one. */
function contrast(h: TrumpState, best: TrumpOption, o: TrumpOption): string {
  const grade = gradeOption(o);
  if (grade === 'best') return 'Just as good, as far as the simulations can tell.';
  const parts: string[] = [];
  const a = o.action;
  const b = best.action;
  if (a.type === 'pick') {
    const five = h.hands[h.turn];
    const shorter = b.type === 'pick' && size(five[a.suit]) < size(five[b.suit]);
    parts.push(`${shorter ? 'Shorter' : 'Weaker'}: ${describeSuit(five[a.suit], a.suit)}.`);
  } else if (a.type === 'redeal') {
    parts.push('Gives up cards that are better than average.');
  } else if (b.type === 'play') {
    const mistake = cardMistake(h, a.card, b.card);
    if (mistake) parts.push(mistake);
  }
  const lost = best.winHand - o.winHand;
  if (lost >= 0.01) parts.push(`Wins the hand ${percent(lost)} less often.`);
  if (parts.length === 0) parts.push(grade === 'fine' ? 'Nearly as good.' : 'Comes out behind in the simulations.');
  return parts.join(' ');
}

/** Names a recognisable error in playing `card` when `better` was right. */
function cardMistake(h: TrumpState, card: Card, better: Card): string | null {
  const trump = h.trump!;
  const isTrump = (c: Card): boolean => suitOf(c) === trump;
  const unseen = unseenBy(h, h.turn);
  const boss = (c: Card): boolean => isBoss(rankOf(c), unseen[suitOf(c)]);
  const sameSuit = suitOf(card) === suitOf(better);
  if (trickSize(h) === 0) {
    if (isTrump(card) && !isTrump(better)) return 'Uses up trump you need for later tricks.';
    if (!isTrump(card) && isTrump(better)) return unseen[trump] !== 0 ? 'Leaves trump out there to beat your other cards.' : 'Gives up the lead while you still hold a sure trick.';
    if (!boss(card) && boss(better)) return 'Leads a card that can be beaten when you have one that is high.';
    if (boss(card) && !boss(better)) return 'Spends a winner too soon.';
    if (!sameSuit && size(h.hands[h.turn][suitOf(card)]) > 1 && rankOf(card) < JACK && highest(h.hands[h.turn][suitOf(card)]) >= QUEEN) return `Leads away from your ${cardLabel(suitOf(card) * 13 + highest(h.hands[h.turn][suitOf(card)]))}.`;
    return null;
  }
  const partnerWinning = teamOf(h.playSeats[winningIndex(h)]) === teamOf(h.turn);
  const takes = takesLead(h, card);
  const betterTakes = takesLead(h, better);
  if (partnerWinning && takes && !betterTakes) return isTrump(card) && !isTrump(better) ? 'Trumps a trick your partner was already winning.' : 'Beats your partner’s card for no gain.';
  if (!takes && betterTakes) return 'Passes up a trick you could take.';
  if (takes && !betterTakes) return 'Wins for now, but spends a card you need later.';
  if (takes) return card > better ? 'Wins with more than you need.' : 'Wins for now, but is easier to beat.';
  if (isTrump(card) && !isTrump(better)) return 'Wastes a trump on a trick you are not winning.';
  if (boss(card) && !boss(better)) return 'Throws away a winner.';
  if (sameSuit && card > better) return 'Gives up a higher card than you need to.';
  const mine = h.hands[h.turn][suitOf(card)];
  if (!sameSuit && size(mine) > 1 && lowest(mine) === rankOf(card) && highest(mine) >= QUEEN && above(FULL_SUIT, highest(mine)) !== 0) {
    return `Leaves your ${cardLabel(suitOf(card) * 13 + highest(mine))} with less cover.`;
  }
  return null;
}
