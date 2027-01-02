/** Parts of the record page shared by every card game the trainer knows. */
import { useState } from 'react';
import type { Scores } from '../engine/game';
import { personaById } from '../ai/personas';
import { LineChart } from './LineChart';

/** What every game summary has in common. */
export interface PlayedGame {
  id: string;
  finishedAt: number;
  won: boolean;
  scores: Scores;
  players: string[];
  accuracy: number;
}

/** How the player does at one skill. */
export interface SkillLine {
  name: string;
  /** Decisions that tested it. */
  n: number;
  accuracy: number;
  cost: number;
}

/** Shown until a first game is finished. */
export function EmptyRecord() {
  return (
    <main className="page">
      <h1>Your record</h1>
      <p>Finish a game and it will show up here, with your accuracy and the habits that cost you.</p>
      <a className="btn primary" href="#/home">Deal a game</a>
    </main>
  );
}

/** Accuracy over time, once there are enough games to show a trend. `games` are newest first. */
export function AccuracyChart({ games }: { games: PlayedGame[] }) {
  if (games.length < 3) return null;
  const inOrder = [...games].reverse();
  return (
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
  );
}

/** Each skill with its accuracy and total cost. */
export function SkillTable({ title, skills, format }: { title: string; skills: SkillLine[]; format: (cost: number) => string }) {
  return (
    <>
      <h2>{title}</h2>
      <table className="data">
        <thead><tr><th scope="col">Skill</th><th scope="col">Choices</th><th scope="col">Accuracy</th><th scope="col">Given up</th></tr></thead>
        <tbody>
          {skills.map((s) => (
            <tr key={s.name}><th scope="row">{s.name}</th><td>{s.n}</td><td>{Math.round(s.accuracy)}%</td><td>{format(s.cost)}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Every finished game; those in `kept` link to their review at `#/<reviewPage>/<id>`. */
export function GameList({ games, kept, reviewPage }: { games: PlayedGame[]; kept: Set<string>; reviewPage: string }) {
  return (
    <>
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
          return <li key={g.id}>{kept.has(g.id) ? <a href={`#/${reviewPage}/${g.id}`}>{body}</a> : <span className="row">{body}</span>}</li>;
        })}
      </ol>
    </>
  );
}

/** Deletes the record of one game after a confirmation. `name` is the game's name in running text. */
export function ClearRecord({ name, onClear }: { name: string; onClear: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <button type="button" className="link" onClick={() => setConfirming(true)}>Clear your record</button>;
  return (
    <p>
      This deletes every finished game of {name} and its statistics on this device.{' '}
      <button type="button" className="btn danger" onClick={onClear}>Delete it all</button>{' '}
      <button type="button" className="btn" onClick={() => setConfirming(false)}>Keep it</button>
    </p>
  );
}
