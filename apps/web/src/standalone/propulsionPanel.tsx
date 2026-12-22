/** Resistance, powering and propeller — Holtrop–Mennen with B-series. */

import type { PoweringPoint } from '@dock/shared';
import { StatTile, fmt } from './charts.js';
import { LinePlot } from './plot.js';

const PARTS: { k: keyof PoweringPoint; label: string; cls: string }[] = [
  { k: 'viscous', label: '粘性抵抗', cls: 's1' },
  { k: 'wave', label: '造波抵抗', cls: 's2' },
  { k: 'correlation', label: '粗度・相関', cls: 's3' },
  { k: 'appendage', label: '付加物', cls: 's4' },
];

export function PropulsionRail(props: {
  point: PoweringPoint | null; speed: number; onSpeed: (v: number) => void;
  draft: number; onDraft: (v: number) => void; draftMax: number;
  margin: number; onMargin: (v: number) => void;
}) {
  const p = props.point;
  return (
    <section className="card">
      <h2>速力と喫水</h2>
      <label className="slider">
        <span className="slider-head"><span>船速</span><b className="num">{fmt(props.speed, 1)} kn</b></span>
        <input type="range" min={8} max={18} step={0.1} value={props.speed} onChange={(e) => props.onSpeed(Number(e.target.value))} />
      </label>
      <label className="slider">
        <span className="slider-head"><span>等喫水</span><b className="num">{fmt(props.draft, 1)} m</b></span>
        <input type="range" min={4.5} max={props.draftMax} step={0.1} value={props.draft} onChange={(e) => props.onDraft(Number(e.target.value))} />
      </label>
      <label className="slider">
        <span className="slider-head"><span>シーマージン</span><b className="num">{props.margin}%</b></span>
        <input type="range" min={0} max={30} step={1} value={props.margin} onChange={(e) => props.onMargin(Number(e.target.value))} />
      </label>
      {p && (
        <div className="stats">
          <StatTile label="全抵抗 RT" value={fmt(p.total, 0)} unit="kN" emphasis />
          <StatTile label="軸馬力(平水)" value={fmt(p.shaftPower, 0)} unit="kW" emphasis />
          <StatTile label={`所要出力(+${props.margin}%)`} value={fmt(p.shaftPower * (1 + props.margin / 100), 0)} unit="kW" />
          <StatTile label="フルード数" value={fmt(p.froude, 3)} unit="" />
          <StatTile label="伴流係数 w" value={fmt(p.wake, 3)} unit="" />
          <StatTile label="推力減少 t" value={fmt(p.thrustDeduction, 3)} unit="" />
        </div>
      )}
      <p className="muted">
        平水・試運転状態の推定です。模型試験の回帰式なので、船型の細部の良し悪しまでは表しません。
      </p>
    </section>
  );
}

export function PropulsionDetail(props: { curve: PoweringPoint[]; point: PoweringPoint; margin: number; speed: number; diameter: number; onSpeed: (v: number) => void }) {
  const { curve, point: p, margin } = props;
  const rest = p.bulb + p.transom;
  const max = p.total;
  const pr = p.propeller;
  return (
    <>
      <LinePlot
        title="速力–馬力曲線" sub="ドラッグで船速を変更" xLabel="船速 kn" yLabel="kW" yDigits={0} xFmt={(v) => fmt(v, v % 1 ? 1 : 0)}
        cursor={props.speed} onPick={(x) => props.onSpeed(Math.round(x * 10) / 10)}
        series={[
          { name: '軸馬力(平水)', cls: 's1', points: curve.map((c) => ({ x: c.speedKn, y: c.shaftPower })) },
          { name: `+${margin}%`, cls: 's2', dashed: true, points: curve.map((c) => ({ x: c.speedKn, y: c.shaftPower * (1 + margin / 100) })) },
          { name: '有効馬力', cls: 's3', points: curve.map((c) => ({ x: c.speedKn, y: c.effectivePower })) },
        ]}
      />
      <section className="card">
        <h2>{fmt(props.speed, 1)} kn の抵抗内訳</h2>
        <ul className="hbars">
          {[...PARTS.map((q) => ({ label: q.label, v: p[q.k] as number, cls: q.cls })), { label: '船首尾の追加分', v: rest, cls: 's0' }].map((q) => (
            <li key={q.label}>
              <span>{q.label}</span>
              <span className="hbar"><i className={q.cls} style={{ width: `${Math.max(0.4, (100 * q.v) / max)}%` }} /></span>
              <b className="num">{fmt(q.v, 1)}<em> kN</em></b>
              <span className="num pct">{fmt((100 * q.v) / max, 0)}%</span>
            </li>
          ))}
        </ul>
        <h2>プロペラ(B 系列・4 翼・最適ピッチ)</h2>
        {pr ? (
          <dl className="kv">
            <div><dt>直径</dt><dd className="num">{fmt(props.diameter, 2)} m</dd></div>
            <div><dt>ピッチ比 P/D</dt><dd className="num">{fmt(pr.pitchRatio, 2)}</dd></div>
            <div><dt>展開面積比</dt><dd className="num">{fmt(p.bladeAreaRatio, 2)}</dd></div>
            <div><dt>回転数</dt><dd className="num">{fmt(pr.rpm, 0)} rpm</dd></div>
            <div><dt>単独効率 η₀</dt><dd className="num">{fmt(pr.efficiency, 3)}</dd></div>
            <div><dt>推進効率 PE/PD</dt><dd className="num">{fmt(p.qpc, 3)}</dd></div>
          </dl>
        ) : <p className="muted">この推力では作動点が見つかりません。</p>}
        <p className="muted">
          Holtrop &amp; Mennen (1982)。浸水面積・Cwp・横断面積などは船型から実測し、論文の計算例(205 m 船・25 kn)で
          抵抗と推進係数が一致することを試験で確認しています。
        </p>
      </section>
    </>
  );
}
