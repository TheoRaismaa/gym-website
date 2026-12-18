import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { midnight, showDay } from '../domain/dates';
import { axisTicks, type Point } from '../domain/progress';

const HEIGHT = 200;
const TOP = 10;
const BOTTOM = 26;
const RIGHT = 12;

const format = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 1 });

/**
 * One series over time, as a line or as weekly columns. The line above the chart reads out the
 * chosen point, the latest one by default: it stays visible next to a finger, unlike a tooltip.
 */
export function Chart({ points, kind, unit, label, dayLabel = (day) => showDay(day) }: {
  points: Point[]; kind: 'line' | 'columns'; unit: string; label: string; dayLabel?: (day: string) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [picked, setPicked] = useState<number | null>(null);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, entry.contentRect.width)));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const last = points.length - 1;
  const index = Math.min(picked ?? last, last);
  const current = points[index];
  const values = points.map((p) => p.value);
  // Columns show amounts by their length, so they must start at 0. A line may zoom in.
  const ticks = axisTicks(kind === 'columns' ? 0 : Math.min(...values), Math.max(...values, kind === 'columns' ? 1 : 0));
  const left = 14 + 8 * Math.max(...ticks.map((t) => format(t).length));
  const inner = width - left - RIGHT;
  const y = (value: number) => TOP + (HEIGHT - TOP - BOTTOM) * (1 - (value - ticks[0]) / (ticks.at(-1)! - ticks[0]));

  const slot = inner / points.length;
  const times = points.map((p) => midnight(p.day));
  const span = times[last] - times[0];
  const x = (i: number) => {
    if (kind === 'columns') return left + slot * (i + 0.5);
    return span ? left + 6 + ((inner - 12) * (times[i] - times[0])) / span : left + inner / 2;
  };
  const bar = Math.min(24, Math.max(1, slot - 2));

  const choose = (event: PointerEvent) => {
    const at = event.clientX - box.current!.getBoundingClientRect().left;
    setPicked(points.reduce((best, _, i) => (Math.abs(x(i) - at) < Math.abs(x(best) - at) ? i : best), 0));
  };
  const keys = (event: KeyboardEvent) => {
    const next = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setPicked(Math.max(0, Math.min(last, next)));
  };
  const read = `${format(current.value)} ${unit}`;

  return (
    <div className="chart">
      <p><strong className="chart-value">{read}</strong> <span className="muted small">{dayLabel(current.day)}</span></p>
      <div ref={box} className="plot" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={last} aria-valuenow={index}
        aria-valuetext={`${read}, ${dayLabel(current.day)}`} onKeyDown={keys} onPointerDown={choose} onPointerMove={choose}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setPicked(null)}>
        <svg width={width} height={HEIGHT} aria-hidden="true">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={left} x2={width - RIGHT} y1={y(t)} y2={y(t)} className="grid" />
              <text x={left - 8} y={y(t) + 4} textAnchor="end">{format(t)}</text>
            </g>
          ))}
          {kind === 'columns' ? points.map((p, i) => {
            const top = y(p.value);
            const r = Math.min(4, bar / 2, HEIGHT - BOTTOM - top);
            return p.value > 0 && (
              <path key={p.day} className={i === index ? 'mark' : 'mark other'}
                d={`M${x(i) - bar / 2} ${HEIGHT - BOTTOM}V${top + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${HEIGHT - BOTTOM}z`} />
            );
          }) : (
            <>
              <line x1={x(index)} x2={x(index)} y1={TOP} y2={HEIGHT - BOTTOM} className="cross" />
              <path className="line" d={points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.value)}`).join('')} />
              {points.map((p, i) => (i === index || points.length <= 12) && (
                <circle key={i} cx={x(i)} cy={y(p.value)} r={i === index ? 6 : 4} className="dot" />
              ))}
            </>
          )}
          <text x={last > 0 ? left : x(0)} y={HEIGHT - 6} textAnchor={last > 0 ? 'start' : 'middle'}>{showDay(points[0].day, { day: 'numeric', month: 'short' })}</text>
          {last > 0 && <text x={width - RIGHT} y={HEIGHT - 6} textAnchor="end">{showDay(points[last].day, { day: 'numeric', month: 'short' })}</text>}
        </svg>
      </div>
      <details>
        <summary className="small muted">Show as a table</summary>
        <table>
          <thead><tr><th scope="col">Date</th><th scope="col">{unit}</th></tr></thead>
          <tbody>{points.map((p, i) => <tr key={i}><td>{dayLabel(p.day)}</td><td>{format(p.value)}</td></tr>).reverse()}</tbody>
        </table>
      </details>
    </div>
  );
}
