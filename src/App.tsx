import { useEffect } from 'react'
import { AnomalyPanel } from './components/AnomalyPanel'
import { AnalysisView } from './components/AnalysisView'
import { DecisionPanel } from './components/DecisionPanel'
import { EventLog } from './components/EventLog'
import { DecisionRateChart, DetailChart } from './components/InspectionChart'
import { KpiHeader } from './components/KpiHeader'
import { LineDecisionPanel } from './components/LineDecisionPanel'
import { ProfileNav } from './components/ProfileNav'
import { ReviewView } from './components/ReviewView'
import { TransportBar } from './components/TransportBar'
import { VideoInspection } from './components/VideoInspection'
import { getController } from './services/inspectionController'
import { useInspectionStore } from './services/inspectionStore'
import { useToast } from './services/toast'
import { useView, type ViewId } from './views'

const TABS: Array<[ViewId, string]> = [
  ['live', 'ライブ'],
  ['review', '確認'],
  ['analysis', '分析'],
]

function Header({ view, go }: { view: ViewId; go: (v: ViewId) => void }) {
  const profile = useInspectionStore((s) => s.profile)
  const pending = useInspectionStore((s) => s.kpi.pendingReview)
  const mode = useInspectionStore((s) => s.mode)
  const alert = useInspectionStore((s) => s.lineAlert)
  const camera = useInspectionStore((s) => s.status.camera)
  const jev = useInspectionStore((s) => s.status.jev)
  const problem = useInspectionStore((s) => s.jevProblem)
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0">
        <h1 className="text-[16px] leading-tight font-bold">JEV 外観検査</h1>
        <p className="truncate text-[12px] text-ink-2">{profile.lineName}・{profile.name}</p>
      </div>
      <div role="tablist" aria-label="画面" className="order-last flex w-full border-b border-border sm:order-none sm:w-auto">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={view === id}
            onClick={() => go(id)}
            className={`-mb-px min-h-[40px] flex-1 border-b-2 px-5 text-[14px] sm:flex-none ${view === id ? 'border-cyan font-bold text-ink' : 'border-transparent text-ink-2 hover:text-ink'}`}
          >
            {label}
            {id === 'review' && pending > 0 && <span className="num ml-1.5 bg-violet px-1.5 py-[1px] text-[12px] font-bold text-bg">{pending > 999 ? '999+' : pending}</span>}
          </button>
        ))}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2 text-[12px]">
        {alert.active && (
          <span role="status" className="bg-red px-2 py-1 font-bold text-bg">{alert.message} {(alert.rejectRate * 100).toFixed(1)}%</span>
        )}
        {camera === 'DEGRADED' && <span role="status" className="bg-yellow px-2 py-1 font-bold text-bg">カメラの信頼度が低下</span>}
        <span className={`border px-2 py-1 ${mode === 'JEV_LIVE' ? (problem ? 'border-yellow text-yellow' : 'border-green text-green') : 'border-cyan/60 text-cyan'}`} title={problem ? `${problem}。計算での判断または人の確認に切り替えています` : mode === 'JEV_LIVE' ? 'Jev API が判断しています' : 'Jev に接続していません。規則ベースの模擬エンジンが判断しています'}>
          {mode === 'JEV_LIVE' ? (jev === 'FALLBACK' ? 'Jev を使えません' : 'Jev 接続') : '判断は模擬エンジン'}
        </span>
      </div>
    </header>
  )
}

export default function App() {
  const controller = getController()
  const [view, go] = useView()
  const toast = useToast()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.code !== 'Space' || el.closest('button, input, select, textarea, summary, a')) return
      e.preventDefault()
      if (controller.store.getState().playing) controller.pause()
      else void controller.play()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [controller])

  const live = view === 'live'
  return (
    <div className="flex min-h-full flex-col gap-2.5 p-2.5 fit:h-full fit:min-h-0">
      <Header view={view} go={go} />
      <KpiHeader go={go} />
      <div className="relative flex-1 fit:min-h-0">
        {/* ほかの画面を見ている間も検査は続くので、ライブ画面は外さず隠すだけにする（幅を保たないと画素の計測が止まる） */}
        <div
          aria-hidden={!live}
          inert={!live}
          className={`grid gap-2.5 fit:h-full lg:grid-cols-[192px_minmax(0,1fr)_312px] ${live ? '' : 'pointer-events-none invisible absolute inset-x-0 top-0 h-full overflow-hidden'}`}
        >
          <aside className="flex min-h-0 flex-col gap-2.5 fit:overflow-y-auto">
            <ProfileNav />
          </aside>
          <main className="contents min-h-0 min-w-0 flex-col gap-2.5 lg:flex">
            <VideoInspection />
            <TransportBar />
            <div className="order-last grid min-h-0 min-w-0 shrink-0 gap-2.5 lg:order-none lg:h-[190px] lg:grid-cols-[1fr_1fr_1.15fr]">
              <DecisionRateChart />
              <DetailChart />
              <EventLog />
            </div>
          </main>
          <aside className="flex min-h-0 flex-col gap-2.5 fit:overflow-y-auto">
            <DecisionPanel />
            <LineDecisionPanel />
            <AnomalyPanel go={go} />
          </aside>
        </div>
        {view === 'review' && <ReviewView />}
        {view === 'analysis' && <AnalysisView />}
      </div>
      {toast && (
        <div role="status" className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 px-4 py-2.5 text-[13px] font-bold text-bg shadow-xl ${toast.tone === 'ok' ? 'bg-ink' : 'bg-yellow'}`}>
          {toast.text}
        </div>
      )}
    </div>
  )
}
