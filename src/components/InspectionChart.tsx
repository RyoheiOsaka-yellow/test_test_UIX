import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { decisionJa } from '@/i18n/ja'
import { useInspectionStore } from '@/services/inspectionStore'
import { GRADE_COLORS } from '@/services/grading'
import type { Grade, ObjectDecision } from '@/types/inspection'
import { Panel, decisionHex } from './Panel'

const axis = { fontFamily: 'JetBrains Mono, monospace', fontSize: 11, fill: '#8595a7' }
const GRID = '#1a242e'

function useNowSecond() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000) * 1000)
  useEffect(() => {
    const id = window.setInterval(() => setNow(Math.floor(Date.now() / 1000) * 1000), 1000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

function Tip({ active, payload, label, format }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: string | number; format?: (v: number) => string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="border border-border bg-panel-2 px-2 py-1 text-[12px]">
      <div className="text-ink-2">{label}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2 text-ink">
          <span className="inline-block h-[8px] w-[8px]" style={{ background: p.color }} />
          {p.name} <span className="num ml-auto">{format ? format(p.value) : p.value}</span>
        </div>
      ))}
    </div>
  )
}

/** 直近 60 秒の判定数（3 秒ごとの積み上げ） */
export function DecisionRateChart() {
  const series = useInspectionStore((s) => s.series)
  const profile = useInspectionStore((s) => s.profile)
  const now = useNowSecond()
  const names = { pass: decisionJa('PASS', profile), review: decisionJa('HUMAN_REVIEW', profile), reject: decisionJa('REJECT', profile) }
  const data = useMemo(() => {
    const out = Array.from({ length: 20 }, (_, i) => ({ label: `${(20 - i) * 3}〜${(19 - i) * 3}秒前`, pass: 0, review: 0, reject: 0 }))
    for (const p of series) {
      const age = (now - p.t) / 1000
      const i = 19 - Math.floor(age / 3)
      if (i < 0 || i > 19) continue
      out[i].pass += p.pass
      out[i].review += p.review
      out[i].reject += p.reject
    }
    return out
  }, [series, now])
  const legend: Array<[string, ObjectDecision]> = [[names.pass, 'PASS'], [names.review, 'HUMAN_REVIEW'], [names.reject, 'REJECT']]
  return (
    <Panel
      title="判定数（直近60秒）"
      className="h-[200px] lg:h-auto"
      bodyClassName="flex flex-col px-1 pt-1.5"
    >
      <div className="flex shrink-0 flex-wrap gap-x-3 px-2 text-[11px] text-ink-2">
        {legend.map(([n, k]) => (
          <span key={k} className="flex items-center gap-1 whitespace-nowrap"><span className="inline-block h-[8px] w-[8px]" style={{ background: decisionHex[k] }} />{n}</span>
        ))}
      </div>
      <div className="min-h-0 flex-1">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 6, right: 10, left: 0, bottom: 0 }} barCategoryGap={2}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: '#25313d' }} ticks={[data[0].label, data[10].label, data[19].label]} tickFormatter={(v: string) => (v.startsWith('60') ? '-60秒' : v.startsWith('30') ? '-30秒' : '現在')} />
          <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} width={34} />
          <Tooltip content={<Tip />} cursor={{ fill: '#25313d', opacity: 0.4 }} />
          <Bar stackId="a" dataKey="pass" name={names.pass} fill={decisionHex.PASS} isAnimationActive={false} />
          <Bar stackId="a" dataKey="review" name={names.review} fill={decisionHex.HUMAN_REVIEW} isAnimationActive={false} />
          <Bar stackId="a" dataKey="reject" name={names.reject} fill={decisionHex.REJECT} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      </div>
    </Panel>
  )
}

