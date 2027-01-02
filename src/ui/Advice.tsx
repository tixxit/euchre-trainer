/** Showing an analysis: the recommendation, the reasons, and every option. */
import { useState } from 'react';
import { explain, percent, signed } from '../ai/explain';
import type { Analysis, OptionResult } from '../ai/analyze';
import { GRADE_NAMES, type Grade } from '../ai/grade';
import type { Scores } from '../engine/game';
import { sameAction, type Action, type HandState } from '../engine/hand';
import { SuitText } from './Cards';

const SYMBOLS: Record<Grade, string> = { best: '✓', fine: '✓', inaccuracy: '?!', mistake: '?', blunder: '??' };

/** Coloured badge with a symbol, and optionally the grade's name. */
export function GradeBadge({ grade, named = true }: { grade: Grade; named?: boolean }) {
  return (
    <span className={`grade ${grade}`}>
      <i aria-hidden="true">{SYMBOLS[grade]}</i>
      <span className={named ? '' : 'visually-hidden'}>{GRADE_NAMES[grade]}</span>
    </span>
  );
}

/** One choice in the list of options. */
export interface OptionRow {
  label: string;
  grade: Grade;
  note: string;
  /** The two figures shown beside it. */
  figures: [string, string];
  /** More figures, shown when the row is opened. */
  odds: OddsLine[];
  /** The player took this option. */
  chosen: boolean;
}

/** A named figure. */
export interface OddsLine {
  name: string;
  value: string;
}

/** Props of {@link AdviceLayout}. */
interface AdviceLayoutProps {
  headline: string;
  summary: string;
  reasons: string[];
  /** Every option, best first. */
  rows: OptionRow[];
  /** Headings of the two figures. */
  columns: [string, string];
  /** What the player's choice gave up, if they chose and it was not among the best. */
  costNote?: string;
  finePrint: string;
}

/** The advice panel for any game: a verdict on the player's move, the best option with reasons, and the alternatives. */
export function AdviceLayout({ headline, summary, reasons, rows, columns, costNote, finePrint }: AdviceLayoutProps) {
  const mine = rows.find((r) => r.chosen);
  return (
    <div className="advice">
      {mine && (
        <div className={`your-move ${mine.grade}`}>
          <GradeBadge grade={mine.grade} />
          <p>
            You chose <b><SuitText>{mine.label}</SuitText></b>.{' '}
            {mine === rows[0] ? 'That is the top choice.' : <SuitText>{mine.note}</SuitText>}
            {mine.grade !== 'best' && costNote && ` ${costNote}`}
          </p>
        </div>
      )}
      <h3 className="advice-headline"><SuitText>{headline}</SuitText></h3>
      <p className="advice-summary"><SuitText>{summary}</SuitText></p>
      <ul className="reasons">
        {reasons.map((r) => (
          <li key={r}><SuitText>{r}</SuitText></li>
        ))}
      </ul>
      <Options rows={rows} columns={columns} />
      <p className="fine-print">{finePrint}</p>
    </div>
  );
}

const SHORT_LIST = 5;

function Options({ rows, columns }: { rows: OptionRow[]; columns: [string, string] }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const shown = all ? rows : rows.slice(0, SHORT_LIST);
  return (
    <div className="options">
      <div className="option-head" aria-hidden="true">
        <span>Option</span>
        <span>{columns[0]}</span>
        <span>{columns[1]}</span>
      </div>
      {shown.map((r, i) => (
        <div key={r.label} className={`option ${open === i ? 'open' : ''}`}>
          <button type="button" className="option-row" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
            <span className="option-name">
              <GradeBadge grade={r.grade} named={false} />
              <span><SuitText>{r.label}</SuitText></span>
              {r.chosen && <em className="you-tag">you</em>}
            </span>
            <span className="num">{r.figures[0]}</span>
            <span className="num">{r.figures[1]}</span>
          </button>
          {i > 0 && r.note && <p className="option-note"><SuitText>{r.note}</SuitText></p>}
          {open === i && (
            <dl className="odds">
              {r.odds.map((o) => (
                <div key={o.name}><dt>{o.name}</dt><dd>{o.value}</dd></div>
              ))}
            </dl>
          )}
        </div>
      ))}
      {rows.length > SHORT_LIST && !all && (
        <button type="button" className="link" onClick={() => setAll(true)}>
          Show all {rows.length} options
        </button>
      )}
    </div>
  );
}

/** Props of {@link AdviceView}. */
interface AdviceProps {
  hand: HandState;
  scores: Scores;
  analysis: Analysis;
  /** The option the player took, if they already chose. */
  chosen?: Action;
}

/** Full advice for one decision in euchre. */
export function AdviceView({ hand, scores, analysis, chosen }: AdviceProps) {
  const advice = explain(hand, scores, analysis);
  const showWin = advice.options[0].option.winChance > 0;
  const mine = chosen && advice.options.find((n) => sameAction(n.option.action, chosen));
  return (
    <AdviceLayout
      headline={advice.headline}
      summary={advice.summary}
      reasons={advice.reasons}
      columns={['Points', 'Win game']}
      rows={advice.options.map((n) => ({
        label: n.label,
        grade: n.grade,
        note: n.note,
        figures: [signed(n.option.points), showWin ? percent(n.option.winChance) : '–'],
        odds: oddsFor(hand, n.option),
        chosen: n === mine,
      }))}
      costNote={mine && `Cost: about ${mine.option.cost.toFixed(2)} points.`}
      finePrint={`From ${analysis.layouts.toLocaleString()} possible layouts of the cards you can’t see, each played out for every option. Points are your side’s average for the hand.`}
    />
  );
}

function oddsFor(hand: HandState, o: OptionResult): OddsLine[] {
  return [
    { name: 'Your side scores', value: percent(o.scores) },
    { name: 'Caller euchred', value: percent(o.euchre) },
    { name: 'Caller sweeps', value: percent(o.march) },
    hand.phase === 'play' ? { name: 'You win this trick', value: percent(o.winsTrick) } : { name: 'Your side calls', value: percent(o.weCall) },
    { name: 'Cost against best', value: `${o.cost.toFixed(2)} ± ${o.costError.toFixed(2)}` },
  ];
}
