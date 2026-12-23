import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileText, Wand2 } from 'lucide-react'
import { decisionJa, reasonJa } from '@/i18n/ja'
import { SCENARIOS, scenarioText } from '@/data/scenarios'
import { MIN_LABELS, compareEngines, gradeTimeline, reasonPareto, suggestThresholds, tallyRecorded, truthOf, whatIf, type Tally } from '@/services/analysis'
import { eventsCsv, eventsJson, fileStamp, recordsCsv } from '@/services/exportLog'
import { GRADE_COLORS, GRADE_ORDER, GRADE_THRESHOLDS, gradeFromSeverity, gradeLabel, normalizeThresholds, type GradeThresholds } from '@/services/grading'
import { getController } from '@/services/inspectionController'
import { finalResult, inspectionStore, useInspectionStore } from '@/services/inspectionStore'
import { buildReportHtml } from '@/services/report'
import { saveFile } from '@/services/saveFile'
import { JEV_USD_PER_MTOK } from '@/services/jevClient'
import { snapshotStore } from '@/services/snapshotStore'
import { toast } from '@/services/toast'
import type { InspectionProfile, InspectionRecord, ObjectDecision } from '@/types/inspection'
import { ENGINE_JA } from './DecisionPanel'
import { SnapshotImage } from './SnapshotImage'
import { Panel, decisionColor, formatClock, pct } from './Panel'

/** 検査が動いている間も操作できるよう、集計対象は 1 秒ごとに取り直す */
function useRecords(): InspectionRecord[] {
  const [records, set] = useState(() => inspectionStore.getState().records)
  useEffect(() => {
    const id = window.setInterval(() => set(inspectionStore.getState().records), 1000)
    return () => window.clearInterval(id)
  }, [])
  // 人の判定・取り消し・リセットはすぐ反映する
  const stamp = useInspectionStore((s) => `${s.profile.id}:${s.undoStack.length}:${s.records.length === 0}`)
  useEffect(() => set(inspectionStore.getState().records), [stamp])
  return records
}

const ratio = (n: number, d: number) => (d ? pct(n / d, 1) : '—')

export function AnalysisView() {
  const records = useRecords()
  const profile = useInspectionStore((s) => s.profile)
  return (
    <section className="flex flex-col gap-2.5 fit:h-full fit:overflow-y-auto" aria-label="分析">
      <Toolbar records={records} />
      {!records.length ? (
        <div className="panel flex flex-1 flex-col items-center justify-center gap-2 px-4 py-16 text-center">
          <p className="text-[16px] font-bold">まだ記録がありません</p>
          <p className="text-[13px] text-ink-2">ライブ画面で検査を始めると、ここに集計と履歴が出ます。</p>
        </div>
      ) : (
        <>
          <div className="grid gap-2.5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <Tuner records={records} />
            <div className="flex min-w-0 flex-col gap-2.5">
              <Comparison records={records} profile={profile} />
              <Accuracy records={records} profile={profile} />
              <Reasons records={records} profile={profile} />
              <Timeline records={records} />
            </div>
          </div>
          <History records={records} profile={profile} />
        </>
      )}
    </section>
  )
}

async function save(name: string, data: string, mime: string) {
  const r = await saveFile(name, data, mime)
  if (r === 'saved') toast(`${name} を保存しました`)
  else if (r === 'unavailable') toast('この表示では保存できません。HTML 版をブラウザで開いてください', 'warn')
}

