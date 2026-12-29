/** Turning the cost of a move into a verdict. */
import type { Action, HandState } from '../engine/hand';
import { sameAction, teamOf, trickSize } from '../engine/hand';
import type { Analysis, OptionResult } from './analyze';

/** Quality of a move, best first. */
export type Grade = 'best' | 'fine' | 'inaccuracy' | 'mistake' | 'blunder';

/** All grades, best first. */
export const GRADES: readonly Grade[] = ['best', 'fine', 'inaccuracy', 'mistake', 'blunder'];

/** Display names of the grades. */
export const GRADE_NAMES: Record<Grade, string> = {
  best: 'Best',
  fine: 'Also fine',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

/** Largest cost, in points, that still earns each grade; anything above is a blunder. */
export const GRADE_LIMITS = { best: 0.03, fine: 0.1, inaccuracy: 0.25, mistake: 0.6 } as const;

/**
 * Grades an option by its cost, giving it the benefit of the doubt by one
 * standard error so that sampling luck does not turn into criticism.
 */
export function gradeOption(o: OptionResult): Grade {
  const cost = o.cost - o.costError;
  if (cost <= GRADE_LIMITS.best) return 'best';
  if (cost <= GRADE_LIMITS.fine) return 'fine';
  if (cost <= GRADE_LIMITS.inaccuracy) return 'inaccuracy';
  if (cost <= GRADE_LIMITS.mistake) return 'mistake';
  return 'blunder';
}

/** The analysed option matching an action. Throws if it was not analysed. */
export function optionFor(analysis: Analysis, action: Action): OptionResult {
  const found = analysis.options.find((o) => sameAction(o.action, action));
  if (!found) throw new Error(`Action was not analysed: ${JSON.stringify(action)}`);
  return found;
}

/**
 * Score from 0 to 100 for a run of decisions with real alternatives. Each
 * decision fades with its cost: 0.1 points keeps 82%, half a point 37%.
 */
export function accuracy(costs: readonly number[]): number {
  if (costs.length === 0) return 100;
  return (100 * costs.reduce((sum, c) => sum + Math.exp(-2 * Math.max(c, 0)), 0)) / costs.length;
}

/** Area of the game a decision belongs to, for tracking strengths and weaknesses. */
export type Skill = 'bidding' | 'lone' | 'discarding' | 'leading' | 'following' | 'defending';

/** Display names of the skills. */
export const SKILL_NAMES: Record<Skill, string> = {
  bidding: 'Calling and passing',
  lone: 'Going alone',
  discarding: 'Dealer’s discard',
  leading: 'Leading',
  following: 'Following',
  defending: 'Defending',
};

/** Which skill a decision tests. `best` decides whether a bid was about going alone. */
export function skillOf(h: HandState, chosen: Action, best: Action): Skill {
  if (h.phase === 'defend') return 'defending';
  if (h.phase === 'discard') return 'discarding';
  if (h.phase !== 'play') {
    const lone = (a: Action): boolean => (a.type === 'order' || a.type === 'call') && a.alone;
    return lone(chosen) !== lone(best) && chosen.type !== 'pass' && best.type !== 'pass' ? 'lone' : 'bidding';
  }
  if (h.maker !== null && teamOf(h.maker) !== teamOf(h.turn)) return 'defending';
  return trickSize(h) === 0 ? 'leading' : 'following';
}
