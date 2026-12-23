import { useEffect, useRef, useState } from 'react'
import { actionJa, decisionJa, reasonJa } from '@/i18n/ja'
import { useInspectionStore, type CurrentObject } from '@/services/inspectionStore'
import { daysToHarvest, harvestText, ripenessStage } from '@/services/ripenessMeter'
import type { DecisionResult, InspectionProfile, InspectionState } from '@/types/inspection'
import { GradeBadge, GradeScale } from './Grade'
import { SnapshotImage } from './SnapshotImage'
import { Panel, decisionColor, decisionHex, pct } from './Panel'

/** 熟度（色づき）の実測と収穫までの目安日数 */
function RipenessBlock({ cur, spec }: { cur: Pick<InspectionState, 'measurement'> | null | undefined; spec: NonNullable<InspectionProfile['measurement']> }) {
  const m = cur?.measurement
  const v = m?.value
  const tone = v === undefined ? 'text-ink-3' : v >= 0.8 ? 'text-green' : v >= 0.52 ? 'text-yellow' : 'text-red'
  const harvestable = spec.target - spec.tolerance
  return (
    <div className="border border-border-2 bg-bg/40 px-2.5 py-2">
      <div className="flex items-baseline justify-between">
        <span className="text-[12px] text-ink-2">{spec.label}（画素の色から実測）</span>
        <span className={`num text-[20px] leading-none ${tone}`}>{v !== undefined ? `${(v * 100).toFixed(0)}%` : '—'}</span>
      </div>
      <div className="relative mt-1.5 h-[6px] w-full" style={{ background: 'linear-gradient(90deg, #39ff88 0%, #b6f24a 30%, #ffd52a 55%, #ff8c3a 75%, #ff5151 100%)', opacity: 0.85 }}>
        <div className="absolute inset-y-0 w-px bg-ink" style={{ left: `${harvestable * 100}%` }} />
        {v !== undefined && <div className="absolute -top-[2px] h-[10px] w-[2px] bg-ink" style={{ left: `calc(${v * 100}% - 1px)` }} />}
      </div>
      <div className="mt-1 flex items-baseline justify-between text-[11.5px] text-ink-3">
        <span>段階 <span className="text-ink-2">{v !== undefined ? ripenessStage(v) : '—'}</span></span>
        <span>収穫可 ≥ <span className="num text-ink-2">{(harvestable * 100).toFixed(0)}%</span></span>
        <span>色の信頼度 <span className="num text-ink-2">{m ? pct(m.confidence) : '—'}</span></span>
      </div>
      <div className={`mt-1 text-[12px] font-semibold ${v !== undefined && daysToHarvest(v) === 0 ? 'text-green' : 'text-ink'}`}>
        {v !== undefined ? harvestText(v) : '—'}
        <span className="ml-1 text-[11px] font-normal text-ink-3">（緑 14 日 / 半熟 6 日 / 完熟 0 日の表引き）</span>
      </div>
    </div>
  )
}

function MeasurementBlock({ cur, spec }: { cur: Pick<InspectionState, 'measurement'> | null | undefined; spec: NonNullable<InspectionProfile['measurement']> }) {
  const mae = useInspectionStore((s) => s.measurementMeanAbsError)
  const m = cur?.measurement
  const dev = m ? (m.value - spec.target) / spec.tolerance : 0
  const tone = !m ? 'text-ink-3' : Math.abs(dev) <= 1 ? 'text-green' : Math.abs(dev) <= 2 ? 'text-yellow' : 'text-red'
  const lo = spec.target - spec.tolerance
  const hi = spec.target + spec.tolerance
  const isSize = spec.method === 'size'
  // 表示スケール: 充填率は 0..1、相対サイズは 0..2
  const scale = isSize ? 2 : 1
  const fmt = (v: number) => (isSize ? `${v.toFixed(2)}×` : `${(v * 100).toFixed(1)}%`)
  return (
    <div className="border border-border-2 bg-bg/40 px-2.5 py-2">
      <div className="flex items-baseline justify-between">
        <span className="text-[12px] text-ink-2">{spec.label}（{isSize ? '基準比・実測' : '実測'}）</span>
        <span className={`num text-[20px] leading-none ${tone}`}>{m ? fmt(m.value) : '—'}</span>
      </div>
      <div className="relative mt-1.5 h-[6px] w-full bg-border-2">
        <div className="absolute inset-y-0 bg-green/25" style={{ left: `${(lo / scale) * 100}%`, width: `${((hi - lo) / scale) * 100}%` }} />
        <div className="absolute inset-y-0 w-px bg-green" style={{ left: `${(spec.target / scale) * 100}%` }} />
        {m && <div className="absolute -top-[2px] h-[10px] w-[2px] bg-cyan" style={{ left: `calc(${Math.min(100, (m.value / scale) * 100)}% - 1px)` }} />}
      </div>
      <div className="mt-1 grid grid-cols-2 gap-x-2 text-[11.5px] text-ink-3">
        <span>目標 <span className="num text-ink-2">{isSize ? `${spec.target.toFixed(2)}× ±${spec.tolerance.toFixed(2)}` : `${(spec.target * 100).toFixed(0)}% ±${(spec.tolerance * 100).toFixed(0)}`}</span></span>
        {isSize ? (
          <span>基準 <span className="num text-ink-2">全枠の中央値</span></span>
        ) : (
          <span>傾き <span className="num text-ink-2">{m ? `${m.tiltDeg.toFixed(1)}°` : '—'}</span></span>
        )}
        <span>計測信頼度 <span className="num text-ink-2">{m ? pct(m.confidence) : '—'}</span></span>
        {m && typeof m.truth === 'number' && (
          <span className="col-span-2">
            真値 <span className="num text-ink-2">{(m.truth * 100).toFixed(1)}%</span> · 誤差 <span className="num text-ink-2">{((m.value - m.truth) * 100).toFixed(1)}pt</span>
            {mae !== null && (
              <>
                {' '}· 平均絶対誤差 <span className="num text-ink-2">{(mae * 100).toFixed(2)}pt</span>
              </>
            )}
          </span>
        )}
      </div>
    </div>
  )
}

