/** Roll in regular beam waves on the real GZ curve, replayed in 3D. */

import type { RollResult } from '@dock/shared';
import { fmt } from './charts.js';
import { LinePlot } from './plot.js';

export interface RollSettings {
  height: number;
  period: number;
  wind: number;
  damping: number;
  gmVar: number;
}

export function RollCard(props: {
  settings: RollSettings; result: RollResult | null; time: number; playing: boolean;
  onChange: (s: RollSettings) => void; onPlay: () => void; onSeek: (t: number) => void;
}) {
  const s = props.settings;
  const r = props.result;
  const T = r?.naturalPeriod ?? 0;
  const row = (k: keyof RollSettings, label: string, min: number, max: number, step: number, unit: string, digits = 1, scale = 1) => (
    <label className="prow">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={s[k]} aria-label={label} onChange={(e) => props.onChange({ ...s, [k]: Number(e.target.value) })} />
      <b className="num">{fmt(s[k] * scale, digits)}<em>{unit}</em></b>
    </label>
  );
  return (
    <>
      <section className="card">
        <h2>波浪中の横揺れ</h2>
        {row('height', '波高', 0, 8, 0.1, 'm')}
        {row('period', '波周期', 4, 20, 0.1, 's')}
        {row('wind', '定常風の傾斜てこ', 0, 0.4, 0.01, 'm', 2)}
        {row('damping', '減衰比', 0.01, 0.2, 0.01, '', 2)}
        {row('gmVar', '復原力の変動', 0, 0.6, 0.02, '%', 0, 100)}
        <div className="btnrow">
          <button className="solve" onClick={props.onPlay}>{props.playing ? '一時停止' : '3D で再生'}</button>
          <button className="ghost" onClick={() => props.onChange({ ...s, period: Math.round(T * 10) / 10 })} disabled={!Number.isFinite(T) || T < 4 || T > 20}>同調周期にする</button>
        </div>
        <p className="muted">
          固有周期 {fmt(T, 1)} s。復原力の変動は、縦波が周期 {fmt(T / 2, 1)} s で通過するときのパラメトリック横揺れを再現します。
          1 自由度の簡易モデルで、耐航性の評価には使えません。
        </p>
      </section>
      {r && (
        <LinePlot
          title="横傾斜の時間履歴"
          sub={r.capsizedAt !== null ? `t = ${fmt(r.capsizedAt, 0)} s で計算範囲を超過` : `最大 ${fmt(r.maxHeelDeg, 1)}°`}
          xLabel="時刻 s" yLabel="deg" yDigits={1} cursor={props.time} onPick={props.onSeek}
          series={[
            { name: '横傾斜', cls: 's1', points: thin(r.series.map((q) => ({ x: q.t, y: q.heelDeg }))) },
            { name: '波面傾斜', cls: 's0', points: thin(r.series.map((q) => ({ x: q.t, y: q.waveSlopeDeg }))) },
          ]}
        />
      )}
    </>
  );
}

const thin = <T,>(a: T[]): T[] => a.filter((_, i) => i % 3 === 0 || i === a.length - 1);
