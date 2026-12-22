/** Hull-form design: parameters on the rail, consequences against the baseline. */

import { useMemo } from 'react';
import type { HydroResult, ShipFormParams } from '@dock/shared';
import { fmt } from './charts.js';
import { LinePlot } from './plot.js';
import { runL0, runPowering, sectionalAreas, type Model } from './store.js';

const PRINCIPAL: { k: keyof ShipFormParams; label: string; min: number; max: number; step: number; unit: string }[] = [
  { k: 'lpp', label: '垂線間長 Lpp', min: 95, max: 160, step: 1, unit: 'm' },
  { k: 'beam', label: '型幅 B', min: 16, max: 27, step: 0.2, unit: 'm' },
  { k: 'depth', label: '型深さ D', min: 9.5, max: 15, step: 0.1, unit: 'm' },
  { k: 'draft', label: '計画喫水 d', min: 5, max: 9.5, step: 0.1, unit: 'm' },
];
const SHAPE: typeof PRINCIPAL = [
  { k: 'bowFullness', label: '船首の肥え', min: 1.4, max: 3.6, step: 0.05, unit: '' },
  { k: 'sternFullness', label: '船尾の肥え', min: 1.1, max: 2.4, step: 0.02, unit: '' },
  { k: 'entranceStart', label: '平行部 前端', min: 0.5, max: 0.78, step: 0.01, unit: 'L' },
  { k: 'runEnd', label: '平行部 後端', min: 0.24, max: 0.46, step: 0.01, unit: 'L' },
  { k: 'bilgeRadius', label: 'ビルジ半径', min: 0.8, max: 3.4, step: 0.1, unit: 'm' },
  { k: 'bulbLength', label: '球状船首の突出', min: 0, max: 5.5, step: 0.1, unit: 'm' },
  { k: 'stemRake', label: '船首の傾斜', min: 1.5, max: 8, step: 0.1, unit: 'm' },
];

export function FormEditor(props: {
  form: ShipFormParams; baseline: ShipFormParams; onChange: (f: ShipFormParams) => void;
}) {
  const f = props.form;
  const dirty = JSON.stringify(f) !== JSON.stringify(props.baseline);
  const row = (q: (typeof PRINCIPAL)[number]) => (
    <label key={q.k} className="prow">
      <span>{q.label}</span>
      <input
        type="range" min={q.min} max={q.max} step={q.step} value={f[q.k]} aria-label={q.label}
        onChange={(e) => props.onChange({ ...f, [q.k]: Number(e.target.value) })}
      />
      <b className="num">{fmt(f[q.k], q.step < 0.05 ? 2 : q.step < 1 ? (q.step < 0.1 ? 2 : 1) : 0)}<em>{q.unit}</em></b>
    </label>
  );
  return (
    <>
      <section className="card">
        <h2>主要寸法</h2>
        {PRINCIPAL.map(row)}
        <p className="muted">
          L・B・D を変えると、タンク・隔壁・甲板・艤装も同じ比率で変わり、軽荷重量は L·B·D に比例させます。
        </p>
      </section>
      <section className="card">
        <h2>船型</h2>
        {SHAPE.map(row)}
        <button className="ghost" disabled={!dirty} onClick={() => props.onChange(props.baseline)}>基準船型に戻す</button>
      </section>
    </>
  );
}

export function FormDetail(props: { model: Model; baseline: Model; speed: number }) {
  const { model, baseline, speed } = props;
  const d = model.vessel.principal.designDraft;
  const d0 = baseline.vessel.principal.designDraft;
  const now = useMemo(() => runL0(model, d), [model, d]);
  const was = useMemo(() => runL0(baseline, d0), [baseline, d0]);
  const pw = useMemo(() => [runPowering(model, d, [speed])[0], runPowering(baseline, d0, [speed])[0]], [model, baseline, speed, d, d0]);
  const sac = useMemo(() => sectionalAreas(model, d), [model, d]);
  const sac0 = useMemo(() => sectionalAreas(baseline, d0), [baseline, d0]);
  if (!now || !was) return null;
  const L = model.vessel.principal.lpp;
  const L0 = baseline.vessel.principal.lpp;
  const rows: { label: string; unit: string; digits: number; a: number; b: number; good?: 1 | -1 }[] = [
    { label: '排水量', unit: 't', digits: 0, a: now.displacement, b: was.displacement },
    { label: '方形係数 Cb', unit: '', digits: 3, a: now.cb, b: was.cb },
    { label: '柱形係数 Cp', unit: '', digits: 3, a: now.cp, b: was.cp },
    { label: 'LCB(中央から前方 +)', unit: '%L', digits: 2, a: (100 * (now.lcb - L / 2)) / L, b: (100 * (was.lcb - L0 / 2)) / L0 },
    { label: 'KMt', unit: 'm', digits: 3, a: now.kmt, b: was.kmt, good: 1 },
    { label: 'TPC', unit: 't/cm', digits: 2, a: now.tpc, b: was.tpc },
  ];
  if (pw[0] && pw[1]) {
    rows.push(
      { label: `全抵抗(${fmt(speed, 1)} kn)`, unit: 'kN', digits: 0, a: pw[0].total, b: pw[1].total, good: -1 },
      { label: `軸馬力(${fmt(speed, 1)} kn)`, unit: 'kW', digits: 0, a: pw[0].shaftPower, b: pw[1].shaftPower, good: -1 },
      { label: '排水量 1 t あたり軸馬力', unit: 'W/t', digits: 1, a: (1000 * pw[0].shaftPower) / now.displacement, b: (1000 * pw[1].shaftPower) / was.displacement, good: -1 },
    );
  }
  return (
    <>
      <LinePlot
        title="横断面積曲線" sub={`計画喫水 ${fmt(d, 1)} m`} xLabel="船長方向 x/L" yLabel="m²" yDigits={1}
        xFmt={(v) => fmt(v, 2)}
        series={[
          { name: '現在', cls: 's1', area: true, points: sac.map((q) => ({ x: q.x / L, y: q.y })) },
          { name: '基準船型', cls: 's0', dashed: true, points: sac0.map((q) => ({ x: q.x / L0, y: q.y })) },
        ]}
        marks={[{ x: now.lcb / L, label: 'LCB' }]}
      />
      <section className="card table-card">
        <h2>基準船型との比較(計画喫水)</h2>
        <div className="table-scroll">
          <table className="eng">
            <thead><tr><th className="txt">項目</th><th>現在</th><th>基準</th><th>差</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const diff = r.a - r.b;
                const pct = r.b ? (100 * diff) / Math.abs(r.b) : 0;
                const flat = Math.abs(pct) < 0.05;
                const tone = !r.good || flat ? '' : diff * r.good > 0 ? 'cmp-ok' : 'cmp-bad';
                return (
                  <tr key={r.label}>
                    <td className="txt">{r.label} <em className="u">{r.unit}</em></td>
                    <td>{fmt(r.a, r.digits)}</td>
                    <td>{fmt(r.b, r.digits)}</td>
                    <td className={tone}>{flat ? '—' : `${diff > 0 ? '+' : ''}${fmt(pct, 1)}%`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export type { HydroResult };
