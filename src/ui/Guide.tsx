/** Rules, strategy backed by measured figures, and the winning chances at every score. */
import { trained } from '../ai/bidding';
import { percent, signed } from '../ai/explain';
import { factsFor } from '../ai/facts';
import { winTable } from '../ai/winprob';
import type { Rules } from '../engine/rules';
import { SuitIcon } from './Cards';

const SEATS = ['Left of dealer', 'Dealer’s partner', 'Right of dealer', 'Dealer'];

/** Index of the "same colour as the turned-down suit" weight in the calling models. */
const NEXT = 15;

/** The guide page. Its figures and advice follow the Canadian loner rule when `rules` include it. */
export function Guide({ rules }: { rules: Rules }) {
  const facts = factsFor(rules);
  const canadian = rules.canadianLoner;
  const calls = trained['plain-stick'].model.call;
  const table = winTable(rules);
  const scores = Array.from({ length: rules.target }, (_, i) => i);
  return (
    <main className="page guide">
      <h1>Playing euchre well</h1>
      <p className="lede">The figures here come from simulated hands with four sound players, under {canadian ? 'Canadian' : 'stick-the-dealer'} rules.</p>

      <h2>The cards you can’t see</h2>
      <p>
        Most of the cards are hidden, so even the best play can lose. But euchre is a small game, and that makes the odds measurable. For each decision, this trainer deals the hidden cards thousands of ways that fit what you know, plays out every option, and compares how often each one wins. Trust a clear verdict, and take a close one as a matter of style.
      </p>

      <h2>Calling in the first round</h2>
      <p>What matters most is where the upcard goes. This is what ordering up is worth, on average, by how many trump you would hold:</p>
      <div className="scroll">
        <table className="data">
          <thead>
            <tr><th scope="col">Seat</th><th scope="col">2 trump</th><th scope="col">3 trump</th><th scope="col">4 trump</th></tr>
          </thead>
          <tbody>
            {SEATS.map((name, p) => (
              <tr key={name}>
                <th scope="row">{name}{canadian && p === 1 && ', alone'}</th>
                {[2, 3, 4].map((n) => {
                  const f = facts.callByTrump[p][n];
                  return (
                    <td key={n} className={f.call > f.pass ? 'good' : ''}>
                      {signed(f.call)}<small>pass {signed(f.pass)}</small>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">Shaded where calling beats passing on average. The dealer’s count includes the upcard.</p>
      <ul>
        {canadian ? (
          <>
            <li><b>Dealer:</b> pick it up with three trump, nearly always. With two, pick it up if one is the right bower. Otherwise it is close.</li>
            <li><b>Dealer’s partner:</b> ordering up means going alone, and the upcard sits out with the dealer. With three trump, go if you have the right bower or an outside ace. With four, nearly always go. With two, nearly always pass.</li>
          </>
        ) : (
          <>
            <li><b>Dealer:</b> pick it up with three trump, nearly always. With two, you need a bower and outside help.</li>
            <li><b>Dealer’s partner:</b> the upcard joins your side, so two good trump and an ace are often enough.</li>
          </>
        )}
        <li><b>Either opponent:</b> you are handing the dealer a trump. Three middling trump is about break-even, so have a bower or outside aces too.</li>
      </ul>

      <h2>Calling in the second round</h2>
      <p>
        “Next” is the suit of the same colour as the one turned down. If <SuitIcon suit={2} /> was turned down, next is <SuitIcon suit={1} />. In our {canadian && 'stick-the-dealer '}simulations, next is worth <b>{signed(calls[4][NEXT])}</b> points to the seat left of the dealer compared with another suit on equal cards, and <b>{signed(calls[5][NEXT])}</b> to the dealer’s partner. Left of the dealer, lean towards next. As the dealer’s partner, cross to the other colour.
      </p>

      <h2>Going alone</h2>
      <p>Going alone pays off more often than it feels like it should. A lone sweep pays 4 instead of 2, while falling short still pays 1. These are the dealer’s averages with each holding:</p>
      <div className="scroll">
        <table className="data">
          <thead><tr><th scope="col">Trump held</th><th scope="col">Sweeps alone</th><th scope="col">Alone</th><th scope="col">With partner</th></tr></thead>
          <tbody>
            {facts.lone.map((l) => (
              <tr key={l.holding}>
                <th scope="row">{l.holding}</th>
                <td>{percent(l.sweep)}</td>
                <td className={l.alone > l.partner ? 'good' : ''}>{signed(l.alone)}</td>
                <td className={l.partner >= l.alone ? 'good' : ''}>{signed(l.partner)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Playing the cards</h2>
      <ul>
        <li><b>You called:</b> lead your sure trump first. Every trump you draw is one that cannot beat your aces.</li>
        <li><b>Partner called:</b> lead your best trump early on. After the first couple of tricks, only lead trump that is sure to win.</li>
        <li><b>Defending:</b> lead an ace while everyone can still follow. With none, a lone low card sets up a void.</li>
        <li><b>Partner is winning the trick:</b> leave it alone, unless their card is weak and someone is still to play.</li>
        <li><b>Out of the suit led:</b> trump in with the smallest one that does the job.</li>
        <li><b>As dealer:</b> bury a lone low card, so you can trump that suit later.</li>
        <li><b>Throwing cards away:</b> keep aces, and keep a small card next to a king.</li>
      </ul>

      <h2>What a normal hand looks like</h2>
      <table className="data">
        <tbody>
          <tr><th scope="row">Dealer’s side scores</th><td>{percent(facts.dealerScores)}</td></tr>
          <tr><th scope="row">Caller is euchred</th><td>{percent(facts.euchred)}</td></tr>
          <tr><th scope="row">Caller takes all five</th><td>{percent(facts.swept)}</td></tr>
          <tr><th scope="row">Upcard is ordered or picked up</th><td>{percent(facts.callers.slice(0, 4).reduce((a, b) => a + b, 0))}</td></tr>
        </tbody>
      </table>

      <h2>Your chance of winning at each score</h2>
      <p>Playing to {rules.target}, with your side about to deal. Your score runs down the side, theirs along the top.</p>
      <div className="scroll">
        <table className="data heat">
          <thead><tr><th scope="col"><span className="visually-hidden">You, them</span></th>{scores.map((b) => <th key={b} scope="col">{b}</th>)}</tr></thead>
          <tbody>
            {scores.map((a) => (
              <tr key={a}>
                <th scope="row">{a}</th>
                {scores.map((b) => {
                  const p = table.whenDealing(a, b);
                  return <td key={b} style={{ '--p': Math.abs(p - 0.5) * 2, '--side': p >= 0.5 ? 'var(--us)' : 'var(--them)' } as React.CSSProperties}>{Math.round(p * 100)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>The rules in brief</h2>
      <ul>
        <li>Four players in partnerships, five cards each, from a deck of nines to aces. One card is turned up.</li>
        <li><b>Round one:</b> in turn, pass or order the upcard’s suit as trump. The dealer then takes that card and buries another.</li>
        <li><b>Round two:</b> if everyone passed, name any other suit. When the dealer is stuck, they must choose.</li>
        <li><b>Trump ranks</b> right bower (jack of trump), left bower (the other jack of that colour), ace, king, queen, ten, nine. The left bower counts as a trump, not as its printed suit.</li>
        <li>Follow suit if you can. Otherwise play anything.</li>
        <li><b>Scoring:</b> 1 point for three or four tricks, 2 for all five, 4 for all five alone. If the callers take fewer than three, they are euchred and the other side scores 2.</li>
        <li><b>Joker (Benny):</b> the highest trump of all. If it is turned up, the suit it stands for is picked at random, as if the dealer had named one blind.</li>
        <li><b>Canadian loner:</b> if you order up your partner’s deal, you play it alone.</li>
        <li><b>Defend alone:</b> against a loner, one defender may play without a partner. A euchre then pays 4.</li>
      </ul>
    </main>
  );
}
