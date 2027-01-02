/** The player's record at Trump: results, accuracy over time, and which skills cost the most. */
import { useState } from 'react';
import { percent } from '../../ai/explain';
import { trumpStore, type HandCount, type TrumpSummary } from '../../app/trump';
import { accuracy, TRUMP_SKILL_NAMES, type TrumpSkill } from '../../trump/grade';
import { AccuracyChart, ClearRecord, EmptyRecord, GameList, SkillTable } from '../RecordParts';

/** What to work on, by skill. */
const TIPS: Record<TrumpSkill, string> = {
  picking: 'Go for length first, and let high cards settle ties. The Guide has the odds.',
  leading: 'Cash side aces while everyone can follow, and draw trump with the highest one left.',
  following: 'In second seat play low unless you have a sure winner. In third, play high enough to matter.',
  void: 'Leave partner’s strong cards alone, and trump in with the smallest one that wins.',
};

/** Adds up one kind of hand over several games. */
function add(games: TrumpSummary[], pick: (g: TrumpSummary) => HandCount): HandCount {
  return games.reduce((sum, g) => ({ played: sum.played + pick(g).played, won: sum.won + pick(g).won }), { played: 0, won: 0 });
}

/** The record page. */
export function TrumpStats() {
  const [games, setGames] = useState(() => trumpStore.loadSummaries());
  const [kept, setKept] = useState(() => new Set(trumpStore.loadGames().map((g) => g.id)));
  if (games.length === 0) return <EmptyRecord />;
  const decisions = games.flatMap((g) => g.decisions);
  const picks = [
    { name: 'You picked', ...add(games, (g) => g.youPicked) },
    { name: 'Partner picked', ...add(games, (g) => g.partnerPicked) },
    { name: 'They picked', ...add(games, (g) => g.theyPicked) },
  ];
  const hands = picks.reduce((n, p) => n + p.played, 0);
  const total = decisions.reduce((n, d) => n + d.cost, 0);
  const skills = (Object.keys(TRUMP_SKILL_NAMES) as TrumpSkill[])
    .map((skill) => {
      const costs = decisions.filter((d) => d.skill === skill).map((d) => d.cost);
      return { skill, name: TRUMP_SKILL_NAMES[skill], n: costs.length, accuracy: accuracy(costs), cost: costs.reduce((a, b) => a + b, 0) };
    })
    .filter((s) => s.n > 0)
    .sort((a, b) => b.cost - a.cost);
  const wins = games.filter((g) => g.won).length;
  return (
    <main className="page stats">
      <h1>Your record at Trump</h1>
      <div className="tiles">
        <div className="tile"><b>{wins}–{games.length - wins}</b><span>won and lost</span></div>
        <div className="tile"><b>{Math.round(accuracy(decisions.map((d) => d.cost)))}%</b><span>accuracy</span></div>
        <div className="tile"><b>{percent(total / hands)}</b><span>of a hand given up, each hand</span></div>
      </div>
      <AccuracyChart games={games} />
      <SkillTable title="Where your hands go" skills={skills} format={(cost) => cost.toFixed(1)} />
      {skills.length > 0 && skills[0].cost > 0.25 && <p><b>Work on:</b> {skills[0].name.toLowerCase()}. {TIPS[skills[0].skill]}</p>}

      <h2>Hands by who picked trump</h2>
      <table className="data">
        <thead><tr><th scope="col">Picker</th><th scope="col">Hands</th><th scope="col">Your side won</th></tr></thead>
        <tbody>
          {picks.map((p) => (
            <tr key={p.name}><th scope="row">{p.name}</th><td>{p.played}</td><td>{p.played === 0 ? '–' : percent(p.won / p.played)}</td></tr>
          ))}
        </tbody>
      </table>

      <GameList games={games} kept={kept} reviewPage="trump-review" />
      <ClearRecord name="Trump" onClear={() => { trumpStore.clear(); setGames([]); setKept(new Set()); }} />
    </main>
  );
}
