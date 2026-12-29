/** Choosing house rules: a preset, then any adjustments. */
import { PRESETS, sameRules, TARGETS, type Rules } from '../engine/rules';

const TOGGLES: { key: Exclude<keyof Rules, 'target'>; name: string; about: string }[] = [
  { key: 'stickTheDealer', name: 'Stick the dealer', about: 'The dealer must name trump if everyone passes twice.' },
  { key: 'joker', name: 'Joker (Benny)', about: 'Adds a 25th card that beats both bowers.' },
  { key: 'canadianLoner', name: 'Canadian loner', about: 'Order up your partner and you must play alone.' },
  { key: 'defendAlone', name: 'Defend alone', about: 'Take on a loner by yourself: a euchre pays 4.' },
];

/** Preset buttons plus individual switches. */
export function RulesPicker({ rules, onChange }: { rules: Rules; onChange: (rules: Rules) => void }) {
  const preset = PRESETS.find((p) => sameRules(p.rules, rules));
  return (
    <div className="rules">
      <div className="chips" role="group" aria-label="Rule sets">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" className="chip" aria-pressed={preset === p} onClick={() => onChange(p.rules)}>
            {p.name}
          </button>
        ))}
      </div>
      <p className="muted">{preset ? preset.summary : 'Your own mix of rules.'}</p>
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
