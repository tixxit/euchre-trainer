/** Turning the cost of a move in Trump into a verdict. Costs are shares of a hand. */
import type { Grade } from '../ai/grade';
import { sameAction, suitLed, trickSize, type TrumpAction, type TrumpState } from './hand';
import type { TrumpAnalysis, TrumpOption } from './analyze';

/** Largest cost, as a share of a hand, that still earns each grade; anything above is a blunder. */
export const TRUMP_GRADE_LIMITS = { best: 0.01, fine: 0.025, inaccuracy: 0.06, mistake: 0.13 } as const;

/**
 * Grades an option by its cost, giving it the benefit of the doubt by one
 * standard error so that sampling luck does not turn into criticism.
 */
export function gradeOption(o: TrumpOption): Grade {
  const cost = o.cost - o.costError;
  if (cost <= TRUMP_GRADE_LIMITS.best) return 'best';
  if (cost <= TRUMP_GRADE_LIMITS.fine) return 'fine';
  if (cost <= TRUMP_GRADE_LIMITS.inaccuracy) return 'inaccuracy';
  if (cost <= TRUMP_GRADE_LIMITS.mistake) return 'mistake';
  return 'blunder';
}

/** The analysed option matching an action. Throws if it was not analysed. */
export function optionFor(analysis: TrumpAnalysis, action: TrumpAction): TrumpOption {
  const found = analysis.options.find((o) => sameAction(o.action, action));
  if (!found) throw new Error(`Action was not analysed: ${JSON.stringify(action)}`);
  return found;
}

/**
 * Score from 0 to 100 for a run of decisions with real alternatives. Each
 * decision fades with its cost: giving up 2% of a hand keeps 85%, 10% keeps 45%.
 */
export function accuracy(costs: readonly number[]): number {
  if (costs.length === 0) return 100;
  return (100 * costs.reduce((sum, c) => sum + Math.exp(-8 * Math.max(c, 0)), 0)) / costs.length;
}

/** Area of the game a decision belongs to, for tracking strengths and weaknesses. */
export type TrumpSkill = 'picking' | 'leading' | 'following' | 'void';

/** Display names of the skills. */
export const TRUMP_SKILL_NAMES: Record<TrumpSkill, string> = {
  picking: 'Picking trump',
  leading: 'Leading',
  following: 'Following suit',
  void: 'Trumping in and throwing away',
};

/** Which skill a decision tests. */
export function skillOf(h: TrumpState): TrumpSkill {
  if (h.phase === 'pick') return 'picking';
  if (trickSize(h) === 0) return 'leading';
  return h.hands[h.turn][suitLed(h)!] !== 0 ? 'following' : 'void';
}
