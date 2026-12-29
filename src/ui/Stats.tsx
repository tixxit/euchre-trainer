/** The player's record: results, accuracy over time, and which skills cost the most. */
import { useState } from 'react';
import { percent } from '../ai/explain';
import { accuracy, SKILL_NAMES, type Skill } from '../ai/grade';
import { personaById } from '../ai/personas';
import { clearHistory, loadGames, loadSummaries, type DecisionLog, type GameSummary } from '../app/storage';
import { LineChart } from './LineChart';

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
  const [games, setGames] = useState(loadSummaries);
  const [kept, setKept] = useState(() => new Set(loadGames().map((g) => g.id)));
  const [confirming, setConfirming] = useState(false);
  if (games.length === 0) {
    return (
      <main className="page">
        <h1>Your record</h1>
        <p>Finish a game and it will show up here, with your accuracy and the habits that cost you points.</p>
        <a className="btn primary" href="#/home">Deal a game</a>
      </main>
    );
  }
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
  const inOrder = [...games].reverse();
  return (
    <main className="page stats">
      <h1>Your record</h1>
      <div className="tiles">
        <div className="tile"><b>{wins}–{games.length - wins}</b><span>won and lost</span></div>
        <div className="tile"><b>{Math.round(accuracy(decisions.map((d) => d.cost)))}%</b><span>accuracy</span></div>
        <div className="tile"><b>{(total(decisions) / hands).toFixed(2)}</b><span>points given up a hand</span></div>
      </div>

      {inOrder.length >= 3 && (
        <section>
          <h2>Accuracy by game</h2>
          <LineChart
            points={inOrder.map((g, i) => ({ x: i, y: g.accuracy, label: `Game ${i + 1}: ${Math.round(g.accuracy)}%, ${g.won ? 'won' : 'lost'} ${g.scores[0]}–${g.scores[1]}` }))}
            min={50}
            max={100}
            baseline={50}
            ticks={[{ value: 50, label: '50%' }, { value: 75, label: '75%' }, { value: 100, label: '100%' }]}
            from="First"
            to="Latest"
            description="Your accuracy in each game, oldest first. The game list below has the numbers."
          />
        </section>
      )}

      <h2>Where your points go</h2>
      <table className="data">
        <thead><tr><th scope="col">Skill</th><th scope="col">Choices</th><th scope="col">Accuracy</th><th scope="col">Given up</th></tr></thead>
        <tbody>
          {skills.map((s) => (
            <tr key={s.skill}><th scope="row">{SKILL_NAMES[s.skill]}</th><td>{s.n}</td><td>{Math.round(s.accuracy)}%</td><td>{s.cost.toFixed(1)}</td></tr>
          ))}
        </tbody>
      </table>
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

      <h2>Games</h2>
      <ol className="hand-list">
        {games.map((g) => {
          const body = (
            <>
              <span className="moment-text">
                {g.won ? 'Won' : 'Lost'} {g.scores[0]}–{g.scores[1]} with {personaById(g.players[2]).name}
                <small>{new Date(g.finishedAt).toLocaleDateString()} · against {personaById(g.players[1]).name} and {personaById(g.players[3]).name}</small>
              </span>
              <span className="num">{Math.round(g.accuracy)}%</span>
            </>
          );
          return <li key={g.id}>{kept.has(g.id) ? <a href={`#/review/${g.id}`}>{body}</a> : <span className="row">{body}</span>}</li>;
        })}
      </ol>
      {confirming ? (
        <p>
          This deletes every game and statistic on this device.{' '}
          <button type="button" className="btn danger" onClick={() => { clearHistory(); setGames([]); setKept(new Set()); }}>Delete it all</button>{' '}
          <button type="button" className="btn" onClick={() => setConfirming(false)}>Keep it</button>
        </p>
      ) : (
        <button type="button" className="link" onClick={() => setConfirming(true)}>Clear your record</button>
      )}
    </main>
  );
}

function total(decisions: DecisionLog[]): number {
  return decisions.reduce((n, d) => n + d.cost, 0);
}
