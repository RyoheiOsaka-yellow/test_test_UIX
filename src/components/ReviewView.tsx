import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, Grid2x2, Square, Undo2, X } from 'lucide-react'
import { decisionJa, reasonJa } from '@/i18n/ja'
import { getController } from '@/services/inspectionController'
import { useInspectionStore, type ReviewItem } from '@/services/inspectionStore'
import { EvidenceList, MeasurementDetail, OptionScores } from './DecisionPanel'
import { GradeBadge, GradeScale } from './Grade'
import { SnapshotImage } from './SnapshotImage'
import { Panel, formatClock, pct } from './Panel'

/** 一覧に出す最大件数（それ以上は判定した分だけ繰り上がる） */
const LIST = 80
const PAGE = 48

/** Jev が確信できなかった対象を、切り抜き画像を見て人が決める画面 */
export function ReviewView() {
  const queue = useInspectionStore((s) => s.reviewQueue)
  const undo = useInspectionStore((s) => s.undoStack)
  const profile = useInspectionStore((s) => s.profile)
  const [bulk, setBulk] = useState(false)
  const controller = getController()
  const L = { pass: decisionJa('PASS', profile), reject: decisionJa('REJECT', profile) }

  return (
    <section className="flex flex-col gap-2.5 fit:h-full" aria-label="人の確認">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-[16px] font-bold">
          確認待ち <span className="num">{queue.length}</span>件
        </h2>
        <p className="text-[13px] text-ink-2">Jev が自動で決めなかった対象です。判定は正解データとして分析に使われます。</p>
        <div className="ml-auto flex gap-2">
          <button className="btn" disabled={!undo.length} onClick={() => controller.store.undoReview(controller.bus)}>
            <Undo2 size={13} /> 取り消す
          </button>
          <div className="flex" role="group" aria-label="確認のしかた">
            <button className={`btn ${bulk ? '' : 'btn-active'}`} aria-pressed={!bulk} onClick={() => setBulk(false)}><Square size={13} /> 1件ずつ</button>
            <button className={`btn -ml-px ${bulk ? 'btn-active' : ''}`} aria-pressed={bulk} onClick={() => setBulk(true)}><Grid2x2 size={13} /> まとめて</button>
          </div>
        </div>
      </div>
      {profile.truthSource === 'injected' && queue.length > 0 && (
        <p className="shrink-0 border-l-2 border-yellow bg-yellow/10 px-3 py-2 text-[13px] leading-relaxed">この検査の{profile.attributeLabel}の良否はデモ用に注入した値なので、画像の見た目とは一致しません。画像で本当に判断できるのは、実測の検査（充填量・トマト・ジャガイモ・路面など）です。</p>
      )}
      {!queue.length ? (
        <div className="panel flex flex-1 flex-col items-center justify-center gap-2 px-4 py-16 text-center">
          <p className="text-[16px] font-bold">確認待ちはありません</p>
          <p className="max-w-[44ch] text-[13px] leading-relaxed text-ink-2">検査を続けると、判断に迷った対象がここに並びます。ライブ画面の「デモの条件」をセンサーノイズにすると増えます。</p>
        </div>
      ) : bulk ? (
        <Bulk queue={queue} labels={L} />
      ) : (
        <OneByOne queue={queue} labels={L} />
      )}
    </section>
  )
}

function OneByOne({ queue, labels }: { queue: ReviewItem[]; labels: { pass: string; reject: string } }) {
  const controller = getController()
  const profile = useInspectionStore((s) => s.profile)
  const records = useInspectionStore((s) => s.records)
  const [selected, setSelected] = useState(queue[0].key)
  const index = Math.max(0, queue.findIndex((q) => q.key === selected))
  const item = queue[index]
  const record = useMemo(() => records.find((r) => r.key === item.key), [records, item.key])
  const d = item.result

  const decide = useCallback(
    (decision: 'PASS' | 'REJECT') => {
      const next = queue[index + 1] ?? queue[index - 1]
      controller.store.resolveReviews([item.key], decision, controller.bus)
      if (next) setSelected(next.key)
    },
    [controller, index, item.key, queue],
  )
  const move = useCallback((n: number) => setSelected(queue[Math.min(queue.length - 1, Math.max(0, index + n))].key), [index, queue])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input, select, textarea')) return
      const k = e.key.toLowerCase()
      if (k === 'a') decide('PASS')
      else if (k === 'r') decide('REJECT')
      else if (k === 'z') controller.store.undoReview(controller.bus)
      else if (k === 'arrowdown') move(1)
      else if (k === 'arrowup') move(-1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [controller, decide, move])

  return (
    <div className="grid min-h-0 flex-1 gap-2.5 lg:grid-cols-[250px_minmax(0,1fr)_330px]">
      <ul className="panel order-last max-h-[320px] overflow-y-auto lg:order-none lg:max-h-[640px] fit:max-h-none">
        {queue.slice(0, LIST).map((q) => (
          <li key={q.key}>
            <button
              onClick={() => setSelected(q.key)}
              aria-current={q.key === item.key}
              className={`flex w-full items-center gap-2.5 border-b border-border-2 px-2 py-1.5 text-left ${q.key === item.key ? 'bg-cyan/15' : 'hover:bg-panel-2'}`}
            >
              <SnapshotImage recordKey={q.key} alt="" className="h-[46px] w-[54px] shrink-0" />
              <span className="min-w-0">
                <span className="flex items-center gap-2"><span className="num text-[13px]">{q.objectId}</span><GradeBadge grade={q.grade} size="sm" /></span>
                <span className="mt-0.5 block truncate text-[11.5px] text-ink-2">{reasonJa(q.reason, profile)}</span>
              </span>
            </button>
          </li>
        ))}
        {queue.length > LIST && <li className="px-2 py-2 text-[12px] text-ink-2">ほか {queue.length - LIST}件</li>}
      </ul>

      <div className="panel flex min-h-0 flex-col">
        <div className="flex min-h-[240px] flex-1 items-center justify-center p-3">
          <SnapshotImage recordKey={item.key} alt={`${item.objectId} の切り抜き`} box className="h-[42vh] max-h-full w-full fit:h-full" />
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border p-2.5">
          <span className="num mr-auto text-[14px]">{item.objectId}<span className="ml-2 text-[12px] text-ink-2">{formatClock(item.timestamp).slice(0, 8)}</span></span>
          <button className="btn btn-primary !min-h-[44px] !px-5 !text-[14px] !font-bold" onClick={() => decide('PASS')}>
            <Check size={16} /> {labels.pass} <kbd className="num text-[11px] opacity-70">A</kbd>
          </button>
          <button className="btn !min-h-[44px] !border-red/60 !bg-red/15 !px-5 !text-[14px] !font-bold !text-red" onClick={() => decide('REJECT')}>
            <X size={16} /> {labels.reject} <kbd className="num text-[11px] opacity-70">R</kbd>
          </button>
        </div>
        <p className="hidden shrink-0 px-3 pb-2 text-[12px] text-ink-3 lg:block">↑↓ で移動、Z で取り消し</p>
      </div>

      <Panel title="Jev が迷った理由" className="min-h-0" bodyClassName="flex flex-col gap-3 overflow-y-auto p-3">
        <div className="text-[15px] font-bold">{reasonJa(item.reason, profile)}</div>
        <div className="flex items-center gap-2 text-[12px] text-ink-2"><GradeBadge grade={item.grade} size="sm" />確信度 <span className="num text-ink">{pct(item.jevConfidence)}</span>・異常度 <span className="num text-ink">{(item.severity ?? 0).toFixed(2)}</span></div>
        <GradeScale severity={item.severity} grade={item.grade} />
        <MeasurementDetail profile={profile} state={record?.state} />
        <OptionScores d={d} profile={profile} />
        <EvidenceList d={d} />
      </Panel>
    </div>
  )
}

