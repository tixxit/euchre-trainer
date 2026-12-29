/** A small single-series line chart with a readout on hover, touch or arrow keys. */
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

/** One point of a {@link LineChart}. */
export interface ChartPoint {
  x: number;
  y: number;
  /** Text shown when the point is picked out. */
  label: string;
  /** Half-width of the error band, if known. */
  error?: number;
}

/** Props of {@link LineChart}. */
interface LineChartProps {
  points: ChartPoint[];
  /** Range of the vertical axis. */
  min: number;
  max: number;
  /** Value of the emphasised horizontal line. */
  baseline: number;
  /** Values to draw gridlines at, with their labels. */
  ticks: { value: number; label: string }[];
  /** Labels under the axis at its start and end. */
  from: string;
  to: string;
  /** Describes the chart to screen readers. */
  description: string;
}

const H = 200;
const PAD = { left: 48, right: 14, top: 12, bottom: 26 };

/** Draws the chart; the picked-out point's label appears above the plot. */
export function LineChart({ points, min, max, baseline, ticks, from, to, description }: LineChartProps) {
  const [picked, setPicked] = useState<number | null>(null);
  // Drawn at the width it is shown, so that text keeps its size on a phone.
  const figure = useRef<HTMLElement>(null);
  const [W, setWidth] = useState(600);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(Math.max(entry.contentRect.width, 200)));
    if (figure.current) watch.observe(figure.current);
    return () => watch.disconnect();
  }, []);
  if (points.length === 0) return null;
  const x0 = points[0].x;
  const x1 = points[points.length - 1].x;
  const sx = (x: number): number => PAD.left + ((x - x0) / Math.max(x1 - x0, 1e-9)) * (W - PAD.left - PAD.right);
  const sy = (y: number): number => PAD.top + ((max - Math.min(Math.max(y, min), max)) / (max - min)) * (H - PAD.top - PAD.bottom);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`).join('');
  const band = points.some((p) => p.error)
    ? `${points.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.x)} ${sy(p.y + (p.error ?? 0))}`).join('')}${[...points].reverse().map((p) => `L${sx(p.x)} ${sy(p.y - (p.error ?? 0))}`).join('')}Z`
    : null;
  const pick = (e: PointerEvent<SVGSVGElement>): void => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(sx(p.x) - x) < Math.abs(sx(points[best].x) - x)) best = i;
    });
    setPicked(best);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const at = picked ?? points.length - 1;
    setPicked(Math.min(Math.max(at + (e.key === 'ArrowRight' ? 1 : -1), 0), points.length - 1));
  };
  const shown = picked ?? points.length - 1;
  return (
    <figure className="chart" ref={figure}>
      <figcaption aria-live="polite">{points[Math.min(shown, points.length - 1)].label}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={description} tabIndex={0} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setPicked(null)} onKeyDown={onKey}>
        {ticks.map((t) => (
          <g key={t.value}>
            <line className={t.value === baseline ? 'base' : 'grid'} x1={PAD.left} x2={W - PAD.right} y1={sy(t.value)} y2={sy(t.value)} />
            <text x={PAD.left - 8} y={sy(t.value) + 4} textAnchor="end">{t.label}</text>
          </g>
        ))}
        {band && <path className="band" d={band} />}
        <path className="line" d={path} />
        {picked !== null && picked < points.length && <line className="cross" x1={sx(points[picked].x)} x2={sx(points[picked].x)} y1={PAD.top} y2={H - PAD.bottom} />}
        <circle className="dot" r="5" cx={sx(points[Math.min(shown, points.length - 1)].x)} cy={sy(points[Math.min(shown, points.length - 1)].y)} />
        <text x={PAD.left} y={H - 6}>{from}</text>
        <text x={W - PAD.right} y={H - 6} textAnchor="end">{to}</text>
      </svg>
    </figure>
  );
}
