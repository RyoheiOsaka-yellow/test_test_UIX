import type { HydroResult, L1Result } from '@dock/shared';
import { LinePlot } from './plot.js';

export const fmt = (v: number, d = 2) =>
  v.toLocaleString('ja-JP', { maximumFractionDigits: d, minimumFractionDigits: d });

/** Righting-lever curve; 30° and 40° bound the areas the IS Code tests. */
export function GzChart(props: { result: L1Result }) {
  const r = props.result;
  return (
    <LinePlot
      title="復原てこ曲線 GZ" sub={`最大 ${fmt(r.gzMax, 3)} m(${fmt(r.gzMaxAngleDeg, 1)}°)`}
      xLabel="横傾斜 deg" yLabel="m" yDigits={3} xFmt={(v) => `${fmt(v, v % 1 ? 1 : 0)}°`}
      series={[{ name: 'GZ', cls: 's1', area: true, points: r.gz.map((p) => ({ x: p.heelDeg, y: p.gz })) }]}
      marks={[{ x: 30, label: '30°' }, { x: 40, label: '40°' }]}
    />
  );
}

export function DisplacementChart(props: { curve: { t: number; disp: number }[]; draft: number; current: number }) {
  return (
    <LinePlot
      title="排水量曲線" xLabel="喫水 m" yLabel="t" yDigits={0} xFmt={(v) => fmt(v, v % 1 ? 2 : 0)} cursor={props.draft}
      series={[{ name: '排水量', cls: 's1', points: props.curve.map((q) => ({ x: q.t, y: q.disp })) }]}
    />
  );
}

export function StatTile(props: {
  label: string;
  value: string;
  unit?: string;
  emphasis?: boolean;
  tone?: 'ok' | 'bad';
}) {
  return (
    <div className={`stat${props.emphasis ? ' lead' : ''}${props.tone ? ` ${props.tone}` : ''}`}>
      <span className="stat-label">{props.label}</span>
      <span className="stat-value">
        {props.value}
        {props.unit && <span className="stat-unit">{props.unit}</span>}
      </span>
    </div>
  );
}

export function hydroTiles(r: HydroResult) {
  return [
    { label: '排水量 Δ', value: fmt(r.displacement, 0), unit: 't', emphasis: true },
    { label: 'GM 修正後', value: fmt(r.gmt, 3), unit: 'm', emphasis: true },
    { label: 'KB', value: fmt(r.kb, 3), unit: 'm' },
    { label: 'BMt', value: fmt(r.bmt, 3), unit: 'm' },
    { label: 'KMt', value: fmt(r.kmt, 3), unit: 'm' },
    { label: '自由表面修正', value: fmt(r.fsc, 3), unit: 'm' },
    { label: 'TPC', value: fmt(r.tpc, 2), unit: 't/cm' },
    { label: 'MCT 1cm', value: fmt(r.mct1cm, 1), unit: 't·m' },
    { label: 'LCB', value: fmt(r.lcb, 2), unit: 'm' },
    { label: 'LCF', value: fmt(r.lcf, 2), unit: 'm' },
    { label: '方形係数 Cb', value: fmt(r.cb, 3), unit: '' },
    { label: '水線面係数 Cw', value: fmt(r.cw, 3), unit: '' },
  ];
}
