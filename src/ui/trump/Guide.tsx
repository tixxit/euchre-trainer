/** Trump: rules, strategy backed by measured figures, and the winning chances at every score. */
import { percent } from '../../ai/explain';
import facts from '../../trump/facts.json';
import { PICK_FEATURES } from '../../trump/picking';
import type { TrumpRules } from '../../trump/rules';
import { HAND_RATES, trumpWinTable } from '../../trump/winprob';

/** What one feature of the picker's five cards adds to the chance of winning the hand. */
const worth = (name: (typeof PICK_FEATURES)[number]): number => facts.pick[PICK_FEATURES.indexOf(name)];

/** Trumps among the first five cards that the table covers. */
const LENGTHS = [1, 2, 3, 4] as const;

/** The guide page for Trump, with winning chances under `rules`. */
export function TrumpGuide({ rules }: { rules: TrumpRules }) {
  const table = trumpWinTable(rules);
  const scores = Array.from({ length: rules.target }, (_, i) => i);
  return (
    <main className="page guide">
      <h1>Playing Trump well</h1>
      <p className="lede">The figures here come from simulated hands with four sound players.</p>

      <h2>The rules in brief</h2>
      <ul>
        <li>Four players in partnerships, with the full deck. Aces are high, and every suit ranks the same way, trump included.</li>
        <li><b>Picking:</b> everyone gets five cards. The player on the dealer’s right names trump from those five alone, and then the rest are dealt, up to thirteen each.</li>
        <li><b>Play:</b> the picker leads, and play goes to the right. Follow suit if you can. Otherwise play anything. The highest trump wins the trick, or the highest card of the suit led if nobody trumped.</li>
        <li><b>Winning:</b> the first side to seven tricks wins the hand and scores 1 point. The first to {rules.target} points wins the game.</li>
        <li><b>Keeping the pick:</b> while the picker’s side wins, the same player picks again. When it loses, the picker becomes the dealer, and the next player to the right picks.</li>
        {rules.sevenStraight && <li><b>Seven straight:</b> taking the first seven tricks without losing one scores 2.</li>}
        {rules.allThirteen && <li><b>All thirteen:</b> after seven straight you play on, and taking every trick scores 3.</li>}
        {rules.weakRedeal && <li><b>Weak hand redeal:</b> with nothing above a ten in the first five cards, the picker can ask for a new deal.</li>}
      </ul>
      <p className="muted">Families play this differently. It is a close relative of Hokm and Court Piece, and the optional rules on the start page are based on theirs.</p>

      <h2>Picking trump</h2>
      <p>Go for length. This is how often the picker’s side wins, by how many cards of the suit are among the first five and how many of those are a jack or better:</p>
      <div className="scroll">
        <table className="data">
          <thead><tr><th scope="col">Trumps</th><th scope="col">No high ones</th><th scope="col">One</th><th scope="col">Two or more</th></tr></thead>
          <tbody>
            {LENGTHS.map((n) => (
              <tr key={n}>
                <th scope="row">{n}</th>
                {facts.byHolding[n].map((p, i) => <td key={i} className={p !== null && p > HAND_RATES.pickerWins ? 'good' : ''}>{p === null ? '–' : percent(p)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">Shaded where it beats the picker’s average of {percent(HAND_RATES.pickerWins)}.</p>
      <ul>
        <li><b>The longest suit is nearly always right.</b> A third trump adds about {percent(worth('trump3') - worth('trump2'))} to your chances, even a small one.</li>
        <li><b>Aces help anywhere.</b> An ace adds about {percent(worth('trumpAce'))} in trump and {percent(worth('sideAces'))} outside it, so don’t name a shorter suit just because it has the ace.</li>
        <li><b>High cards settle ties.</b> Between two suits of the same length, take the one with the better king, queen and jack. Those gain more from being trump than an ace does.</li>
      </ul>

      <h2>Leading</h2>
      <ul>
        <li><b>Draw trump with the highest one left</b> if you have another behind it. Each round takes one from everybody, and your side cards become safer.</li>
        <li><b>As the picker with three or more, lead a small trump</b> when you lack the top one. Keep your good ones for later.</li>
        <li><b>Cash side aces early,</b> while everyone is likely to have the suit.</li>
        <li><b>With no winner to lead,</b> try a long suit, your only card in a suit, or a suit your partner led.</li>
      </ul>

      <h2>Following</h2>
      <ul>
        <li><b>Second to play:</b> play low, unless you have the highest card left. Your partner is still to come.</li>
        <li><b>Third to play:</b> play high enough to make the last player work for it, but not if your partner’s card is just as good.</li>
        <li><b>Last to play:</b> win with the cheapest card that does it, or throw your lowest.</li>
        <li><b>Out of the suit:</b> leave partner’s strong cards alone. Trump over a weak one, or over an opponent, with your smallest.</li>
        <li><b>Throwing cards away:</b> keep a small card or two next to a king or queen.</li>
        <li><b>When they have six tricks,</b> take your sure winners now. There may be no later.</li>
      </ul>

      <h2>What a normal hand looks like</h2>
      <table className="data">
        <tbody>
          <tr><th scope="row">Picker’s side wins</th><td>{percent(HAND_RATES.pickerWins)}</td></tr>
          <tr><th scope="row">Picker’s side takes the first seven</th><td>{percent(HAND_RATES.pickerStraight)}</td></tr>
          <tr><th scope="row">The other side takes the first seven</th><td>{percent(HAND_RATES.othersStraight)}</td></tr>
        </tbody>
      </table>

      <h2>Your chance of winning at each score</h2>
      <p>Playing to {rules.target}, with your side about to pick. Your score runs down the side, theirs along the top.</p>
      <div className="scroll">
        <table className="data heat">
          <thead><tr><th scope="col"><span className="visually-hidden">You, them</span></th>{scores.map((b) => <th key={b} scope="col">{b}</th>)}</tr></thead>
          <tbody>
            {scores.map((a) => (
              <tr key={a}>
                <th scope="row">{a}</th>
                {scores.map((b) => {
                  const p = table.whenPicking(a, b);
                  return <td key={b} style={{ '--p': Math.abs(p - 0.5) * 2, '--side': p >= 0.5 ? 'var(--us)' : 'var(--them)' } as React.CSSProperties}>{Math.round(p * 100)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>How the advice works</h2>
      <p>For each decision, this trainer deals the hidden cards thousands of ways that fit what you know, plays out every option, and counts how often each one wins. It allows for the picker probably being long in trump. Trust a clear verdict, and take a close one as a matter of style.</p>
    </main>
  );
}
