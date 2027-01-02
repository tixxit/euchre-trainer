/** The player's record: results, accuracy over time, and which skills cost the most. */
import { useState } from 'react';
import { percent } from '../ai/explain';
import { accuracy, SKILL_NAMES, type Skill } from '../ai/grade';
import { euchreStore, type DecisionLog, type GameSummary } from '../app/storage';
import { AccuracyChart, ClearRecord, EmptyRecord, GameList, SkillTable } from './RecordParts';

/** What to work on, by skill. */
const TIPS: Record<Skill, string> = {
  bidding: 'Try the Calling drill, and test hands you were unsure of in the Lab.',
  lone: 'Going alone pays off more often than it feels. See the lone hand table in the Guide.',
  discarding: 'Aim for a void: bury a lone low card before breaking up trump.',
  leading: 'Practise with the Leading drill: draw trump when you called, cash aces early.',
  following: 'Before you play, ask who is winning the trick and who is still to come.',
  defending: 'Use the Defending drill. Saving one good trump often decides the hand.',
};

const sum = (games: GameSummary[], pick: (g: GameSummary) => number): number => games.reduce((n, g) => n + pick(g), 0);

/** The record page. */
export function Stats() {
  const [games, setGames] = useState(() => euchreStore.loadSummaries());
  const [kept, setKept] = useState(() => new Set(euchreStore.loadGames().map((g) => g.id)));
  if (games.length === 0) return <EmptyRecord />;
  const decisions = games.flatMap((g) => g.decisions);
  const hands = sum(games, (g) => g.hands);
  const calls = sum(games, (g) => g.calls);
  const skills = (Object.keys(SKILL_NAMES) as Skill[])
    .map((skill) => {
      const mine = decisions.filter((d) => d.skill === skill);
      return { skill, n: mine.length, accuracy: accuracy(mine.map((d) => d.cost)), cost: total(mine) };
    })
    .filter((s) => s.n > 0)
    .sort((a, b) => b.cost - a.cost);
  const wins = games.filter((g) => g.won).length;
  return (
    <main className="page stats">
      <h1>Your record</h1>
      <div className="tiles">
        <div className="tile"><b>{wins}–{games.length - wins}</b><span>won and lost</span></div>
        <div className="tile"><b>{Math.round(accuracy(decisions.map((d) => d.cost)))}%</b><span>accuracy</span></div>
        <div className="tile"><b>{(total(decisions) / hands).toFixed(2)}</b><span>points given up a hand</span></div>
      </div>

      <AccuracyChart games={games} />
      <SkillTable title="Where your points go" skills={skills.map((s) => ({ ...s, name: SKILL_NAMES[s.skill] }))} format={(cost) => cost.toFixed(1)} />
      {skills[0].cost > 0.5 && <p><b>Work on:</b> {SKILL_NAMES[skills[0].skill].toLowerCase()}. {TIPS[skills[0].skill]}</p>}

      <h2>Your calls</h2>
      {calls === 0 ? <p>You have not named trump yet.</p> : (
        <table className="data">
          <tbody>
            <tr><th scope="row">Hands you called</th><td>{percent(calls / hands)}</td><td>{calls} of {hands}</td></tr>
            <tr><th scope="row">Made</th><td>{percent(sum(games, (g) => g.callsMade) / calls)}</td><td>{sum(games, (g) => g.callsMade)}</td></tr>
            <tr><th scope="row">Euchred</th><td>{percent(sum(games, (g) => g.callsEuchred) / calls)}</td><td>{sum(games, (g) => g.callsEuchred)}</td></tr>
            <tr><th scope="row">Went alone</th><td>{percent(sum(games, (g) => g.loners) / calls)}</td><td>{sum(games, (g) => g.lonersSwept)} of {sum(games, (g) => g.loners)} swept</td></tr>
          </tbody>
        </table>
      )}

      <GameList games={games} kept={kept} reviewPage="review" />
      <ClearRecord name="euchre" onClear={() => { euchreStore.clear(); setGames([]); setKept(new Set()); }} />
    </main>
  );
}

function total(decisions: DecisionLog[]): number {
  return decisions.reduce((n, d) => n + d.cost, 0);
}
