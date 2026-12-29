/** The lab: test any hand from every seat, and pit playing styles against each other. */
import { useEffect, useMemo, useState } from 'react';
import type { Analysis } from '../ai/analyze';
import { actionLabel, percent, signed } from '../ai/explain';
import { PERSONAS } from '../ai/personas';
import { SOLID, type Style } from '../ai/policy';
import { bidState } from '../app/handlab';
import { cardName, count, has, JOKER, makeCard, parseSet, printedSuit, RANK_LABELS, SUITS, toCards, type Card, type CardSet } from '../engine/cards';
import type { Scores } from '../engine/game';
import { randomSeed } from '../engine/rng';
import { randomDeal } from '../engine/hand';
import type { Rules } from '../engine/rules';
import { requestAnalysis, requestMatch } from '../worker/client';
import type { MatchResult } from '../worker/protocol';
import { AdviceView } from './Advice';
import { CardFace, SuitIcon } from './Cards';
import { LineChart, type ChartPoint } from './LineChart';

/** The lab page. */
export function Lab({ rules }: { rules: Rules }) {
  const [tab, setTab] = useState<'hand' | 'styles'>('hand');
  return (
    <main className="page lab">
      <h1>{tab === 'hand' ? 'Should you call it?' : 'Which style wins?'}</h1>
      <div className="chips" role="group" aria-label="Experiment">
        <button type="button" className="chip" aria-pressed={tab === 'hand'} onClick={() => setTab('hand')}>Test a hand</button>
        <button type="button" className="chip" aria-pressed={tab === 'styles'} onClick={() => setTab('styles')}>Compare styles</button>
      </div>
      {tab === 'hand' ? <HandLab rules={rules} /> : <StyleLab rules={rules} />}
    </main>
  );
}

const POSITIONS = ['Left of dealer', 'Dealer’s partner', 'Right of dealer', 'Dealer'];

