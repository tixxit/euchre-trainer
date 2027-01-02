/**
 * The playing policy shared by the computer players and the simulations. It
 * decides from a player's own cards and what has happened at the table, and a
 * {@link TrumpStyle} bends it from sound play towards a particular character.
 */
import { SUITS, type Suit } from '../engine/cards';
import { gaussian, type Rng } from '../engine/rng';
import { above, ACE, beats, FULL_SUIT, highest, JACK, KING, lowest, makeCard, QUEEN, rankOf, size, suitOf, toCards, type Card, type Holding, type RankSet } from './cards';
import { applyAction, forcedCard, TRICKS_TO_WIN, isLegal, partnerOf, playable, playCard, rightOf, teamOf, trickSize, winningIndex, type Seat, type TrumpAction, type TrumpState } from './hand';
import { pickScore, type PickMethod } from './picking';

/** Traits that bend the policy. */
export interface TrumpStyle {
  /** How the player weighs up suits when naming trump. */
  picksBy: PickMethod;
  /** Standard deviation of the error in judging a suit, in winning chance. */
  misjudgement: number;
  /** Chance of remembering each card from earlier tricks. */
  memory: number;
  /** Chance of drawing trump when that is right. */
  drawsTrump: number;
  /** Chance of leaving partner's winning card alone. */
  trustsPartner: number;
  /** Chance per card of a careless play. */
  carelessness: number;
}

/** Sound, error-free play: the baseline used by simulations. */
export const SOLID: TrumpStyle = {
  picksBy: 'sound',
  misjudgement: 0,
  memory: 1,
  drawsTrump: 1,
  trustsPartner: 1,
  carelessness: 0,
};

/**
 * Highest winning card that is too weak to rely on: a partner's card up to this
 * rank is worth trumping over, and an opponent's is worth leaving for partner
 * to beat. Like the scores below, these were set by duplicate matches.
 */
const WEAK_WINNER = { partners: 7, opponents: JACK };

/** Names trump for the seat to act, or asks for a redeal when every suit looks poor. */
export function choosePick(h: TrumpState, style: TrumpStyle, rng: Rng): TrumpAction {
  if (isLegal(h, { type: 'redeal' })) return { type: 'redeal' };
  const five = h.hands[h.turn];
  let best: Suit = 0;
  let bestScore = -Infinity;
  for (const suit of SUITS) {
    const error = style.misjudgement > 0 ? style.misjudgement * gaussian(rng) : 0;
    const score = pickScore(five, suit, style.picksBy) + error;
    if (score > bestScore) {
      bestScore = score;
      best = suit;
    }
  }
  return { type: 'pick', suit: best };
}

/** Chooses any action for the seat to act. The hand must not be over. */
export function chooseAction(h: TrumpState, style: TrumpStyle, rng: Rng): TrumpAction {
  return h.phase === 'pick' ? choosePick(h, style, rng) : { type: 'play', card: chooseCard(h, style, rng) };
}

/** Chooses a card for the seat to act, which must be in the play phase. */
export function chooseCard(h: TrumpState, style: TrumpStyle, rng: Rng): Card {
  const only = forcedCard(h);
  if (only !== null) return only;
  if (style.carelessness > 0 && rng() < style.carelessness) {
    const legal = toCards(playable(h));
    return legal[(rng() * legal.length) | 0];
  }
  const gone = style.memory < 1 ? remembered(h, style.memory, rng) : h.played;
  return trickSize(h) === 0 ? chooseLead(h, gone, style, rng) : chooseFollow(h, gone, style, rng);
}

/** The played cards a player recalls: all of the current trick, and some of the earlier ones. */
function remembered(h: TrumpState, memory: number, rng: Rng): Holding {
  const out = h.played.slice();
  for (let i = 0; i < h.trickStart; i++) {
    const c = h.plays[i];
    if (h.playSeats[i] !== h.turn && rng() > memory) out[suitOf(c)] &= ~(1 << rankOf(c));
  }
  return out;
}

/** True when the trait applies this time; traits at 0 or 1 use no randomness. */
function applies(chance: number, rng: Rng): boolean {
  return chance >= 1 || (chance > 0 && rng() < chance);
}

