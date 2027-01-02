/** Choosing house rules for Trump. */
import { TRUMP_TARGETS, type TrumpRules } from '../../trump/rules';

const TOGGLES: { key: Exclude<keyof TrumpRules, 'target'>; name: string; about: string }[] = [
  { key: 'sevenStraight', name: 'Seven straight', about: 'Taking the first seven tricks without losing one scores 2 points instead of 1.' },
  { key: 'allThirteen', name: 'All thirteen', about: 'After seven straight you play on, and taking all thirteen tricks scores 3.' },
  { key: 'weakRedeal', name: 'Weak hand redeal', about: 'The picker can ask for a new deal if their first five cards are all below a jack.' },
];

/** Game length and individual switches. */
export function TrumpRulesPicker({ rules, onChange }: { rules: TrumpRules; onChange: (rules: TrumpRules) => void }) {
  return (
    <div className="rules">
      <p className="muted">The player on the dealer’s right picks trump and leads, and play goes to the right. Seven tricks win the hand, and each hand scores 1 point.</p>
      <div className="field">
        <span id="trump-target-label">Play to</span>
        <div className="chips" role="group" aria-labelledby="trump-target-label">
          {TRUMP_TARGETS.map((t) => (
            <button key={t} type="button" className="chip" aria-pressed={rules.target === t} onClick={() => onChange({ ...rules, target: t })}>{t}</button>
          ))}
        </div>
      </div>
      {TOGGLES.map((t) => (
        <label key={t.key} className="switch wide">
          <input type="checkbox" checked={rules[t.key]} onChange={(e) => onChange({ ...rules, [t.key]: e.target.checked })} />
          <span>{t.name}<small>{t.about}</small></span>
        </label>
      ))}
    </div>
  );
}
