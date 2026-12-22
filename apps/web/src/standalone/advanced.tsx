/**
 * Charts for the advanced modules: longitudinal strength, KN cross curves,
 * the weather criterion figure and the intact/damaged GZ overlay.
 */

import {
  bendingDistribution,
  shearDistribution,
  type GzPoint,
  type KnCurve,
  type StrengthResult,
  type WeatherResult,
} from '@dock/shared';
import { fmt } from './charts.js';
import { LinePlot } from './plot.js';

const M = { l: 56, r: 18, t: 16, b: 26 };


// ---------------------------------------------------------------------------
// Longitudinal strength
// ---------------------------------------------------------------------------

export function StrengthCharts(props: {
  result: StrengthResult;
  lpp: number;
  envelope: { permHog: number; permSag: number; permShear: number };
}) {
  const { result, lpp, envelope: v } = props;
  const st = result.stations.filter((_, i, a) => i % 2 === 0 || i === a.length - 1);
  const line = (f: (s: (typeof st)[number]) => number) => st.map((s) => ({ x: s.x, y: f(s) }));
  const common = { xLabel: '船尾垂線から m', yDigits: 0, height: 200 };
  return (
    <>
      <LinePlot
        {...common} title="曲げモーメント" sub="上がサギング" yLabel="t·m"
        series={[
          { name: '現在', cls: 's1', area: true, points: line((s) => s.moment) },
          { name: '許容サギング', cls: 'lim', dashed: true, points: line((s) => v.permSag * bendingDistribution(s.x, lpp)) },
          { name: '許容ホギング', cls: 'lim', dashed: true, points: line((s) => -v.permHog * bendingDistribution(s.x, lpp)) },
        ]}
      />
      <LinePlot
        {...common} title="せん断力" yLabel="t"
        series={[
          { name: '現在', cls: 's1', area: true, points: line((s) => s.shear) },
          { name: '許容 +', cls: 'lim', dashed: true, points: line((s) => v.permShear * shearDistribution(s.x, lpp)) },
          { name: '許容 −', cls: 'lim', dashed: true, points: line((s) => -v.permShear * shearDistribution(s.x, lpp)) },
        ]}
      />
      <LinePlot
        {...common} title="重量と浮力の分布" yLabel="t/m" yDigits={1}
        series={[
          { name: '浮力', cls: 's1', area: true, points: line((s) => s.buoyancy) },
          { name: '重量', cls: 's2', points: line((s) => s.weight) },
        ]}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// KN cross curves
// ---------------------------------------------------------------------------

export function KnChart(props: { curves: KnCurve[] }) {
  const { curves } = props;
  if (!curves.length || !curves[0].points.length) return null;
  const W = 620;
  const H = 300;
  const disps = curves[0].points.map((p) => p.displacement);
  const dMin = disps[0];
  const dMax = disps[disps.length - 1];
  const knMax = Math.max(...curves.flatMap((c) => c.points.map((p) => p.kn)));
  const px = (d: number) => M.l + ((W - M.l - M.r - 34) * (d - dMin)) / (dMax - dMin);
  const py = (kn: number) => H - M.b - ((H - M.b - M.t) * kn) / (knMax * 1.06);

  return (
    <figure className="chart">
      <figcaption>
        <span className="chart-title">KN 交差曲線</span>
        <span className="chart-sub">GZ = KN − KG·sinφ で任意条件へ換算</span>
      </figcaption>
      <div className="chart-frame">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="KN交差曲線。排水量に対する各傾斜角のKN値">
          {[0.25, 0.5, 0.75, 1].map((f) => (
            <g key={f}>
              <line x1={M.l} y1={py(knMax * f)} x2={W - M.r} y2={py(knMax * f)} className="grid" />
              <text x={M.l - 8} y={py(knMax * f) + 4} className="tick" textAnchor="end">
                {fmt(knMax * f, 1)}
              </text>
            </g>
          ))}
          <line x1={M.l} y1={py(0)} x2={W - M.r} y2={py(0)} className="axis" />
          {curves.map((c, i) => {
            const d = c.points
              .map((p, j) => `${j === 0 ? 'M' : 'L'}${px(p.displacement).toFixed(1)},${py(p.kn).toFixed(1)}`)
              .join(' ');
            const last = c.points[c.points.length - 1];
            return (
              <g key={c.heelDeg}>
                <path
                  d={d}
                  className="kn-line"
                  style={{ opacity: 0.45 + (0.55 * (i + 1)) / curves.length }}
                />
                <text x={px(last.displacement) + 6} y={py(last.kn) + 4} className="tick kn-tag">
                  {c.heelDeg}°
                </text>
              </g>
            );
          })}
          <text x={M.l} y={H - 8} className="tick">{fmt(dMin / 1000, 1)}k t</text>
          <text x={W - M.r - 34} y={H - 8} className="tick" textAnchor="end">{fmt(dMax / 1000, 1)}k t</text>
          <text x={M.l - 8} y={M.t + 2} className="tick unit" textAnchor="end">m</text>
        </svg>
      </div>
      <div className="chart-readout">
        <span className="note">自由トリム・KG = 0(キール基準)で解いた交差曲線。曲線ラベルは傾斜角。</span>
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Weather criterion figure
// ---------------------------------------------------------------------------

export function WeatherFigure(props: { gz: GzPoint[]; weather: WeatherResult }) {
  const { gz, weather: w } = props;
  if (!w.applicable) return null;
  const W = 620;
  const H = 260;
  const maxA = Math.min(gz[gz.length - 1].heelDeg, Math.max(60, w.phi2 + 5));
  const minA = Math.min(0, w.phiWindward) - 2;
  const gzMax = Math.max(...gz.map((p) => p.gz), w.lw2) * 1.1;
  const gzMin = Math.min(0, -gzAtSigned(gz, Math.abs(minA))) - 0.1;
  const px = (a: number) => M.l + ((W - M.l - M.r) * (a - minA)) / (maxA - minA);
  const py = (v: number) => H - M.b - ((H - M.b - M.t) * (v - gzMin)) / (gzMax - gzMin);

  // signed GZ for the windward side: GZ(−φ) = −GZ(φ)
  function gzAtSigned(points: GzPoint[], deg: number): number {
    for (let i = 0; i < points.length - 1; i++) {
      if (points[i + 1].heelDeg >= deg) {
        const a = points[i];
        const b = points[i + 1];
        const t = (deg - a.heelDeg) / (b.heelDeg - a.heelDeg);
        return a.gz + t * (b.gz - a.gz);
      }
    }
    return points[points.length - 1].gz;
  }
  const gzSigned = (deg: number) => (deg >= 0 ? gzAtSigned(gz, deg) : -gzAtSigned(gz, -deg));

  const samples: { a: number; v: number }[] = [];
  for (let a = minA; a <= maxA + 1e-9; a += 1) samples.push({ a, v: gzSigned(a) });
  const curvePath = samples
    .map((s, i) => `${i === 0 ? 'M' : 'L'}${px(s.a).toFixed(1)},${py(s.v).toFixed(1)}`)
    .join(' ');

  const areaPath = (from: number, to: number): string => {
    const pts: string[] = [`M${px(from).toFixed(1)},${py(w.lw2).toFixed(1)}`];
    for (let a = from; a <= to + 1e-9; a += 0.5) {
      pts.push(`L${px(a).toFixed(1)},${py(gzSigned(a)).toFixed(1)}`);
    }
    pts.push(`L${px(to).toFixed(1)},${py(w.lw2).toFixed(1)} Z`);
    return pts.join(' ');
  };

  return (
    <figure className="chart">
      <figcaption>
        <span className="chart-title">気象基準</span>
        <span className="chart-sub">IS Code 2008 A/2.3 — 突風てこ lw2 との面積比較</span>
      </figcaption>
      <div className="chart-frame">
        <svg viewBox={`0 0 ${W} ${H}`} role="img"
          aria-label={`気象基準の図。面積b ${fmt(w.areaB, 3)}、面積a ${fmt(w.areaA, 3)} メートルラジアン`}>
          <line x1={M.l} y1={py(0)} x2={W - M.r} y2={py(0)} className="axis" />
          <line x1={px(0)} y1={M.t} x2={px(0)} y2={H - M.b} className="grid" />
          <path d={areaPath(w.phiWindward, w.phi0)} className="area-a" />
          <path d={areaPath(w.phi0, w.phi2)} className="area-b" />
          <line x1={M.l} y1={py(w.lw1)} x2={W - M.r} y2={py(w.lw1)} className="lever lw1" />
          <line x1={M.l} y1={py(w.lw2)} x2={W - M.r} y2={py(w.lw2)} className="lever lw2" />
          <path d={curvePath} className="gz-line" />
          {[
            { a: w.phiWindward, t: 'φ0−φ1' },
            { a: w.phi0, t: 'φ0' },
            { a: w.phi2, t: 'φ2' },
          ].map((m) => (
            <g key={m.t}>
              <line x1={px(m.a)} y1={M.t} x2={px(m.a)} y2={H - M.b} className="guide" />
              <text x={px(m.a)} y={H - 10} className="tick" textAnchor="middle">{m.t}</text>
            </g>
          ))}
          <text x={W - M.r} y={py(w.lw1) - 4} className="tick lever-tag" textAnchor="end">lw1</text>
          <text x={W - M.r} y={py(w.lw2) - 4} className="tick lever-tag" textAnchor="end">lw2</text>
          <text x={px((w.phiWindward + w.phi0) / 2)} y={py(w.lw2) + 26} className="tick area-tag a" textAnchor="middle">a</text>
          <text x={px((w.phi0 + w.phi2) / 2)} y={py(w.lw2) - 12} className="tick area-tag b" textAnchor="middle">b</text>
        </svg>
      </div>
      <div className="chart-readout">
        <span className="tag">b / a</span>
        <span className="num strong">{Number.isFinite(w.ratio) ? fmt(w.ratio, 2) : '∞'}</span>
        <span className={w.passed ? 'wx-pass' : 'wx-fail'}>{w.passed ? '適合(b ≥ a)' : '不適合(b < a)'}</span>
        <span className="note">
          横揺れ角 φ1 = {fmt(w.phi1, 1)}° · 横揺れ周期 {fmt(w.rollPeriod, 1)} s · 風圧面積 {fmt(w.windage.area, 0)} m²
        </span>
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Intact vs damaged GZ overlay
// ---------------------------------------------------------------------------

export function GzOverlay(props: {
  intact: GzPoint[] | null;
  damaged: GzPoint[];
}) {
  const { intact, damaged } = props;
  const W = 620;
  const H = 240;
  const maxA = damaged[damaged.length - 1].heelDeg;
  const all = [...(intact ?? []), ...damaged];
  const hi = Math.max(0.1, ...all.map((p) => p.gz)) * 1.08;
  const lo = Math.min(0, ...damaged.map((p) => p.gz)) - 0.05;
  const px = (a: number) => M.l + ((W - M.l - M.r) * a) / maxA;
  const py = (v: number) => H - M.b - ((H - M.b - M.t) * (v - lo)) / (hi - lo);
  const path = (pts: GzPoint[]) =>
    pts
      .filter((p) => p.heelDeg <= maxA + 1e-9)
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${px(p.heelDeg).toFixed(1)},${py(p.gz).toFixed(1)}`)
      .join(' ');

  return (
    <figure className="chart">
      <figcaption>
        <span className="chart-title">復原てこ曲線 — 損傷時</span>
        <span className="legend">
          {intact && <span className="legend-item intact">非損傷</span>}
          <span className="legend-item damaged">損傷時</span>
        </span>
      </figcaption>
      <div className="chart-frame">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="非損傷時と損傷時の復原てこ曲線の比較">
          {[0.25, 0.5, 0.75, 1].map((f) => (
            <line key={f} x1={M.l} y1={py(hi * f)} x2={W - M.r} y2={py(hi * f)} className="grid" />
          ))}
          <line x1={M.l} y1={py(0)} x2={W - M.r} y2={py(0)} className="axis" />
          {[15, 30, 45, 60].filter((a) => a < maxA).map((a) => (
            <text key={a} x={px(a)} y={H - 10} className="tick" textAnchor="middle">{a}°</text>
          ))}
          {intact && <path d={path(intact)} className="gz-line intact-line" />}
          <path d={path(damaged)} className="gz-line damaged-line" />
          <text x={M.l - 8} y={M.t + 2} className="tick unit" textAnchor="end">m</text>
        </svg>
      </div>
    </figure>
  );
}