const LEVEL_TONE = { normal: 'text-green', watch: 'text-yellow', alert: 'text-red' } as const
const LEVEL_HEX = { normal: '#39ff88', watch: '#ffd52a', alert: '#ff5151' } as const

/** 状態解析プロファイル: 状態機械の出力と特徴量をライブ表示 */
function StateBlock({ scoreLabel }: { scoreLabel: string }) {
  const live = useInspectionStore((s) => s.livePerson)
  const r = live?.reading
  return (
    <div className="border border-border-2 bg-bg/40 px-2.5 py-2">
      <div className="flex items-baseline justify-between">
        <span className="text-[12px] text-ink-2">状態（時系列判定）{live ? ` · ${live.objectId}` : ''}</span>
        <span className={`text-[15px] font-semibold leading-none ${r ? LEVEL_TONE[r.level] : 'text-ink-3'}`}>
          {r ? r.stateLabel : '—'}
          {r && r.level !== 'normal' && <span className="num ml-1 text-[11px]">{r.holdSeconds.toFixed(1)}秒</span>}
        </span>
      </div>
      <div className="mt-1 flex items-baseline justify-between">
        <span className="text-[12px] text-ink-2">{scoreLabel}</span>
        <span className="num text-[13px]">{r ? r.score.toFixed(2) : '—'}</span>
      </div>
      <div className="h-[3px] w-full bg-border-2">
        <div className="h-full" style={{ width: `${Math.round((r?.score ?? 0) * 100)}%`, background: r ? LEVEL_HEX[r.level] : '#25313d' }} />
      </div>
      <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-[2px] text-[11.5px] text-ink-3">
        {(r?.features ?? []).map((f) => (
          <span key={f.key} className="flex justify-between gap-2">
            <span className="truncate">{f.label}</span>
            <span className="num shrink-0 text-ink-2">
              {f.value.toFixed(f.digits ?? 2)}
              {f.unit ?? ''}
            </span>
          </span>
        ))}
        {r?.note && <span className="col-span-2 text-ink-2">{r.note}</span>}
      </div>
    </div>
  )
}

/**
 * 判定が次々に確定しても読めるように、表示をしばらく固定する。
 * 合格以外は長め（2 秒）に残し、合格の表示中に合格以外が来たらすぐ差し替える。
 */
function useHeld(latest: CurrentObject | null): CurrentObject | null {
  const [shown, setShown] = useState(latest)
  const since = useRef(0)
  useEffect(() => {
    if (!latest || !shown) {
      since.current = performance.now()
      setShown(latest)
      return
    }
    if (latest === shown) return
    const pass = shown.decision?.decision === 'PASS'
    const urgent = pass && latest.decision?.decision !== 'PASS'
    const wait = urgent ? 0 : Math.max(0, (pass ? 700 : 2000) - (performance.now() - since.current))
    const id = window.setTimeout(() => {
      since.current = performance.now()
      setShown(latest)
    }, wait)
    return () => window.clearTimeout(id)
  }, [latest, shown])
  return shown
}

/** 提示した選択肢ごとの確率（模擬ではスコア）。聞いていない選択肢は出さない */
export function OptionScores({ d, profile }: { d: DecisionResult; profile: InspectionProfile }) {
  if (!d.optionScores) return null
  return (
    <div className="flex flex-col gap-[5px]">
      {(['PASS', 'RECHECK', 'HUMAN_REVIEW', 'REJECT'] as const).filter((o) => d.optionScores?.[o] !== undefined).map((o) => {
        const score = d.optionScores?.[o] ?? 0
        const chosen = d.decision === o
        return (
          <div key={o} className="grid grid-cols-[96px_1fr_36px] items-center gap-2 text-[12px]">
            <span className={`truncate ${chosen ? 'font-bold text-ink' : 'text-ink-2'}`}>{decisionJa(o, profile)}</span>
            <div className="h-[8px] bg-border-2">
              <div className="h-full" style={{ width: `${Math.round(score * 100)}%`, background: decisionHex[o], opacity: chosen ? 1 : 0.5 }} />
            </div>
            <span className={`num text-right ${chosen ? 'text-ink' : 'text-ink-2'}`}>{pct(score)}</span>
          </div>
        )
      })}
    </div>
  )
}