/** Whether a seat can still hold a suit, as far as the table knows. */
function mayHold(h: TrumpState, seat: Seat, suit: Suit): boolean {
  return ((h.voids[seat] >> suit) & 1) === 0;
}

/** The lowest card of `mine` that does the same job as `rank`: nothing unseen lies between them. */
function cheapestEqual(mine: RankSet, rank: number, unseen: RankSet): number {
  let best = rank;
  for (let r = rank - 1; r >= 0; r--) {
    if ((unseen >> r) & 1) break;
    if ((mine >> r) & 1) best = r;
  }
  return best;
}

/** Whether nothing unseen in the suit outranks `rank`. */
export function isBoss(rank: number, unseen: RankSet): boolean {
  return above(unseen, rank) === 0;
}

function chooseLead(h: TrumpState, gone: Holding, style: TrumpStyle, rng: Rng): Card {
  const seat = h.turn;
  const trump = h.trump!;
  const hand = h.hands[seat];
  const partner = partnerOf(seat);
  const oppA = rightOf(seat);
  const oppB = partnerOf(oppA);
  const trumps = hand[trump];
  const trumpsOut = FULL_SUIT & ~(trumps | gone[trump]);
  const ruffA = trumpsOut !== 0 && mayHold(h, oppA, trump);
  const ruffB = trumpsOut !== 0 && mayHold(h, oppB, trump);
  const oppsMayRuff = ruffA || ruffB;
  const n = size(trumps);

  // One more lost trick ends the hand, so a sure trump cannot wait.
  const lastChance = h.tricks[1 - teamOf(seat)] === TRICKS_TO_WIN - 1;
  if (lastChance && trumps !== 0 && isBoss(highest(trumps), trumpsOut)) return makeCard(trump, highest(trumps));

  if (trumps !== 0 && oppsMayRuff) {
    const top = highest(trumps);
    const cheapest = cheapestEqual(trumps, top, trumpsOut);
    const boss = isBoss(top, trumpsOut);
    const draw = (boss && n >= 2) || (h.picker === seat && n >= 3);
    if (draw && applies(style.drawsTrump, rng)) {
      if (boss) return makeCard(trump, cheapest);
      // Touching honours force out the top trump; otherwise a small one lets partner help.
      return makeCard(trump, top >= JACK && cheapest !== top ? top : lowest(trumps));
    }
  }

  let best = -1;
  let bestScore = -Infinity;
  for (const suit of SUITS) {
    const mine = hand[suit];
    if (suit === trump || mine === 0) continue;
    const unseen = FULL_SUIT & ~(mine | gone[suit]);
    const out = size(unseen);
    const top = highest(mine);
    const ruffRisk = (ruffA && !mayHold(h, oppA, suit)) || (ruffB && !mayHold(h, oppB, suit));
    const partnerRuffs = !mayHold(h, partner, suit) && trumpsOut !== 0 && mayHold(h, partner, trump);
    let score: number;
    let rank: number;
    if (isBoss(top, unseen)) {
      // A winner: most likely to walk while many cards of the suit are out.
      rank = cheapestEqual(mine, top, unseen);
      score = ruffRisk ? -6 : !oppsMayRuff ? 30 : out >= 6 ? 20 + out : out >= 3 ? 8 + out : out;
    } else {
      rank = lowest(mine);
      const length = size(mine);
      score = length - top / 6;
      if (length === 1 && n > 0 && n <= 4) score += 3;
      if (top >= JACK && cheapestEqual(mine, top, unseen) !== top) {
        rank = top;
        score += 3;
      } else if (top === KING && length <= 2) score -= 3;
      if (length >= 4 && !oppsMayRuff) score += 3;
      if (ruffRisk) score -= 3;
      if (ledBy(h, partner, suit)) score += 2.5;
    }
    if (partnerRuffs) {
      // Partner can trump this suit, so a small card is enough.
      const lowScore = ruffRisk ? 2 : 6;
      if (lowScore > score) {
        score = lowScore;
        rank = lowest(mine);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = makeCard(suit, rank);
    }
  }
  if (best < 0) return makeCard(trump, isBoss(highest(trumps), trumpsOut) ? cheapestEqual(trumps, highest(trumps), trumpsOut) : lowest(trumps));
  return best;
}

/** Whether a seat has led a suit earlier in the hand. */
function ledBy(h: TrumpState, seat: Seat, suit: Suit): boolean {
  for (let i = 0; i < h.trickStart; i += 4) if (h.playSeats[i] === seat && suitOf(h.plays[i]) === suit) return true;
  return false;
}

function chooseFollow(h: TrumpState, gone: Holding, style: TrumpStyle, rng: Rng): Card {
  const seat = h.turn;
  const trump = h.trump!;
  const hand = h.hands[seat];
  const at = winningIndex(h);
  const current = h.plays[at];
  const currentSuit = suitOf(current);
  const currentRank = rankOf(current);
  const led = suitOf(h.plays[h.trickStart]);
  const position = trickSize(h);
  const last = position === 3;
  const nextOpp = rightOf(seat);
  const partnerWinning = teamOf(h.playSeats[at]) === teamOf(seat) && applies(style.trustsPartner, rng);

  if (hand[led] !== 0) {
    const mine = hand[led];
    const low = makeCard(led, lowest(mine));
    if (currentSuit !== led) return low;
    const winners = above(mine, currentRank);
    if (winners === 0) return low;
    const unseen = FULL_SUIT & ~(mine | gone[led]);
    const top = highest(winners);
    if (partnerWinning) {
      // Help only if the last player could beat partner's card but not ours.
      const between = above(unseen, currentRank) & ~above(unseen, top);
      if (last || between === 0 || !mayHold(h, nextOpp, led)) return low;
      return makeCard(led, cheapestEqual(winners, top, unseen));
    }
    if (last) return makeCard(led, lowest(winners));
    const boss = isBoss(top, unseen);
    if (position === 1) {
      // Second to play: partner is still to come, so only sure winners are worth spending.
      if (boss) return makeCard(led, cheapestEqual(winners, top, unseen));
      return low;
    }
    return makeCard(led, cheapestEqual(winners, top, unseen));
  }

  const trumps = hand[trump];
  const winners = currentSuit === trump ? above(trumps, currentRank) : trumps;
  if (winners === 0) return throwAway(hand, gone, trump);
  const unseenLed = FULL_SUIT & ~gone[led];
  if (partnerWinning) {
    if (last || currentSuit === trump || isBoss(currentRank, unseenLed) || currentRank > WEAK_WINNER.partners) return throwAway(hand, gone, trump);
    return makeCard(trump, lowest(winners));
  }
  // While partner may still win with the suit led, a modest card is not worth a trump yet.
  const partnerMayWin = position === 1 && currentSuit === led && mayHold(h, partnerOf(seat), led) && !isBoss(currentRank, unseenLed);
  if (partnerMayWin && currentRank <= WEAK_WINNER.opponents) return throwAway(hand, gone, trump);
  return makeCard(trump, lowest(winners));
}

/** The least useful card when out of the suit led and not trumping in. */
function throwAway(hand: Holding, gone: Holding, trump: Suit): Card {
  let best = -1;
  let bestScore = Infinity;
  for (const suit of SUITS) {
    const mine = hand[suit];
    if (suit === trump || mine === 0) continue;
    const unseen = FULL_SUIT & ~(mine | gone[suit]);
    const low = lowest(mine);
    const n = size(mine);
    const top = highest(mine);
    let score = low;
    if (isBoss(low, unseen)) score += 20;
    // Keep small cards that guard a king or queen; shorten suits that hold nothing.
    else if (top >= QUEEN && top < ACE && n <= ACE - top + 1 && !isBoss(top, unseen)) score += 5;
    else if (hand[trump] !== 0) score += 2 * n;
    if (score < bestScore) {
      bestScore = score;
      best = makeCard(suit, low);
    }
  }
  return best >= 0 ? best : makeCard(trump, lowest(hand[trump]));
}

/** Plays a hand to its end in place with the solid policy in every seat. */
export function playOut(h: TrumpState, rng: Rng): void {
  if (h.phase === 'pick') applyAction(h, choosePick(h, SOLID, rng));
  while (h.phase === 'play') playCard(h, chooseCard(h, SOLID, rng));
}

/** Whether a card would be winning the current trick once played. */
export function takesLead(h: TrumpState, card: Card): boolean {
  const at = winningIndex(h);
  return at < 0 || beats(card, h.plays[at], h.trump!);
}