/** 状態解析プロファイル: 異常スコアの時系列 */
function SceneScoreChart() {
  const series = useInspectionStore((s) => s.liveSeries)
  const crosswalk = useInspectionStore((s) => s.profile.analyzer === 'crosswalk')
  const now = useNowSecond()
  const data = useMemo(() => series.map((p) => ({ label: `${Math.max(0, Math.round((now - p.t) / 1000))}秒前`, v: p.value })), [series, now])
  const name = crosswalk ? '危険スコア' : '転倒スコア'
  return (
    <Panel title={`${name}（直近60秒）`} right={<span className="hidden text-[11px] font-normal whitespace-nowrap text-ink-2 xl:inline">破線 0.6 以上で警報</span>} className="h-[200px] lg:h-auto" bodyClassName="px-1 pt-1">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: '#25313d' }} interval="preserveStartEnd" minTickGap={60} />
          <YAxis domain={[0, 1]} ticks={[0, 0.5, 1]} tick={axis} tickLine={false} axisLine={false} width={34} />
          <Tooltip content={<Tip format={(v) => v.toFixed(2)} />} cursor={{ stroke: '#8595a7' }} />
          <ReferenceLine y={0.6} stroke="#e4eaf1" strokeOpacity={0.6} strokeDasharray="4 3" />
          <Area type="monotone" dataKey="v" name={name} stroke="#31c6ff" fill="#31c6ff" fillOpacity={0.15} strokeWidth={2} isAnimationActive={false} dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </Panel>
  )
}

/** 判定した対象ごとの読み（計測値または属性信頼度）。点の色はグレード */
function ReadingChart() {
  const cap = useInspectionStore((s) => s.capSeries)
  const profile = useInspectionStore((s) => s.profile)
  const m = profile.measurement
  const size = m?.method === 'size'
  const max = size ? 2 : 1
  const data = useMemo(() => cap.slice(-50).map((p) => ({ id: p.objectId, v: Math.min(max, p.attribute), grade: p.grade })), [cap, max])
  const title = m ? `${m.label}の推移` : profile.photoJudged ? `${profile.attributeLabel}が正常な確率` : `${profile.attributeLabel}の信頼度`
  const fmt = (v: number) => (size ? `${v.toFixed(2)}×` : `${Math.round(v * 100)}%`)
  // 合格の範囲だけを帯で示す（細かい境界は分析画面で扱う）
  const band: [number, number] = m ? [Math.max(0, m.target - m.tolerance), Math.min(max, m.target + m.tolerance)] : [0.75, 1]
  return (
    <Panel title={title} right={<span className="hidden text-[11px] font-normal whitespace-nowrap text-ink-2 xl:inline">破線 = 合格の範囲</span>} className="h-[200px] lg:h-auto" bodyClassName="px-1 pt-1">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="id" tick={axis} tickLine={false} axisLine={{ stroke: '#25313d' }} interval="preserveStartEnd" minTickGap={50} />
          <YAxis domain={[0, max]} ticks={size ? [0, 1, 2] : [0, 0.5, 1]} tickFormatter={fmt} tick={axis} tickLine={false} axisLine={false} width={44} />
          <Tooltip content={<Tip format={fmt} />} cursor={{ stroke: '#8595a7' }} />
          {band.filter((y) => y > 0 && y < max).map((y) => (
            <ReferenceLine key={y} y={y} stroke="#e4eaf1" strokeOpacity={0.6} strokeDasharray="4 3" />
          ))}
          <Line
            type="linear"
            dataKey="v"
            name={m?.label ?? profile.attributeLabel}
            stroke="#4a5866"
            strokeWidth={1}
            isAnimationActive={false}
            dot={(p: { cx?: number; cy?: number; index?: number; payload?: { grade?: Grade } }) => (
              <circle key={p.index} cx={p.cx} cy={p.cy} r={4} fill={p.payload?.grade ? GRADE_COLORS[p.payload.grade] : '#8595a7'} stroke="#111820" strokeWidth={1.5} />
            )}
          />
        </LineChart>
      </ResponsiveContainer>
    </Panel>
  )
}

export function DetailChart() {
  return useInspectionStore((s) => s.profile.trigger.kind === 'state') ? <SceneScoreChart /> : <ReadingChart />
}
