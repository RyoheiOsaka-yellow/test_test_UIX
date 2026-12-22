/**
 * Regulatory panels: grain stability, the probabilistic subdivision index and
 * the time-domain flooding transient.
 */

import type {
  FloodingResult,
  GrainResult,
  SubdivisionResult,
} from '@dock/shared';
import { fmt } from './charts.js';
import { LinePlot } from './plot.js';

// ---------------------------------------------------------------------------
// Grain
// ---------------------------------------------------------------------------

export function GrainCard(props: {
  holds: { id: string; name: string }[];
  partlyFilledIds: string[];
  stowageFactor: number;
  result: GrainResult | null;
  onTogglePartly: (id: string, partly: boolean) => void;
  onStowageFactor: (sf: number) => void;
}) {
  const r = props.result;
  return (
    <section className="card">
      <h2>穀類の移動(Grain Code)</h2>
      <div className="grain-holds">
        {props.holds.map((h) => {
          const partly = props.partlyFilledIds.includes(h.id);
          return (
            <label key={h.id} className="grain-hold">
              <span className="space-name">{h.name}</span>
              <span className="grain-mode" role="group" aria-label={`${h.name} の積付`}>
                <button
                  className={partly ? 'seg' : 'seg on'}
                  onClick={() => props.onTogglePartly(h.id, false)}
                  aria-pressed={!partly}
                >
                  満載 15°
                </button>
                <button
                  className={partly ? 'seg on' : 'seg'}
                  onClick={() => props.onTogglePartly(h.id, true)}
                  aria-pressed={partly}
                >
                  部分積み 25°
                </button>
              </span>
            </label>
          );
        })}
      </div>
      <div className="fields sf-field">
        <label>
          <span>載貨係数</span>
          <input
            type="number" step={0.05} min={0.8} max={3}
            value={props.stowageFactor}
            onChange={(e) => props.onStowageFactor(Number(e.target.value))}
          />
          <em>m³/t</em>
        </label>
      </div>
      {r ? (
        <>
          <div className={`verdict ${r.passed ? 'ok' : 'bad'}`}>
            <span className="verdict-mark" aria-hidden="true">{r.passed ? '✓' : '✗'}</span>
            <span>概算では基準の{r.passed ? '範囲内' : '範囲外'}</span>
          </div>
          <ul className="criteria">
            {r.criteria.map((c) => (
              <li key={c.id} className={c.passed ? 'ok' : 'bad'}>
                <span className="crit-mark" aria-hidden="true">{c.passed ? '✓' : '✗'}</span>
                <span className="crit-desc">{c.description}</span>
                <span className="crit-actual num">
                  {Number.isFinite(c.actual) ? fmt(c.actual, 3) : '—'} <em>{c.unit}</em>
                </span>
                <span className="crit-req num">
                  {c.id === 'heel' ? '≤' : '≥'} {fmt(c.required, 3)}
                </span>
              </li>
            ))}
          </ul>
          <p className="muted">
            穀類移動の体積モーメント {fmt(r.vhm, 0)} m⁴、傾斜てこ λ₀ = {fmt(r.lambda0, 3)} m。満載トリム済の倉は
            ハッチ開口内の移動だけを見込み、甲板下の空所の移動を含みません。実際より小さく出る側の概算です。
          </p>
        </>
      ) : (
        <p className="muted">「復原性」の釣合解が前提です(自動計算されます)。</p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Probabilistic subdivision index
// ---------------------------------------------------------------------------

export function SubdivisionCard(props: {
  result: SubdivisionResult | null;
  busy: boolean;
  onCompute: () => void;
}) {
  const r = props.result;
  return (
    <section className="card table-card">
      <h2>区画指標 A と R(簡易法)</h2>
      {!r && (
        <>
          <p className="muted">
            1 区画と隣り合う 2 区画の浸水を解き、A = Σ p·s を求めます。s は SOLAS II-1 Reg 7-2 の式ですが、
            p は簡略化した分布で、喫水も現在の 1 状態だけです。正式な A/R 計算の代わりにはなりません。
          </p>
          <button className="solve" onClick={props.onCompute} disabled={props.busy}>
            {props.busy ? '計算中…' : 'A / R を計算'}
          </button>
        </>
      )}
      {r && (
        <>
          <div className={`verdict ${r.passed ? 'ok' : 'bad'}`}>
            <span className="verdict-mark" aria-hidden="true">{r.passed ? '✓' : '✗'}</span>
            <span>
              A = {fmt(r.attained, 3)} {r.passed ? '≥' : '<'} R = {fmt(r.required, 3)}(Ls = {r.ls} m)
            </span>
          </div>
          <div className="table-scroll">
            <table className="eng">
              <thead>
                <tr>
                  <th className="txt">浸水ケース</th>
                  <th>p</th>
                  <th>横傾斜<br /><span>deg</span></th>
                  <th>GZmax<br /><span>m</span></th>
                  <th>範囲<br /><span>deg</span></th>
                  <th>s</th>
                  <th>p·s</th>
                </tr>
              </thead>
              <tbody>
                {r.cases.map((c) => (
                  <tr key={c.label} className={c.s < 0.5 ? 'cmp-fail-row' : ''}>
                    <td className="txt">{c.label}</td>
                    <td>{fmt(c.p, 4)}</td>
                    <td>{fmt(c.heelDeg, 1)}</td>
                    <td>{fmt(c.gzMax, 3)}</td>
                    <td>{fmt(c.rangeDeg, 1)}</td>
                    <td>{fmt(c.s, 3)}</td>
                    <td>{fmt(c.ps, 4)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="txt">Σ(3 区画以上の損傷 p = {fmt(r.residualP, 3)} は未評価)</td>
                  <td colSpan={5} />
                  <td>{fmt(r.attained, 4)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Flooding transient
// ---------------------------------------------------------------------------

export function TransientChart(props: { result: FloodingResult; time: number | null; onSeek: (t: number) => void }) {
  const { series, equalizedAt, capsizedAt } = props.result;
  if (series.length < 2) return null;
  const marks = [
    ...(equalizedAt !== null ? [{ x: equalizedAt, label: `1° 未満 ${fmt(equalizedAt, 0)} s`, cls: 'ev-eq' }] : []),
    ...(capsizedAt !== null ? [{ x: capsizedAt, label: `復原力喪失 ${fmt(capsizedAt, 0)} s`, cls: 'ev-cap' }] : []),
  ];
  const max = Math.max(...series.map((s) => Math.abs(s.heelDeg)));
  const duct = series.some((s) => s.volDuct > 0);
  return (
    <>
      <LinePlot
        title="浸水中の横傾斜" sub={`最大 ${fmt(max, 2)}°`} xLabel="時刻 s" yLabel="deg" yDigits={2} marks={marks}
        cursor={props.time} onPick={props.onSeek} height={200}
        series={[{ name: '横傾斜', cls: 's1', points: series.map((s) => ({ x: s.t, y: s.heelDeg })) }]}
      />
      <LinePlot
        title="浸水量" xLabel="時刻 s" yLabel="m³" yDigits={0} cursor={props.time} onPick={props.onSeek} height={200}
        series={[
          { name: '破口側', cls: 's1', points: series.map((s) => ({ x: s.t, y: s.volBreached })) },
          ...(duct ? [{ name: '均圧側', cls: 's2', points: series.map((s) => ({ x: s.t, y: s.volDuct })) }] : []),
        ]}
      />
    </>
  );
}
