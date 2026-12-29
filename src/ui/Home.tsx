/** The start page: resume a game, or pick rules and company for a new one. */
import { PERSONAS, personaById } from '../ai/personas';
import type { Coaching, GameRecord, Settings } from '../app/storage';
import { RulesPicker } from './RulesPicker';
import { ScoreBar } from './Score';

/** Props of {@link Home}. */
interface HomeProps {
  settings: Settings;
  /** The unfinished game, if any. */
  game: GameRecord | null;
  onStart: (settings: Settings) => void;
  onChange: (settings: Settings) => void;
  onResume: () => void;
}

const COACHING: { id: Coaching; name: string; about: string }[] = [
  { id: 'ask', name: 'When I ask', about: 'Press Analyze on any decision. Everything is reviewed after each hand.' },
  { id: 'warn', name: 'Warn me', about: 'Also stops you before a mistake or blunder.' },
  { id: 'grade', name: 'Grade each move', about: 'Shows a verdict after every decision.' },
];

const PACES = [
  { ms: 1200, name: 'Relaxed' },
  { ms: 750, name: 'Normal' },
  { ms: 300, name: 'Fast' },
];

const SEATS = [
  { key: 'partner', name: 'Your partner' },
  { key: 'left', name: 'On your left' },
  { key: 'right', name: 'On your right' },
] as const;

/** Game setup. */
export function Home({ settings, game, onStart, onChange, onResume }: HomeProps) {
  const set = (change: Partial<Settings>): void => onChange({ ...settings, ...change });
  const shuffleTable = (): void => {
    const pool = PERSONAS.map((p) => p.id).sort(() => Math.random() - 0.5);
    set({ partner: pool[0], left: pool[1], right: pool[2] });
  };
  return (
    <main className="page home">
      {game && (
        <section className="resume">
          <div>
            <h2>Game in progress</h2>
            <ScoreBar us={game.scores[0]} them={game.scores[1]} target={game.rules.target} />
          </div>
          <button type="button" className="btn primary" onClick={onResume}>Resume</button>
        </section>
      )}
      <h1>{game ? 'Or start over' : 'Deal a new game'}</h1>

      <section>
        <h2>Who’s at the table</h2>
        <div className="seat-pickers">
          {SEATS.map((s) => {
            const p = personaById(settings[s.key]);
            return (
              <label key={s.key} className="seat-picker">
                <span>{s.name}</span>
                <select value={p.id} onChange={(e) => set({ [s.key]: e.target.value })}>
                  {PERSONAS.map((q) => <option key={q.id} value={q.id}>{q.name} · {q.level}</option>)}
                </select>
                <small>{p.tagline}</small>
              </label>
            );
          })}
        </div>
        <button type="button" className="link" onClick={shuffleTable}>Surprise me</button>
      </section>

      <section>
        <h2>Coaching</h2>
        <div className="chips" role="group" aria-label="Coaching">
          {COACHING.map((c) => (
            <button key={c.id} type="button" className="chip" aria-pressed={settings.coaching === c.id} onClick={() => set({ coaching: c.id })}>{c.name}</button>
          ))}
        </div>
        <p className="muted">{COACHING.find((c) => c.id === settings.coaching)!.about}</p>
        <div className="field">
          <span id="pace-label">Pace</span>
          <div className="chips" role="group" aria-labelledby="pace-label">
            {PACES.map((p) => (
              <button key={p.ms} type="button" className="chip" aria-pressed={settings.pace === p.ms} onClick={() => set({ pace: p.ms })}>{p.name}</button>
            ))}
          </div>
        </div>
      </section>

      <section>
        <h2>House rules</h2>
        <RulesPicker rules={settings.rules} onChange={(rules) => set({ rules })} />
      </section>

      <div className="start-bar">
        <button type="button" className={`btn big ${game ? '' : 'primary'}`} onClick={() => onStart(settings)}>
          {game ? 'Start a new game' : 'Deal'}
        </button>
      </div>
    </main>
  );
}
