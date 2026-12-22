"use client";

import { useState, type CSSProperties } from "react";

export interface Bar {
  key: string;
  label: string;
  value: number;
}

interface BarChartProps {
  bars: Bar[];
  /** What the chart shows, for screen readers and the table heading. */
  title: string;
  /** Heading of the first table column, such as "Day". */
  unit: string;
  color: string;
  format: (n: number) => string;
  /** Labels under the bars. Without it, every bar is labelled when there are 7 or fewer. */
  axis?: string[];
}

/** One series of bars: the highest is labelled, any bar shows its value on hover or tap, and a table holds every number. */
export function BarChart({ bars, title, unit, color, format, axis }: BarChartProps) {
  const [on, setOn] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const top = bars.reduce((best, b, i) => (b.value > bars[best].value ? i : best), 0);
  const last = bars.length - 1;
  const labels = axis ?? (bars.length <= 7 ? bars.map((b) => b.label) : [bars[0].label, bars[Math.floor(last / 2)].label, bars[last].label]);
  const active = on === null ? null : bars[on];

  return (
    <div className="ch" style={{ "--bar": color } as CSSProperties}>
      <div className="ch-bars" role="img" aria-label={`${title}. Highest: ${bars[top].label}, ${format(bars[top].value)}.`} onPointerLeave={() => setOn(null)}>
        {bars.map((b, i) => {
          const height = `${Math.max(1.5, (Math.max(0, b.value) / max) * 100)}%`;
          return (
            <div key={b.key} className="ch-col" data-on={on === i} onPointerEnter={() => setOn(i)} onClick={() => setOn(i)}>
              <i style={{ height, "--i": i } as CSSProperties} data-zero={b.value <= 0} />
              {i === top && b.value > 0 && on === null && <span style={{ "--h": height } as CSSProperties}>{format(b.value)}</span>}
            </div>
          );
        })}
      </div>
      {active && on !== null && (
        <div className="ch-tip" style={{ "--x": `${((on + 0.5) / bars.length) * 100}%` } as CSSProperties}>
          {active.label}
          <b>{format(active.value)}</b>
        </div>
      )}
      <div className="ch-axis" data-sparse={labels.length !== bars.length} aria-hidden="true">
        {labels.map((l, i) => (
          <span key={i}>{l}</span>
        ))}
      </div>
      <details className="ch-table">
        <summary>Show as a table</summary>
        <div>
          <table>
            <thead>
              <tr>
                <th scope="col">{unit}</th>
                <th scope="col">{title}</th>
              </tr>
            </thead>
            <tbody>
              {bars.map((b) => (
                <tr key={b.key}>
                  <td>{b.label}</td>
                  <td>{format(b.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