function Toolbar({ records }: { records: InspectionRecord[] }) {
  const report = () => {
    const s = inspectionStore.getState()
    const html = buildReportHtml({
      profile: s.profile,
      scenarioName: scenarioText(SCENARIOS[s.scenario].name, s.profile),
      records: s.records,
      thresholds: s.gradeThresholds,
      thresholdLog: s.thresholdLog,
      duplicatesSkipped: s.duplicatesSkipped,
      simulated: s.mode !== 'JEV_LIVE',
      snapshot: (k) => snapshotStore.get(k),
    })
    void save(`inspection-report-${s.profile.id}-${fileStamp()}.html`, html, 'text/html')
  }
  const none = !records.length
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
      <h2 className="text-[16px] font-bold">分析 <span className="num text-[14px] font-normal text-ink-2">{records.length.toLocaleString('ja-JP')}件{records.length >= 2000 && '（直近2000件）'}</span></h2>
      <div className="ml-auto flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={none} onClick={report}><FileText size={13} /> レポート</button>
        <button className="btn" disabled={none} onClick={() => void save(`inspections-${fileStamp()}.csv`, recordsCsv(inspectionStore.getState().records), 'text/csv')}><Download size={13} /> 記録CSV</button>
        <button className="btn" onClick={() => void save(`events-${fileStamp()}.csv`, eventsCsv(inspectionStore.getState().events), 'text/csv')}><Download size={13} /> ログCSV</button>
        <button className="btn" disabled={none} onClick={() => void save(`inspection-${fileStamp()}.json`, eventsJson(inspectionStore.getState().events, inspectionStore.getState().records), 'application/json')}><Download size={13} /> JSON</button>
      </div>
    </div>
  )
}

const BINS = 40

