/** Showing an analysis: the recommendation, the reasons, and every option. */
import { useState } from 'react';
import { explain, percent, signed, type OptionNote } from '../ai/explain';
import type { Analysis } from '../ai/analyze';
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

/** Props of {@link AdviceView}. */
interface AdviceProps {
  hand: HandState;
  scores: Scores;
  analysis: Analysis;
  /** The option the player took, if they already chose. */
  chosen?: Action;
}

/** Full advice for one decision. */
export function AdviceView({ hand, scores, analysis, chosen }: AdviceProps) {
  const advice = explain(hand, scores, analysis);
  const mine = chosen && advice.options.find((o) => sameAction(o.option.action, chosen));
  const tookBest = mine !== undefined && mine === advice.options[0];
  return (
    <div className="advice">
      {mine && (
        <div className={`your-move ${mine.grade}`}>
          <GradeBadge grade={mine.grade} />
          <p>
            You chose <b><SuitText>{mine.label}</SuitText></b>.{' '}
            {tookBest ? 'That is the top choice.' : <SuitText>{mine.note}</SuitText>}
            {mine.grade !== 'best' && ` Cost: about ${mine.option.cost.toFixed(2)} points.`}
          </p>
        </div>
      )}
      <h3 className="advice-headline"><SuitText>{advice.headline}</SuitText></h3>
      <p className="advice-summary"><SuitText>{advice.summary}</SuitText></p>
      <ul className="reasons">
        {advice.reasons.map((r) => (
          <li key={r}><SuitText>{r}</SuitText></li>
        ))}
      </ul>
      <Options hand={hand} notes={advice.options} chosen={chosen} />
      <p className="fine-print">
        From {analysis.layouts.toLocaleString()} possible layouts of the cards you can’t see, each played out for every option.
        Points are your side’s average for the hand.
      </p>
    </div>
  );
}

const SHORT_LIST = 5;

function Options({ hand, notes, chosen }: { hand: HandState; notes: OptionNote[]; chosen?: Action }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const shown = all ? notes : notes.slice(0, SHORT_LIST);
  const showWin = notes[0].option.winChance > 0;
  return (
    <div className="options">
      <div className="option-head" aria-hidden="true">
        <span>Option</span>
        <span>Points</span>
        <span>Win game</span>
      </div>
      {shown.map((n, i) => (
        <div key={n.label} className={`option ${open === i ? 'open' : ''}`}>
          <button type="button" className="option-row" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
            <span className="option-name">
              <GradeBadge grade={n.grade} named={false} />
              <SuitText>{n.label}</SuitText>
              {chosen && sameAction(chosen, n.option.action) && <em className="you-tag">you</em>}
            </span>
            <span className="num">{signed(n.option.points)}</span>
            <span className="num">{showWin ? percent(n.option.winChance) : '–'}</span>
          </button>
          {i > 0 && n.note && <p className="option-note"><SuitText>{n.note}</SuitText></p>}
          {open === i && <OptionOdds hand={hand} note={n} />}
        </div>
      ))}
      {notes.length > SHORT_LIST && !all && (
        <button type="button" className="link" onClick={() => setAll(true)}>
          Show all {notes.length} options
        </button>
      )}
    </div>
  );
}

function OptionOdds({ hand, note }: { hand: HandState; note: OptionNote }) {
  const o = note.option;
  return (
    <dl className="odds">
      <div><dt>Your side scores</dt><dd>{percent(o.scores)}</dd></div>
      <div><dt>Caller euchred</dt><dd>{percent(o.euchre)}</dd></div>
      <div><dt>Caller sweeps</dt><dd>{percent(o.march)}</dd></div>
      {hand.phase === 'play' ? (
        <div><dt>You win this trick</dt><dd>{percent(o.winsTrick)}</dd></div>
      ) : (
        <div><dt>Your side calls</dt><dd>{percent(o.weCall)}</dd></div>
      )}
      <div><dt>Cost against best</dt><dd>{o.cost.toFixed(2)} ± {o.costError.toFixed(2)}</dd></div>
    </dl>
  );
}