function HandLab({ rules }: { rules: Rules }) {
  const [hand, setHand] = useState<CardSet>(() => parseSet('JS AS 10S AH 9D'));
  const [upcard, setUpcard] = useState<Card | null>(() => makeCard(3, 3));
  const [round, setRound] = useState<1 | 2>(1);
  const [position, setPosition] = useState(0);
  const [scores, setScores] = useState<Scores>([0, 0]);
  const [results, setResults] = useState<(Analysis | null)[]>([null, null, null, null]);
  const ready = count(hand) === 5 && upcard !== null;

  const states = useMemo(
    () => (ready ? POSITIONS.map((_, p) => bidState(rules, { hand, upcard: upcard!, position: p, round })) : null),
    [ready, rules, hand, upcard, round],
  );

  useEffect(() => {
    setResults([null, null, null, null]);
    if (!states) return;
    let live = true;
    states.forEach((s, p) => {
      void requestAnalysis(s, scores).then((a) => {
        if (live) setResults((r) => r.map((old, i) => (i === p ? a : old)));
      });
    });
    return () => {
      live = false;
    };
  }, [states, scores]);

  const tap = (card: Card): void => {
    if (card === upcard) setUpcard(null);
    else if (has(hand, card)) setHand(hand & ~(1 << card));
    else if (count(hand) < 5) setHand(hand | (1 << card));
    else if (upcard === null && card !== JOKER) setUpcard(card);
  };
  const deal = (): void => {
    for (;;) {
      const d = randomDeal(rules, Math.random);
      if (d.upcard === JOKER) continue;
      setHand(d.hands[0]);
      setUpcard(d.upcard);
      return;
    }
  };
  const chosen = results[position];
  return (
    <div className="replay-grid">
      <div>
        <p className="muted">Pick five cards, then the upcard. Tap a card again to put it back.</p>
        <div className="deck" role="group" aria-label="Deck">
          {SUITS.map((s) => (
            <div key={s} className="deck-row">
              {[5, 4, 3, 2, 1, 0].map((r) => {
                const c = makeCard(s, r);
                const state = c === upcard ? 'up' : has(hand, c) ? 'in' : '';
                return (
                  <button key={c} type="button" className={`deck-card ${state}`} aria-pressed={state !== ''} aria-label={`${cardName(c)}${state === 'up' ? ', upcard' : ''}`} onClick={() => tap(c)}>
                    {RANK_LABELS[r]}<SuitIcon suit={s} />
                  </button>
                );
              })}
            </div>
          ))}
          {rules.joker && (
            <button type="button" className={`deck-card ${has(hand, JOKER) ? 'in' : ''}`} aria-pressed={has(hand, JOKER)} onClick={() => tap(JOKER)}>★ Joker</button>
          )}
        </div>
        <div className="picked">
          <div className="hand n5 small">
            {toCards(hand).map((c) => <CardFace key={c} card={c} />)}
          </div>
          <div className="picked-up">
            {upcard !== null ? <CardFace card={upcard} /> : <span className="card empty">?</span>}
            <small>Upcard</small>
          </div>
        </div>
        <div className="chips">
          <button type="button" className="chip" aria-pressed={round === 1} onClick={() => setRound(1)}>Round 1</button>
          <button type="button" className="chip" aria-pressed={round === 2} onClick={() => setRound(2)}>Round 2</button>
          <button type="button" className="link" onClick={deal}>Random hand</button>
        </div>
        <div className="field">
          <span>Score</span>
          <ScorePicker label="Us" value={scores[0]} max={rules.target - 1} onChange={(v) => setScores([v, scores[1]])} />
          <ScorePicker label="Them" value={scores[1]} max={rules.target - 1} onChange={(v) => setScores([scores[0], v])} />
        </div>
        {!ready && <p role="status">{count(hand) < 5 ? `${5 - count(hand)} more to pick.` : 'Now pick the upcard.'}</p>}
        {ready && (
          <div className="seat-results" role="group" aria-label="The same hand from each seat">
            {POSITIONS.map((name, p) => {
              const r = results[p];
              return (
                <button key={name} type="button" aria-pressed={position === p} onClick={() => setPosition(p)}>
                  <span>{name}</span>
                  {r && states ? (
                    <>
                      <b>{actionLabel(states[p], r.options[0].action)}</b>
                      <span className="num">{signed(r.options[0].points)}</span>
                    </>
                  ) : (
                    <b className="working">…</b>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="replay-advice">
        {ready && states && chosen ? (
          <>
            <p className="lede">{POSITIONS[position]}, round {round}{round === 2 && upcard !== null ? <>, <SuitIcon suit={printedSuit(upcard)} /> turned down</> : ''}</p>
            <AdviceView key={`${position}-${round}-${hand}-${upcard}`} hand={states[position]} scores={scores} analysis={chosen} />
          </>
        ) : (
          <p className="muted">{ready ? 'Playing out the possible hands…' : 'The analysis appears here once the hand is complete.'}</p>
        )}
      </div>
    </div>
  );
}

function ScorePicker({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="score-pick">
      {label}{' '}
      <select value={Math.min(value, max)} onChange={(e) => onChange(Number(e.target.value))}>
        {Array.from({ length: max + 1 }, (_, i) => <option key={i}>{i}</option>)}
      </select>
    </label>
  );
}

interface Trait {
  key: keyof Style;
  name: string;
  low: string;
  high: string;
  min: number;
  max: number;
}

const TRAITS: Trait[] = [
  { key: 'boldness', name: 'Calling', low: 'cautious', high: 'bold', min: -1, max: 1 },
  { key: 'loneFever', name: 'Going alone', low: 'rarely', high: 'eagerly', min: -1, max: 1 },
  { key: 'positional', name: 'Bids by seat', low: 'ignores it', high: 'fully', min: 0, max: 1 },
  { key: 'drawsTrump', name: 'Draws trump', low: 'never', high: 'always', min: 0, max: 1 },
  { key: 'memory', name: 'Remembers cards', low: 'none', high: 'all', min: 0, max: 1 },
  { key: 'trustsPartner', name: 'Trusts partner', low: 'never', high: 'always', min: 0, max: 1 },
  { key: 'carelessness', name: 'Careless plays', low: 'none', high: 'many', min: 0, max: 0.5 },
];

const STYLE_CHOICES = PERSONAS.filter((p) => !p.engineLayouts);

/** A style and where it came from. */
interface Side {
  /** Character id, `solid`, or `custom` after a slider was moved. */
  source: string;
  style: Style;
}

function StyleLab({ rules }: { rules: Rules }) {
  const [a, setA] = useState<Side>({ source: 'mack', style: STYLE_CHOICES.find((p) => p.id === 'mack')!.style });
  const [b, setB] = useState<Side>({ source: 'solid', style: SOLID });
  const [result, setResult] = useState<MatchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [trait, setTrait] = useState<keyof Style>('boldness');
  const [sweep, setSweep] = useState<ChartPoint[] | null>(null);
  const chosenTrait = TRAITS.find((t) => t.key === trait)!;

  useEffect(() => {
    setResult(null);
    setSweep(null);
  }, [a, b, rules]);

  const run = async (): Promise<void> => {
    setBusy(true);
    try {
      setResult(await requestMatch({ rules, a: a.style, b: b.style, deals: 40000, seed: randomSeed() }));
    } finally {
      setBusy(false);
    }
  };
  const runSweep = async (): Promise<void> => {
    setBusy(true);
    try {
      const steps = Array.from({ length: 11 }, (_, i) => chosenTrait.min + ((chosenTrait.max - chosenTrait.min) * i) / 10);
      const seed = randomSeed();
      // Every setting faces the same deals, so the curve is smoother than the error band suggests.
      const all = await Promise.all(steps.map((x) => requestMatch({ rules, a: { ...a.style, [trait]: x }, b: b.style, deals: 15000, seed })));
      setSweep(
        all.map((r, i) => ({
          x: steps[i],
          y: r.edge,
          error: r.error * 2,
          label: `${chosenTrait.name} at ${steps[i].toFixed(2)}: ${signed(r.edge)} points a hand (±${(r.error * 2).toFixed(2)})`,
        })),
      );
    } finally {
      setBusy(false);
    }
  };

  const reach = sweep ? Math.max(0.1, ...sweep.map((p) => Math.abs(p.y) + (p.error ?? 0))) * 1.1 : 1;
  const top = sweep?.reduce((x, y) => (y.y > x.y ? y : x));
  return (
    <>
      <p className="muted">Each side is a pair of partners sharing a style. Every deal is played twice with the cards swapped, so luck cancels out.</p>
      <div className="sides">
        <StyleEditor name="Side A" side={a} onChange={setA} />
        <StyleEditor name="Side B" side={b} onChange={setB} />
      </div>
      <button type="button" className="btn primary big" disabled={busy} onClick={() => void run()}>{busy ? 'Playing…' : 'Play 80,000 hands'}</button>
      {result && (
        <section className="match">
          <h2>
            {Math.abs(result.edge) < 2 * result.error ? 'Too close to call' : result.edge > 0 ? 'Side A is stronger' : 'Side B is stronger'}
          </h2>
          <div className="tiles">
            <div className="tile"><b>{signed(result.edge)}</b><span>points a hand for A (±{(2 * result.error).toFixed(2)})</span></div>
            <div className="tile"><b>{percent(result.gameChance)}</b><span>of games won by A</span></div>
          </div>
          <table className="data">
            <thead><tr><th scope="col">When calling</th><th scope="col">A</th><th scope="col">B</th></tr></thead>
            <tbody>
              <tr><th scope="row">Named trump</th><td>{percent(result.a.called)}</td><td>{percent(result.b.called)}</td></tr>
              <tr><th scope="row">Got euchred</th><td>{percent(result.a.euchred)}</td><td>{percent(result.b.euchred)}</td></tr>
              <tr><th scope="row">Took all five</th><td>{percent(result.a.marched)}</td><td>{percent(result.b.marched)}</td></tr>
              <tr><th scope="row">Went alone</th><td>{percent(result.a.alone)}</td><td>{percent(result.b.alone)}</td></tr>
            </tbody>
          </table>
        </section>
      )}

      <h2>Find the sweet spot</h2>
      <p className="muted">Try one of side A’s habits at every setting, and see which does best against side B.</p>
      <div className="field">
        <select aria-label="Habit to vary" value={trait} onChange={(e) => { setTrait(e.target.value as keyof Style); setSweep(null); }}>
          {TRAITS.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
        </select>
        <button type="button" className="btn" disabled={busy} onClick={() => void runSweep()}>{busy ? 'Playing…' : 'Run'}</button>
      </div>
      {sweep && top && (
        <>
          <p>Best around <b>{top.x.toFixed(2)}</b>, at {signed(top.y)} points a hand.</p>
          <LineChart
            points={sweep}
            min={-reach}
            max={reach}
            baseline={0}
            ticks={[{ value: reach / 1.1, label: signed(reach / 1.1) }, { value: 0, label: '0' }, { value: -reach / 1.1, label: signed(-reach / 1.1) }]}
            from={chosenTrait.low}
            to={chosenTrait.high}
            description={`Points a hand for side A as ${chosenTrait.name.toLowerCase()} varies from ${chosenTrait.low} to ${chosenTrait.high}`}
          />
          <details>
            <summary>Show the numbers</summary>
            <table className="data">
              <thead><tr><th scope="col">{chosenTrait.name}</th><th scope="col">Points a hand</th><th scope="col">±</th></tr></thead>
              <tbody>{sweep.map((p) => <tr key={p.x}><th scope="row">{p.x.toFixed(2)}</th><td>{signed(p.y)}</td><td>{p.error!.toFixed(2)}</td></tr>)}</tbody>
            </table>
          </details>
        </>
      )}
    </>
  );
}

function StyleEditor({ name, side, onChange }: { name: string; side: Side; onChange: (side: Side) => void }) {
  const pick = (id: string): void => {
    const style = id === 'solid' ? SOLID : STYLE_CHOICES.find((p) => p.id === id)!.style;
    onChange({ source: id, style });
  };
  return (
    <fieldset className="style-editor">
      <legend>{name}</legend>
      <select aria-label={`${name} style`} value={side.source} onChange={(e) => pick(e.target.value)}>
        <option value="solid">Textbook</option>
        {STYLE_CHOICES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        {side.source === 'custom' && <option value="custom">Custom</option>}
      </select>
      {TRAITS.map((t) => (
        <label key={t.key} className="slider">
          <span>{t.name}</span>
          <input
            type="range"
            min={t.min}
            max={t.max}
            step={(t.max - t.min) / 20}
            value={side.style[t.key]}
            onChange={(e) => onChange({ source: 'custom', style: { ...side.style, [t.key]: Number(e.target.value) } })}
          />
          <small><span>{t.low}</span><span>{t.high}</span></small>
        </label>
      ))}
    </fieldset>
  );
}
