/** Showing the analysis of a decision in Trump. */
import type { Scores } from '../../engine/game';
import type { TrumpAnalysis } from '../../trump/analyze';
import { costText, explain, percent } from '../../trump/explain';
import { sameAction, type TrumpAction, type TrumpState } from '../../trump/hand';
import { AdviceLayout } from '../Advice';

/** Props of {@link TrumpAdviceView}. */
interface TrumpAdviceProps {
  hand: TrumpState;
  scores: Scores;
  analysis: TrumpAnalysis;
  /** The option the player took, if they already chose. */
  chosen?: TrumpAction;
}

/** A percentage short enough for a column. */
const figure = (p: number): string => percent(p).replace('over ', '>').replace('under ', '<');

/** Full advice for one decision. */
export function TrumpAdviceView({ hand, scores, analysis, chosen }: TrumpAdviceProps) {
  const advice = explain(hand, scores, analysis);
  const mine = chosen && advice.options.find((n) => n.actions.some((a) => sameAction(a, chosen)));
  return (
    <AdviceLayout
      headline={advice.headline}
      summary={advice.summary}
      reasons={advice.reasons}
      columns={['Win hand', 'Win game']}
      rows={advice.options.map((n) => ({
        label: n.label,
        grade: n.grade,
        note: n.note,
        figures: [figure(n.option.winHand), figure(n.option.winGame)],
        odds: [
          { name: hand.phase === 'pick' ? 'You win the first trick' : 'Your side wins this trick', value: percent(n.option.winsTrick) },
          { name: 'Your side takes the first seven', value: percent(n.option.straight) },
          { name: 'They take the first seven', value: percent(n.option.straightAgainst) },
          { name: 'Cost against best', value: `${(n.option.cost * 100).toFixed(1)}% ± ${(n.option.costError * 100).toFixed(1)}%` },
        ],
        chosen: n === mine,
      }))}
      costNote={mine && `Cost: about ${costText(mine.option.cost)}.`}
      finePrint={`From ${analysis.layouts.toLocaleString()} possible layouts of the cards you can’t see, each played out for every option. Cards that are sure to do the same job are listed together.`}
    />
  );
}
