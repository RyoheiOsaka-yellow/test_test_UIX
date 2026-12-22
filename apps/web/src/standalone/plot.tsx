/** Line plot with a snapping crosshair; one x axis, one y axis. */

import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fmt } from './charts.js';

export interface Series {
  name: string;
  points: { x: number; y: number }[];
  /** css class carrying the stroke colour */
  cls: string;
  dashed?: boolean;
  area?: boolean;
}

export interface PlotProps {
  title: string;
  sub?: string;
  series: Series[];
  xLabel: string;
  yLabel: string;
  xFmt?: (v: number) => string;
  yDigits?: number;
  height?: number;
  xTicks?: number[];
  /** vertical guides */
  marks?: { x: number; label: string; cls?: string }[];
  yMin?: number;
  yMax?: number;
  /** current position, e.g. of a replay */
  cursor?: number | null;
  onPick?: (x: number) => void;
  footer?: ReactNode;
}

const M = { l: 54, r: 18, t: 14, b: 32 };

export function niceTicks(lo: number, hi: number, n = 5): number[] {
  const raw = (hi - lo) / n || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

export function LinePlot(p: PlotProps) {
  // drawn at its real width, so type stays the same size in any column
  const [W, setW] = useState(560);
  const H = p.height ?? 230;
  const svg = useRef<SVGSVGElement>(null);
  const [hx, setHx] = useState<number | null>(null);
  const clip = useId();
  useLayoutEffect(() => {
    const el = svg.current;
    if (!el) return;
    const fit = () => el.clientWidth > 0 && setW(Math.max(230, el.clientWidth));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const dom = useMemo(() => {
    const xs = p.series.flatMap((s) => s.points.map((q) => q.x));
    const ys = p.series.flatMap((s) => s.points.map((q) => q.y)).filter(Number.isFinite);
    const lo = p.yMin ?? Math.min(0, ...ys);
    const hi = p.yMax ?? Math.max(...ys, lo + 1e-6);
    const pad = (hi - lo) * 0.06;
    return {
      x0: Math.min(...xs), x1: Math.max(...xs),
      y0: p.yMin ?? (lo < 0 ? lo - pad : lo), y1: p.yMax ?? hi + pad,
    };
  }, [p.series, p.yMin, p.yMax]);
  if (!p.series.some((s) => s.points.length > 1)) return null;

  const px = (x: number) => M.l + ((W - M.l - M.r) * (x - dom.x0)) / (dom.x1 - dom.x0 || 1);
  const py = (y: number) => H - M.b - ((H - M.t - M.b) * (y - dom.y0)) / (dom.y1 - dom.y0 || 1);
  const path = (q: { x: number; y: number }[]) =>
    q.filter((a) => Number.isFinite(a.y)).map((a, i) => `${i ? 'L' : 'M'}${px(a.x).toFixed(1)},${py(a.y).toFixed(1)}`).join(' ');
  const near = (q: { x: number; y: number }[], x: number) =>
    q.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
  const at = hx ?? p.cursor ?? null;
  const lead = at === null ? null : near(p.series[0].points, at);
  const locate = (clientX: number) => {
    const r = svg.current!.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * W;
    return dom.x0 + ((vx - M.l) / (W - M.l - M.r)) * (dom.x1 - dom.x0);
  };
  const xf = p.xFmt ?? ((v: number) => fmt(v, 0));
  const d = p.yDigits ?? 1;
  const base = py(Math.max(dom.y0, Math.min(0, dom.y1)));

  return (
    <figure className="chart">
      <figcaption>
        <span className="chart-title">{p.title}</span>
        {p.sub && <span className="chart-sub">{p.sub}</span>}
        {p.series.length > 1 && (
          <span className="legend">
            {p.series.map((s) => <span key={s.name} className={`legend-item ${s.cls}`}>{s.name}</span>)}
          </span>
        )}
      </figcaption>
      <div className="chart-frame">
        <svg
          ref={svg}
          viewBox={`0 0 ${W} ${H}`}
          height={H}
          className="fit"
          role="img"
          aria-label={`${p.title}。横軸 ${p.xLabel}、縦軸 ${p.yLabel}`}
          style={p.onPick ? { cursor: 'ew-resize', touchAction: 'none' } : undefined}
          onPointerMove={(e) => {
            const x = locate(e.clientX);
            setHx(x);
            if (p.onPick && e.buttons) p.onPick(Math.min(dom.x1, Math.max(dom.x0, x)));
          }}
          onPointerDown={(e) => {
            if (!p.onPick) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            p.onPick(Math.min(dom.x1, Math.max(dom.x0, locate(e.clientX))));
          }}
          onPointerLeave={() => setHx(null)}
        >
          <clipPath id={clip}><rect x={M.l} y={M.t - 4} width={W - M.l - M.r} height={H - M.t - M.b + 8} /></clipPath>
          {niceTicks(dom.y0, dom.y1, H > 200 ? 5 : 3).map((v) => (
            <g key={v}>
              <line x1={M.l} x2={W - M.r} y1={py(v)} y2={py(v)} className="grid" />
              <text x={M.l - 8} y={py(v) + 3.5} className="tick" textAnchor="end">
                {Math.abs(v) >= 10000 ? `${fmt(v / 1000, 0)}k` : fmt(v, Math.abs(dom.y1 - dom.y0) < 3 ? 2 : Math.abs(dom.y1 - dom.y0) < 12 ? 1 : 0)}
              </text>
            </g>
          ))}
          {(p.xTicks ?? niceTicks(dom.x0, dom.x1, W < 380 ? 4 : 6)).map((v) => (
            <text key={v} x={px(v)} y={H - 14} className="tick" textAnchor="middle">{xf(v)}</text>
          ))}
          <line x1={M.l} x2={W - M.r} y1={base} y2={base} className="axis" />
          <text x={W - M.r} y={H - 2} className="tick unit" textAnchor="end">{p.xLabel}</text>
          <text x={4} y={M.t - 3} className="tick unit">{p.yLabel}</text>
          <g clipPath={`url(#${clip})`}>
            {p.marks?.map((m) => (
              <g key={m.label}>
                <line x1={px(m.x)} x2={px(m.x)} y1={M.t} y2={H - M.b} className={`guide ${m.cls ?? ''}`} />
                <text x={px(m.x) + (px(m.x) > W * 0.8 ? -4 : 4)} y={M.t + 9} className={`tick ${m.cls ?? ''}`} textAnchor={px(m.x) > W * 0.8 ? 'end' : 'start'}>{m.label}</text>
              </g>
            ))}
            {p.series.map((s) => (
              <g key={s.name}>
                {s.area && s.points.length > 1 && (
                  <path d={`${path(s.points)} L${px(s.points[s.points.length - 1].x)},${base} L${px(s.points[0].x)},${base} Z`} className={`plot-area ${s.cls}`} />
                )}
                <path d={path(s.points)} className={`plot-line ${s.cls}${s.dashed ? ' dashed' : ''}`} />
              </g>
            ))}
            {lead && (
              <>
                <line x1={px(lead.x)} x2={px(lead.x)} y1={M.t} y2={H - M.b} className="crosshair" />
                {p.series.map((s) => {
                  const q = near(s.points, lead.x);
                  return Number.isFinite(q.y) && <circle key={s.name} cx={px(q.x)} cy={py(q.y)} r={4} className={`plot-dot ${s.cls}`} />;
                })}
              </>
            )}
          </g>
        </svg>
      </div>
      <div className="chart-readout">
        {lead ? (
          <>
            <span className="num strong">{xf(lead.x)}</span>
            {p.series.map((s) => {
              const q = near(s.points, lead.x);
              return (
                <span key={s.name} className={`readout-item ${s.cls}`}>
                  <b className="num">{Number.isFinite(q.y) ? fmt(q.y, d) : '—'}</b> {p.series.length > 1 ? s.name : p.yLabel}
                </span>
              );
            })}
          </>
        ) : (
          p.footer ?? <span className="note-l">グラフ上で値を読み取れます</span>
        )}
      </div>
    </figure>
  );
}