/** 境界を動かし、これまでの記録で結果がどう変わるかを見てから適用する */
function Tuner({ records }: { records: InspectionRecord[] }) {
  const current = useInspectionStore((s) => s.gradeThresholds)
  const profile = useInspectionStore((s) => s.profile)
  const log = useInspectionStore((s) => s.thresholdLog)
  const live = useInspectionStore((s) => s.mode === 'JEV_LIVE')
  const [draft, setDraft] = useState<GradeThresholds>(current)
  const [note, setNote] = useState('')
  const [hint, setHint] = useState<string | null>(null)
  const base = useRef(current)
  useEffect(() => {
    if (base.current !== current) {
      base.current = current
      setDraft(current)
      setHint(null)
    }
  }, [current])

  const w = useMemo(() => whatIf(records, current, draft), [records, current, draft])
  const hist = useMemo(() => {
    const h = Array.from({ length: BINS }, () => 0)
    for (const r of records) h[Math.min(BINS - 1, Math.floor((r.decision.severity ?? 0) * BINS))]++
    return h
  }, [records])
  const top = Math.max(1, ...hist)
  const dirty = (['B', 'C', 'D', 'E'] as const).some((k) => Math.abs(draft[k] - current[k]) > 1e-6)
  const isDefault = (['B', 'C', 'D', 'E'] as const).every((k) => Math.abs(draft[k] - GRADE_THRESHOLDS[k]) < 1e-6)

  const suggest = () => {
    const s = suggestThresholds(records, current)
    if (s) {
      setDraft(s.thresholds)
      setHint(`見逃し・素通し・過検出を増やさずに、人の確認を${s.reviewBefore}件から${s.reviewAfter}件に減らせる案です。`)
      return
    }
    const labelled = records.filter((r) => truthOf(r))
    const good = labelled.filter((r) => truthOf(r) === 'good').length
    setHint(
      good < MIN_LABELS.good || labelled.length - good < MIN_LABELS.notGood
        ? `正解の付いた記録が足りません（良品${good}/${MIN_LABELS.good}件、良品以外${labelled.length - good}/${MIN_LABELS.notGood}件）。確認画面で判定すると増えます。`
        : '今の境界より良い案は見つかりませんでした。',
    )
  }

  const rows: Array<[string, (t: Tally) => number, boolean]> = [
    [`自動で${decisionJa('PASS', profile)}`, (t) => t.pass, false],
    ['人の確認', (t) => t.review, true],
    [`自動で${decisionJa('REJECT', profile)}`, (t) => t.reject, false],
    ['見逃し（欠陥を合格）', (t) => t.escape, true],
    ['素通し（境界品を合格）', (t) => t.borderlinePassed, true],
    ['過検出（良品を不良）', (t) => t.overkill, true],
  ]
  return (
    <Panel title="グレード境界の調整" right={<button className="btn" onClick={suggest}><Wand2 size={13} /> 案を探す</button>} bodyClassName="flex flex-col gap-3 p-3">
      <p className="text-[13px] leading-relaxed text-ink-2">棒は異常度ごとの件数です。境界を動かすと、これまでの記録を計算の規則で判定し直した結果が下に出ます。適用するまで検査には影響しません。{live && ' Jev が選ぶ答えそのものは境界では変わりません。変わるのはグレードと、計算で決める対象の判定です。'}</p>
      <div>
        <div className="relative h-[120px]">
          <div className="flex h-full items-end gap-[1px]" aria-hidden>
            {hist.map((n, i) => (
              <div key={i} title={`異常度 ${(i / BINS).toFixed(2)}〜：${n}件`} className="flex-1" style={{ height: n ? `${Math.max(3, Math.sqrt(n / top) * 100)}%` : 0, background: GRADE_COLORS[gradeFromSeverity((i + 0.5) / BINS, draft)] }} />
            ))}
          </div>
          {(['B', 'C', 'D', 'E'] as const).map((k) => (
            <div key={k} className="pointer-events-none absolute inset-y-0 w-px bg-ink" style={{ left: `${draft[k] * 100}%` }}>
              <span className="absolute top-0 left-1 text-[12px] font-bold text-ink">{k}</span>
            </div>
          ))}
        </div>
        <div className="num mt-1 flex justify-between border-t border-border pt-1 text-[11px] text-ink-3"><span>0 良い</span><span>異常度（高さは平方根目盛り）</span><span>1 悪い</span></div>
      </div>
      <div className="grid gap-x-5 gap-y-1.5 sm:grid-cols-2">
        {(['B', 'C', 'D', 'E'] as const).map((k) => (
          <label key={k} className="grid grid-cols-[112px_1fr_40px] items-center gap-2 text-[12.5px]">
            <span className="truncate"><span className="mr-1.5 inline-block h-[9px] w-[9px]" style={{ background: GRADE_COLORS[k] }} />{k} {gradeLabel(k, profile)}</span>
            <input id={`threshold-${k}`} type="range" min={0.03} max={0.98} step={0.01} value={draft[k]} onChange={(e) => { setHint(null); setDraft((d) => normalizeThresholds({ ...d, [k]: Number(e.target.value) })) }} className="h-6 w-full" style={{ accentColor: GRADE_COLORS[k] }} />
            <span className={`num text-right ${Math.abs(draft[k] - current[k]) > 1e-6 ? 'font-bold text-yellow' : 'text-ink'}`}>{draft[k].toFixed(2)}</span>
          </label>
        ))}
      </div>
      {hint && <p role="status" className="border-l-2 border-cyan bg-cyan/10 px-3 py-2 text-[13px]">{hint}</p>}
      <table className="w-full text-[13px]">
        <thead><tr className="border-b border-border text-right text-[12px] text-ink-2"><th className="py-1 text-left font-normal">再判定の結果</th><th className="font-normal">今の境界</th><th className="font-normal">この案</th><th className="font-normal">差</th></tr></thead>
        <tbody>
          {rows.map(([label, f, lower], i) => {
            const a = f(w.before)
            const b = f(w.after)
            const na = i >= 3 && !w.before.labelled
            const diff = b - a
            return (
              <tr key={label} className="border-b border-border-2 text-right">
                <td className="py-[5px] text-left text-ink-2">{label}</td>
                <td className="num">{na ? '—' : a}</td>
                <td className="num">{na ? '—' : b}</td>
                <td className={`num ${na || !diff ? 'text-ink-3' : lower ? (diff < 0 ? 'text-green' : 'text-red') : 'text-ink'}`}>{na ? '—' : diff > 0 ? `+${diff}` : diff < 0 ? diff : '±0'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {w.changed.length > 0 && (
        <div>
          <div className="mb-1.5 text-[12px] text-ink-2">判定が変わる対象 {w.changed.length}件（新しい順）</div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {w.changed.slice(-14).reverse().map((c) => (
              <div key={c.record.key} className="w-[92px] shrink-0">
                <SnapshotImage recordKey={c.record.key} alt={`${c.record.objectId} の切り抜き`} box className="h-[70px] w-full" />
                <div className="num text-[12px]">{c.record.objectId}</div>
                <div className="text-[11px] leading-tight text-ink-2">{decisionJa(c.from, profile)}→<b className={decisionColor[c.to]}>{decisionJa(c.to, profile)}</b></div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
        <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[12px] text-ink-2">変更の理由（履歴に残ります）
          <input id="threshold-note" className="field w-full" value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button className="btn" disabled={isDefault} onClick={() => { setHint(null); setDraft({ ...GRADE_THRESHOLDS }) }}>既定値</button>
        <button className="btn" disabled={!dirty} onClick={() => { setHint(null); setDraft(current) }}>やめる</button>
        <button className="btn btn-primary !font-bold" disabled={!dirty} onClick={() => { getController().applyGradeThresholds(draft, note.trim()); setNote(''); toast('新しい境界で検査しています') }}>適用する</button>
      </div>
      {log.length > 0 && (
        <details><summary className="cursor-pointer text-[12px] text-ink-2 hover:text-ink">変更履歴 {log.length}件</summary>
          <ul className="mt-1.5 text-[12px]">
            {[...log].reverse().map((c) => (
              <li key={c.ts} className="flex flex-wrap gap-x-3 border-b border-border-2 py-1"><span className="num text-ink-2">{formatClock(c.ts).slice(0, 8)}</span><span className="num">{(['B', 'C', 'D', 'E'] as const).filter((k) => c.before[k] !== c.after[k]).map((k) => `${k} ${c.before[k].toFixed(2)}→${c.after[k].toFixed(2)}`).join('、')}</span><span className="text-ink-2">{c.note}</span></li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  )
}

const cost = (tokens: number) => {
  const usd = (tokens / 1e6) * JEV_USD_PER_MTOK
  return usd < 0.01 ? '0.01ドル未満' : `約${usd.toFixed(2)}ドル`
}

/** Jev と計算の結論を見比べる（接続時だけ） */
function Comparison({ records, profile }: { records: InspectionRecord[]; profile: InspectionProfile }) {
  const usage = useInspectionStore((s) => s.jevUsage)
  const problem = useInspectionStore((s) => s.jevProblem)
  const live = useInspectionStore((s) => s.mode === 'JEV_LIVE')
  const c = useMemo(() => compareEngines(records), [records])
  if (!live) return null
  return (
    <Panel title="Jev と計算の比較" bodyClassName="p-3">
      {problem && <p className="mb-2.5 border-l-2 border-yellow bg-yellow/10 px-3 py-2 text-[13px]">{problem}。計算での判断または人の確認に切り替えています。</p>}
      {c.compared > 0 ? (
        <>
          <p className="text-[13px]"><span className="num text-[24px] leading-tight">{ratio(c.same, c.compared)}</span> で結論が一致<span className="ml-2 text-[12px] text-ink-2">Jev が判断した {c.compared}件中 {c.same}件</span></p>
          {c.pairs.length > 0 && (
            <table className="mt-2 w-full text-[12.5px]">
              <thead><tr className="border-b border-border text-left text-[12px] text-ink-2"><th className="py-1 font-normal">計算</th><th className="font-normal">Jev</th><th className="text-right font-normal">件数</th></tr></thead>
              <tbody>{c.pairs.map((p) => <tr key={p.rule + p.jev} className="border-b border-border-2"><td className="py-[4px]">{decisionJa(p.rule, profile)}</td><td>{decisionJa(p.jev, profile)}</td><td className="num text-right">{p.count}</td></tr>)}</tbody>
            </table>
          )}
          <p className="mt-2 text-[12px] leading-relaxed text-ink-2">どちらが正しいかは、確認画面での人の判定と突き合わせて判断してください。</p>
        </>
      ) : (
        <p className="text-[13px] leading-relaxed text-ink-2">{profile.photoJudged ? 'この検査は Jev が画像だけで判断しています。計算での判断は無いので、比べる相手は人の判定です。' : 'Jev が判断した記録がたまると、計算の結論との一致率が出ます。'}</p>
      )}
      {usage && (
        <p className="num mt-2 border-t border-border-2 pt-2 text-[12px] text-ink-2">
          Jev {usage.calls}回・計算 {usage.byRule}件・入力 {usage.inputTokens.toLocaleString('ja-JP')}トークン（{cost(usage.inputTokens)}）{usage.model && `・${usage.model}`}
        </p>
      )}
    </Panel>
  )
}

/** 判定の正しさ。正解の由来を必ず添える */
function Accuracy({ records, profile }: { records: InspectionRecord[]; profile: InspectionProfile }) {
  const t = useMemo(() => tallyRecorded(records), [records])
  const stats = useInspectionStore((s) => s.reviewStats)
  const human = GRADE_ORDER.map((g) => ({ g, ...stats[g] })).filter((r) => r.pass + r.reject > 0)
  const cells: Array<[string, string, string]> = [
    ['見逃し率', ratio(t.escape, t.defect), `欠陥 ${t.defect}件中 ${t.escape}件`],
    ['過検出率', ratio(t.overkill, t.good), `良品 ${t.good}件中 ${t.overkill}件`],
    ['人の確認率', ratio(t.review, t.total), `全 ${t.total}件中 ${t.review}件`],
  ]
  return (
    <Panel title="判定の正しさ" bodyClassName="p-3">
      <div className="grid grid-cols-3 gap-3">
        {cells.map(([k, v, note]) => (
          <div key={k} className="min-w-0"><div className="text-[12px] text-ink-2">{k}</div><div className="num text-[24px] leading-tight">{v}</div><div className="text-[11.5px] leading-snug text-ink-3">{note}</div></div>
        ))}
      </div>
      <p className="mt-2.5 text-[12px] leading-relaxed text-ink-2">
        {profile.truthSource === 'injected' && '正解はデモ用に注入した良否です。実際の製品での性能ではありません。'}
        {profile.truthSource === 'synthetic' && '正解は合成映像の真値です。計測は画素から行っているので、計測誤差も含んだ値です。'}
        {profile.truthSource === 'none' && (t.labelled ? `正解は人の判定 ${t.labelled}件だけです。確認に回った難しい対象に偏ります。` : 'この映像には正解がありません。確認画面で人が判定すると、それを正解として計算します。')}
      </p>
      {human.length > 0 && (
        <table className="mt-2.5 w-full text-[12.5px]">
          <thead><tr className="border-b border-border text-right text-[12px] text-ink-2"><th className="py-1 text-left font-normal">人の判定</th>{human.map((r) => <th key={r.g} className="font-normal">{r.g}</th>)}</tr></thead>
          <tbody>
            <tr className="text-right"><td className="py-[3px] text-left text-ink-2">{decisionJa('PASS', profile)}</td>{human.map((r) => <td key={r.g} className="num">{r.pass}</td>)}</tr>
            <tr className="text-right"><td className="py-[3px] text-left text-ink-2">{decisionJa('REJECT', profile)}</td>{human.map((r) => <td key={r.g} className="num">{r.reject}</td>)}</tr>
          </tbody>
        </table>
      )}
    </Panel>
  )
}

function Reasons({ records, profile }: { records: InspectionRecord[]; profile: InspectionProfile }) {
  const list = useMemo(() => reasonPareto(records), [records])
  const max = list[0]?.count ?? 1
  return (
    <Panel title={`${decisionJa('PASS', profile)}にしなかった理由`} bodyClassName="p-3">
      {!list.length && <p className="text-[13px] text-ink-2">該当はありません。</p>}
      {list.map((r) => (
        <div key={r.decision + r.reason} className="mb-2 last:mb-0">
          <div className="flex justify-between gap-2 text-[12.5px]"><span className="truncate">{reasonJa(r.reason, profile)}<span className="ml-1.5 text-ink-2">{decisionJa(r.decision, profile)}</span></span><span className="num shrink-0">{r.count}</span></div>
          <div className="mt-0.5 h-[7px] bg-border-2"><div className={`h-full bg-current ${decisionColor[r.decision]}`} style={{ width: `${(r.count / max) * 100}%` }} /></div>
        </div>
      ))}
    </Panel>
  )
}

function Timeline({ records }: { records: InspectionRecord[] }) {
  const t = useMemo(() => gradeTimeline(records), [records])
  return (
    <Panel title="グレード構成の推移" right={<span className="text-[11px] font-normal text-ink-2">左が古い</span>} bodyClassName="p-3">
      <div className="flex h-[92px] gap-[3px]">
        {t.map((b) => (
          <div key={b.from} className="flex min-w-0 flex-1 flex-col-reverse gap-[1px]" title={`${formatClock(b.from).slice(0, 8)}〜 ${b.total}件：${GRADE_ORDER.map((g) => `${g} ${b.grades[g]}`).join(' ')}`}>
            {GRADE_ORDER.map((g) => b.grades[g] > 0 && <div key={g} style={{ flex: b.grades[g], background: GRADE_COLORS[g] }} />)}
          </div>
        ))}
      </div>
      <div className="num mt-1.5 flex flex-wrap justify-between gap-x-3 text-[11.5px] text-ink-2">
        <span>{t.length > 0 && formatClock(t[0].from).slice(0, 8)}</span>
        <span className="flex gap-2.5">{GRADE_ORDER.map((g) => <span key={g}><span className="mr-1 inline-block h-[8px] w-[8px]" style={{ background: GRADE_COLORS[g] }} />{g}</span>)}</span>
        <span>{t.length > 0 && formatClock(t[t.length - 1].to).slice(0, 8)}</span>
      </div>
    </Panel>
  )
}

const FILTERS: Array<ObjectDecision | 'ALL' | 'HUMAN'> = ['ALL', 'PASS', 'HUMAN_REVIEW', 'REJECT', 'HUMAN']
const ROWS = 50

function History({ records, profile }: { records: InspectionRecord[]; profile: InspectionProfile }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [limit, setLimit] = useState(ROWS)
  const list = useMemo(() => {
    const id = q.trim().replace(/^#/, '')
    return records.filter((r) => (filter === 'ALL' || (filter === 'HUMAN' ? !!r.humanOverride : finalResult(r) === filter)) && (!id || r.objectId.includes(id))).reverse()
  }, [records, filter, q])
  const name = (f: (typeof FILTERS)[number]) => (f === 'ALL' ? 'すべて' : f === 'HUMAN' ? '人が判定' : decisionJa(f, profile))
  return (
    <Panel
      title="検査履歴"
      className="shrink-0"
      right={<span className="num text-[12px] font-normal text-ink-2">{list.length}件</span>}
      bodyClassName="p-3"
    >
      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap" role="group" aria-label="判定で絞り込む">
          {FILTERS.map((f) => <button key={f} aria-pressed={filter === f} className={`btn -ml-px first:ml-0 ${filter === f ? 'btn-active' : ''}`} onClick={() => { setFilter(f); setLimit(ROWS) }}>{name(f)}</button>)}
        </div>
        <input id="history-search" className="field w-[150px]" type="search" inputMode="numeric" placeholder="追跡番号" aria-label="追跡番号で探す" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead><tr className="border-b border-border text-left text-[12px] whitespace-nowrap text-ink-2"><th className="w-[64px] py-1 font-normal">画像</th><th className="font-normal">番号</th><th className="font-normal">判定</th><th className="hidden font-normal sm:table-cell">理由</th><th className="text-right font-normal">異常度</th><th className="hidden text-right font-normal sm:table-cell">確信度</th><th className="hidden text-right font-normal sm:table-cell">時刻</th></tr></thead>
          <tbody>
            {list.slice(0, limit).map((r) => (
              <Row key={r.key} r={r} profile={profile} open={open === r.key} toggle={() => setOpen((o) => (o === r.key ? null : r.key))} />
            ))}
          </tbody>
        </table>
      </div>
      {list.length > limit && <button className="btn mt-2.5" onClick={() => setLimit((n) => n + ROWS)}>さらに表示（残り {list.length - limit}件）</button>}
      {!list.length && <p className="py-4 text-[13px] text-ink-2">条件に合う記録はありません。</p>}
    </Panel>
  )
}

function Row({ r, profile, open, toggle }: { r: InspectionRecord; profile: InspectionProfile; open: boolean; toggle: () => void }) {
  const g = r.decision.grade
  const ev = r.state.evidence
  const facts: Array<[string, string]> = [
    ['自動の判断', `${decisionJa(r.decision.result, profile)}（確信度 ${pct(r.decision.confidence)}・${ENGINE_JA[r.decision.engine]}）`],
    ...(r.decision.shadow ? [['計算だけなら', `${decisionJa(r.decision.shadow.decision, profile)}（${r.decision.shadow.grade}）`] as [string, string]] : []),
    ['人の判定', r.humanOverride ? `${decisionJa(r.humanOverride, profile)}${r.reviewedAt ? `（${formatClock(r.reviewedAt).slice(0, 8)}）` : ''}` : 'なし'],
    ['理由', reasonJa(r.decision.reason, profile)],
    ...(r.measurement ? [[profile.measurement?.label ?? '計測値', profile.measurement?.method === 'size' ? `${r.measurement.value.toFixed(2)}×` : pct(r.measurement.value, 1)] as [string, string]] : [[`${profile.attributeLabel}の信頼度`, r.vision.attribute.toFixed(2)] as [string, string]]),
    ['証拠', ev ? `${ev.samples}回の読み・安定度 ${ev.stability.toFixed(2)}` : '—'],
    ['再検査', (r.state.previousFailures ?? 0) > 0 ? 'あり' : 'なし'],
    ['映像の位置', `${r.videoTime.toFixed(2)}秒`],
    ...(r.truth ? [['デモの正解', { good: '良品', borderline: '境界品', defect: '欠陥' }[r.truth]] as [string, string]] : []),
  ]
  return (
    <>
      <tr className={`cursor-pointer border-b border-border-2 hover:bg-panel-2 ${open ? 'bg-panel-2' : ''}`} onClick={toggle}>
        <td className="py-1"><SnapshotImage recordKey={r.key} alt="" className="h-[36px] w-[48px]" /></td>
        <td className="num"><button className="min-h-[32px] text-cyan hover:underline" aria-expanded={open} onClick={(e) => { e.stopPropagation(); toggle() }}>{r.objectId}</button></td>
        <td className="whitespace-nowrap">{g && <span className="mr-2 inline-block w-[20px] text-center font-bold text-bg" style={{ background: GRADE_COLORS[g] }}>{g}</span>}<span className={decisionColor[finalResult(r)]}>{decisionJa(finalResult(r), profile)}</span>{r.humanOverride && <span className="ml-1.5 text-[12px] text-violet">人</span>}</td>
        <td className="hidden max-w-[320px] truncate text-ink-2 sm:table-cell">{reasonJa(r.decision.reason, profile)}</td>
        <td className="num text-right">{r.decision.severity?.toFixed(2)}</td>
        <td className="num hidden text-right sm:table-cell">{pct(r.decision.confidence)}</td>
        <td className="num hidden text-right text-ink-2 sm:table-cell">{formatClock(r.ts).slice(0, 8)}</td>
      </tr>
      {open && (
        <tr className="border-b border-border bg-bg-2">
          <td colSpan={7} className="p-3">
            <div className="flex flex-wrap gap-4">
              <SnapshotImage recordKey={r.key} alt={`${r.objectId} の切り抜き`} box className="h-[180px] w-[220px]" />
              <dl className="grid min-w-[240px] flex-1 content-start gap-x-6 sm:grid-cols-2">
                {facts.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-border-2 py-1"><dt className="shrink-0 text-ink-2">{k}</dt><dd className="text-right">{v}</dd></div>)}
              </dl>
            </div>
          </td>
        </tr>
      )}
    </>
  )
}
