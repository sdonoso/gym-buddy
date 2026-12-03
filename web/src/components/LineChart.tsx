import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

export interface Point {
  date: string;
  value: number;
  detail?: string;
}

const W = 340;
const H = 170;
const PAD = { top: 12, right: 12, bottom: 24, left: 40 };
const LINE = 'var(--ink)'; // single series: ink on the grey card (contrast 14:1)

/** Round axis bounds to "nice" steps so gridlines land on readable numbers. */
function niceScale(min: number, max: number, ticks = 4) {
  if (min === max) {
    const pad = Math.max(1, Math.abs(min) * 0.1);
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const values: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) values.push(+v.toFixed(6));
  return { lo, hi, values };
}

/**
 * Single-series line chart: 2px line, 8px markers, recessive grid,
 * crosshair + pinned readout on hover/touch, arrow keys when focused.
 */
export default function LineChart({
  title,
  latest,
  points,
  format,
  dateLabel: shortDate,
}: {
  title: string;
  /** Caption when nothing is hovered ("latest"). */
  latest: string;
  points: Point[];
  format: (v: number) => string;
  dateLabel: (iso: string) => string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const geo = useMemo(() => {
    const vals = points.map((p) => p.value);
    const { lo, hi, values } = niceScale(Math.min(...vals), Math.max(...vals));
    const innerW = W - PAD.left - PAD.right;
    const innerH = H - PAD.top - PAD.bottom;
    const x = (i: number) => PAD.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
    const y = (v: number) => PAD.top + innerH - ((v - lo) / (hi - lo || 1)) * innerH;
    return { x, y, ticks: values, innerH };
  }, [points]);

  if (points.length === 0) return null;

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${geo.x(i).toFixed(1)},${geo.y(p.value).toFixed(1)}`).join(' ');
  const last = points.length - 1;

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const rect = svgRef.current!.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    points.forEach((_, i) => {
      if (Math.abs(geo.x(i) - px) < Math.abs(geo.x(best) - px)) best = i;
    });
    setActive(best);
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowRight') setActive((a) => Math.min(last, (a ?? -1) + 1));
    if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? last + 1) - 1));
    if (e.key === 'Escape') setActive(null);
  }

  // Hover/touch readout is pinned in the caption (never covers the data on small screens).
  const a = active !== null ? points[active] : null;

  return (
    <figure className="chart">
      <figcaption>
        <span className="muted small">{title}</span>
        <strong>{format(a ? a.value : points[last].value)}</strong>
        <span className="muted small">{a ? `${shortDate(a.date)}${a.detail ? ` · ${a.detail}` : ''}` : latest}</span>
      </figcaption>
      <div className="chart-wrap">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${title}: ${points.map((p) => `${shortDate(p.date)} ${format(p.value)}`).join(', ')}`}
          tabIndex={0}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
        >
          {geo.ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={geo.y(t)} y2={geo.y(t)} className="grid" />
              <text x={PAD.left - 6} y={geo.y(t)} className="axis" textAnchor="end" dominantBaseline="middle">
                {Number.isInteger(t) ? t : t.toFixed(1)}
              </text>
            </g>
          ))}
          <text x={geo.x(0)} y={H - 6} className="axis" textAnchor={points.length === 1 ? 'middle' : 'start'}>
            {shortDate(points[0].date)}
          </text>
          {last > 0 && (
            <text x={geo.x(last)} y={H - 6} className="axis" textAnchor="end">
              {shortDate(points[last].date)}
            </text>
          )}

          {active !== null && (
            <line x1={geo.x(active)} x2={geo.x(active)} y1={PAD.top} y2={PAD.top + geo.innerH} className="crosshair" />
          )}
          <path d={path} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => (
            <circle
              key={i}
              cx={geo.x(i)}
              cy={geo.y(p.value)}
              r={i === active ? 5.5 : 4}
              fill={LINE}
              stroke="var(--card)"
              strokeWidth={2}
            />
          ))}
        </svg>
      </div>
    </figure>
  );
}
