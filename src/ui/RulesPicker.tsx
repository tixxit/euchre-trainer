/** Choosing house rules: a preset, then any adjustments. */
import { PRESETS, sameRules, TARGETS, type Rules } from '../engine/rules';

const TOGGLES: { key: Exclude<keyof Rules, 'target'>; name: string; about: string }[] = [
  { key: 'stickTheDealer', name: 'Stick the dealer', about: 'If everyone passes twice, the dealer must name trump instead of throwing the hand in.' },
  { key: 'joker', name: 'Joker (Benny)', about: 'Adds a 25th card that is always the highest trump, above both bowers.' },
  { key: 'canadianLoner', name: 'Canadian loner', about: 'If you order up your partner, you must play the hand alone.' },
  { key: 'defendAlone', name: 'Defend alone', about: 'When an opponent goes alone, you can defend without your partner and score 4 for a euchre.' },
];

/** Rule sets, each with a one-sentence summary, plus individual switches. */
export function RulesPicker({ rules, onChange }: { rules: Rules; onChange: (rules: Rules) => void }) {
  const preset = PRESETS.find((p) => sameRules(p.rules, rules));
  return (
    <div className="rules">
      <div className="choices" role="group" aria-label="Rule sets">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" className="choice" aria-pressed={preset === p} onClick={() => onChange(p.rules)}>
            <b>{p.name}</b>
            <small>{p.summary}</small>
          </button>
        ))}
      </div>
      {!preset && <p className="muted">You’re using your own mix of rules.</p>}
      <details>
        <summary>Adjust the rules</summary>
        <div className="field">
          <span id="target-label">Play to</span>
          <div className="chips" role="group" aria-labelledby="target-label">
            {TARGETS.map((t) => (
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
      </details>
    </div>
  );
}
