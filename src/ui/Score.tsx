/** The scoreboard, kept the traditional way: on pairs of fives. */

/** Pip positions on a five, as percentages of the card. */
const PIPS = [
  { x: 30, y: 24 },
  { x: 70, y: 24 },
  { x: 50, y: 50 },
  { x: 30, y: 76 },
  { x: 70, y: 76 },
];

/** Props of {@link Fives}. */
interface FivesProps {
  points: number;
  target: number;
  side: 'us' | 'them';
}

/** Score shown as pips uncovered on as many fives as the target needs. */
export function Fives({ points, target, side }: FivesProps) {
  const cards = Array.from({ length: Math.ceil(target / 5) }, (_, i) => i);
  return (
    <span className={`fives ${side}`} aria-hidden="true">
      {cards.map((i) => (
        <svg key={i} viewBox="0 0 100 140">
          <rect x="3" y="3" width="94" height="134" rx="12" />
          {PIPS.map((p, j) => {
            const n = i * 5 + j;
            if (n >= target) return null;
            return <circle key={j} className={n < points ? 'on' : 'off'} cx={p.x} cy={p.y * 1.4} r="12" />;
          })}
        </svg>
      ))}
    </span>
  );
}

/** Both teams' scores with their fives. */
export function ScoreBar({ us, them, target }: { us: number; them: number; target: number }) {
  return (
    <div className="scorebar" role="status" aria-label={`You ${us}, them ${them}, playing to ${target}`}>
      <span className="score">
        <span className="score-label">Us</span>
        <b>{us}</b>
        <Fives points={us} target={target} side="us" />
      </span>
      <span className="score">
        <Fives points={them} target={target} side="them" />
        <b>{them}</b>
        <span className="score-label">Them</span>
      </span>
    </div>
  );
}
