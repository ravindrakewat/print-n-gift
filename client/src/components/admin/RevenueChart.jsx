import React, { useMemo, useState } from 'react';
import { formatINR } from '../../utils/format';

const W = 760;
const H = 260;
const PAD = { top: 16, right: 12, bottom: 28, left: 56 };

const compactINR = (n) => {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(1).replace(/\.0$/, '')}Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1).replace(/\.0$/, '')}L`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
  return `₹${Math.round(n)}`;
};

const niceMax = (v) => {
  if (v <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
};

const dayKey = (d) => {
  // Bucket by India date, matching the server aggregation (Asia/Kolkata).
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
  return ist.toISOString().slice(0, 10);
};

/**
 * Single-series daily revenue bars. One hue, no legend (the panel title names it),
 * hover/focus tooltip per bar, and an equivalent data table for screen readers.
 */
const RevenueChart = ({ data = [], days = 30 }) => {
  const [hover, setHover] = useState(null);

  const series = useMemo(() => {
    const byDay = new Map(data.map((d) => [d._id, d]));
    const out = [];
    const today = new Date();
    for (let i = days - 1; i >= 0; i -= 1) {
      const key = dayKey(new Date(today.getTime() - i * 86400000));
      const hit = byDay.get(key);
      out.push({ key, revenue: hit?.revenue || 0, orders: hit?.orders || 0 });
    }
    return out;
  }, [data, days]);

  const max = niceMax(Math.max(...series.map((s) => s.revenue)));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const step = plotW / series.length;
  const barW = Math.max(2, Math.min(18, step * 0.62));
  const y = (v) => PAD.top + plotH - (v / max) * plotH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const labelEvery = Math.ceil(series.length / 6);
  const total = series.reduce((s, d) => s + d.revenue, 0);
  const fmtDay = (key) => new Date(`${key}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`Daily revenue for the last ${days} days, total ${formatINR(total)}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--ink-100)" strokeWidth="1" />
            <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="13" fill="var(--ink-500)">
              {compactINR(t)}
            </text>
          </g>
        ))}
        {series.map((d, i) => {
          const x = PAD.left + i * step + (step - barW) / 2;
          const h = Math.max(0, plotH - (y(d.revenue) - PAD.top));
          const r = Math.min(4, barW / 2, h);
          return (
            <g key={d.key}>
              {h > 0 && (
                <path
                  d={`M${x},${PAD.top + plotH} V${y(d.revenue) + r} Q${x},${y(d.revenue)} ${x + r},${y(d.revenue)} H${x + barW - r} Q${x + barW},${y(d.revenue)} ${x + barW},${y(d.revenue) + r} V${PAD.top + plotH} Z`}
                  fill={hover === i ? 'var(--brand-900)' : 'var(--brand-700)'}
                />
              )}
              {/* Hit target larger than the bar */}
              <rect
                x={PAD.left + i * step}
                y={PAD.top}
                width={step}
                height={plotH}
                fill="transparent"
                tabIndex={0}
                aria-label={`${fmtDay(d.key)}: ${formatINR(d.revenue)}, ${d.orders} orders`}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
              />
              {i % labelEvery === 0 && (
                <text x={PAD.left + i * step + step / 2} y={H - 8} textAnchor="middle" fontSize="13" fill="var(--ink-500)">
                  {fmtDay(d.key)}
                </text>
              )}
            </g>
          );
        })}
        <line x1={PAD.left} x2={W - PAD.right} y1={PAD.top + plotH} y2={PAD.top + plotH} stroke="var(--ink-200)" strokeWidth="1" />
      </svg>
      {hover !== null && (
        <div
          className="chart-tooltip"
          style={{ left: `${((PAD.left + hover * step + step / 2) / W) * 100}%`, top: `${(y(series[hover].revenue) / H) * 100}%` }}
          role="presentation"
        >
          <strong>{formatINR(series[hover].revenue)}</strong>
          <span>
            {fmtDay(series[hover].key)} · {series[hover].orders} order{series[hover].orders === 1 ? '' : 's'}
          </span>
        </div>
      )}
      <table className="sr-only">
        <caption>Daily revenue</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Revenue</th>
            <th>Orders</th>
          </tr>
        </thead>
        <tbody>
          {series.map((d) => (
            <tr key={d.key}>
              <td>{fmtDay(d.key)}</td>
              <td>{formatINR(d.revenue)}</td>
              <td>{d.orders}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default RevenueChart;