/** 判断に使った値の一覧 */
export function EvidenceList({ d }: { d: DecisionResult }) {
  if (!d.evidence?.length) return null
  return (
    <dl className="text-[12px]">
      {d.evidence.map((e) => (
        <div key={e.key} className="flex justify-between gap-3 border-b border-border-2 py-[3px] last:border-b-0">
          <dt className="text-ink-2">{e.label}</dt>
          <dd className="num shrink-0 text-ink">
            {e.value.toFixed(e.digits ?? 2)}
            {e.unit ?? ''}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** 計測値・熟度・時系列判定など、プロファイル固有の認識結果 */
export function MeasurementDetail({ profile, state }: { profile: InspectionProfile; state?: Pick<InspectionState, 'measurement'> | null }) {
  const m = profile.measurement
  if (!m) return null
  return m.method === 'ripeness' ? <RipenessBlock cur={state} spec={m} /> : <MeasurementBlock cur={state} spec={m} />
}

export const ENGINE_JA: Record<DecisionResult['engine'], string> = { simulation: '模擬エンジン', jev: 'Jev が判断', rule: '計算で判断' }

/** 規則ならどう判断したか（Jev が判断したときだけ） */
export function ShadowNote({ d, profile }: { d: Pick<DecisionResult, 'decision' | 'shadow'>; profile: InspectionProfile }) {
  if (!d.shadow) return null
  const same = d.shadow.decision === d.decision
  return (
    <div className={`text-[12px] ${same ? 'text-ink-2' : 'text-yellow'}`}>
      計算だけなら：{decisionJa(d.shadow.decision, profile)}（{d.shadow.grade}）{same ? '・一致' : '・結論が違う'}
    </div>
  )
}

export function DecisionPanel() {
  const cur = useHeld(useInspectionStore((s) => s.lastDecided))
  const mode = useInspectionStore((s) => s.mode)
  const profile = useInspectionStore((s) => s.profile)
  const d = cur?.decision
  return (
    <Panel
      title="判断"
      right={<span className={`text-[11px] ${d?.engine === 'jev' ? 'text-green' : 'text-cyan'}`}>{d ? (d.reason === 'JEV_UNAVAILABLE' ? '判断できず' : ENGINE_JA[d.engine]) : mode === 'JEV_LIVE' ? 'Jev 接続' : '模擬エンジン'}</span>}
      className="shrink-0"
      bodyClassName="flex flex-col gap-3 p-3"
    >
      {profile.trigger.kind === 'state' && <StateBlock scoreLabel={profile.analyzer === 'crosswalk' ? '危険スコア' : '転倒スコア'} />}
      {!cur || !d ? (
        <p className="py-3 text-[13px] leading-relaxed text-ink-2">
          {profile.trigger.kind === 'state' ? '異常が続くと判定し、ここに結果が出ます。' : '検査位置を通過した対象の判定がここに出ます。'}
        </p>
      ) : (
        <>
          <div className="flex gap-3">
            <SnapshotImage recordKey={cur.key} alt={`${cur.objectId} の切り抜き`} box className="h-[96px] w-[112px] shrink-0" />
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
              <span className="num text-[13px] text-ink-2">{cur.objectId}</span>
              <span className={`text-[22px] leading-tight font-bold ${decisionColor[d.decision]}`}>{decisionJa(d.decision, profile)}</span>
              <GradeBadge grade={d.grade} />
            </div>
          </div>
          <div className="text-[13px] leading-snug text-ink">
            {reasonJa(d.reason, profile)}
            <div className="mt-0.5 text-[12px] text-ink-2">
              処置：{actionJa(d.action, profile)}
              {d.decision === 'REJECT' && '（模擬）'}・確信度 <span className="num">{pct(d.confidence)}</span>
            </div>
            <ShadowNote d={d} profile={profile} />
          </div>
          <div>
            <div className="mb-1.5 flex justify-between text-[12px] text-ink-2">
              <span>異常度</span>
              <span className="num text-ink">{d.severity.toFixed(2)}</span>
            </div>
            <GradeScale severity={d.severity} grade={d.grade} />
          </div>
          <MeasurementDetail profile={profile} state={cur} />
          <OptionScores d={d} profile={profile} />
          {!!d.evidence?.length && <details>
            <summary className="cursor-pointer text-[12px] text-ink-2 hover:text-ink">判断に使った値（{d.evidence?.length ?? 0}項目）</summary>
            <div className="mt-1.5">
              <EvidenceList d={d} />
            </div>
          </details>}
        </>
      )}
    </Panel>
  )
}