/** 一覧で見て、だめなものだけに印を付け、残りをまとめて合格にする */
function Bulk({ queue, labels }: { queue: ReviewItem[]; labels: { pass: string; reject: string } }) {
  const controller = getController()
  const profile = useInspectionStore((s) => s.profile)
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set())
  // 検査は動き続けるので、見ている間に並びが変わらないよう表示対象を固定する
  const [page, setPage] = useState(() => queue.slice(0, PAGE).map((q) => q.key))
  const byKey = useMemo(() => new Map(queue.map((q) => [q.key, q])), [queue])
  const items = page.map((k) => byKey.get(k)).filter((q): q is ReviewItem => !!q)
  useEffect(() => {
    if (!items.length && queue.length) setPage(queue.slice(0, PAGE).map((q) => q.key))
  }, [items.length, queue])
  const bad = items.filter((q) => marked.has(q.key))
  const good = items.filter((q) => !marked.has(q.key))
  const apply = () => {
    if (bad.length) controller.store.resolveReviews(bad.map((q) => q.key), 'REJECT', controller.bus)
    if (good.length) controller.store.resolveReviews(good.map((q) => q.key), 'PASS', controller.bus)
    setMarked(new Set())
    setPage([])
  }
  const toggle = (k: string) =>
    setMarked((m) => {
      const n = new Set(m)
      if (!n.delete(k)) n.add(k)
      return n
    })
  return (
    <div className="panel flex min-h-0 flex-1 flex-col">
      <p className="shrink-0 border-b border-border-2 px-3 py-2 text-[13px] text-ink-2">「{labels.reject}」にする対象を押して印を付けてください。残りは「{labels.pass}」になります。</p>
      <div className="grid flex-1 content-start gap-2 overflow-y-auto p-2.5 [grid-template-columns:repeat(auto-fill,minmax(124px,1fr))]">
        {items.map((q) => {
          const on = marked.has(q.key)
          return (
            <button key={q.key} aria-pressed={on} onClick={() => toggle(q.key)} className={`relative border-2 text-left ${on ? 'border-red bg-red/15' : 'border-border-2 hover:border-ink-3'}`}>
              <SnapshotImage recordKey={q.key} alt={`${q.objectId} の切り抜き`} box className="h-[104px] w-full" />
              <span className="flex items-center justify-between gap-1 px-1.5 py-1"><span className="num text-[12px]">{q.objectId}</span><span className="text-[11.5px] text-ink-2">{q.grade} {q.severity?.toFixed(2)}</span></span>
              <span className="block truncate px-1.5 pb-1.5 text-[11px] text-ink-2">{reasonJa(q.reason, profile)}</span>
              {on && <span className="absolute top-1 left-1 flex items-center gap-1 bg-red px-1.5 py-0.5 text-[12px] font-bold text-bg"><X size={12} /> {labels.reject}</span>}
            </button>
          )
        })}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-border p-2.5">
        <span className="mr-auto text-[13px] text-ink-2">表示 {items.length}件 / 待ち {queue.length}件</span>
        <button className="btn btn-primary !min-h-[44px] !px-5 !text-[14px] !font-bold" disabled={!items.length} onClick={apply}>
          <Check size={16} /> {bad.length ? `${labels.reject} ${bad.length}件・${labels.pass} ${good.length}件で確定` : `${good.length}件すべて「${labels.pass}」で確定`}
        </button>
      </div>
    </div>
  )
}
