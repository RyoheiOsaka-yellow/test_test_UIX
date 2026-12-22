import { useEffect, useRef, useState } from 'react'
import { Layers, Pause, Play, RotateCcw } from 'lucide-react'
import type { OverlaySettings, PlaybackRate } from '@/types/inspection'
import { getController } from '@/services/inspectionController'
import { useInspectionStore } from '@/services/inspectionStore'

const TOGGLES: Array<[keyof OverlaySettings, string]> = [
  ['overlay', '検知結果を重ねる'],
  ['boundingBox', '枠'],
  ['confidence', '数値'],
  ['trackingId', '追跡番号'],
  ['inspectionGate', '検査位置'],
  ['jevDecision', '判定'],
]

/** 映像の下の操作列: 再生・速度・表示の切替 */
export function TransportBar() {
  const playing = useInspectionStore((s) => s.playing)
  const rate = useInspectionStore((s) => s.playbackRate)
  const overlay = useInspectionStore((s) => s.overlay)
  const started = useInspectionStore((s) => s.demoStartedAt)
  const controller = getController()
  const barRef = useRef<HTMLDivElement>(null)
  const timeRef = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const id = window.setInterval(() => {
      const t = controller.clock.currentTime()
      const d = controller.clock.duration
      if (barRef.current) barRef.current.style.width = d ? `${Math.min(100, (t / d) * 100)}%` : '0%'
      if (timeRef.current) timeRef.current.textContent = `${t.toFixed(1)} / ${d ? d.toFixed(1) : '—'}秒`
    }, 100)
    return () => window.clearInterval(id)
  }, [controller])

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <div className="panel flex shrink-0 flex-wrap items-center gap-2 px-2 py-1.5">
      <button className={`btn ${playing ? '' : 'btn-primary'} min-w-[92px] justify-center`} onClick={() => (playing ? controller.pause() : controller.runDemo())}>
        {playing ? <Pause size={13} /> : <Play size={13} />} {playing ? '一時停止' : started ? '再開' : '開始'}
      </button>
      <button className="btn" onClick={() => controller.restart()} title="記録を消して最初から">
        <RotateCcw size={13} /> 最初から
      </button>
      <div className="order-last h-[4px] min-w-[80px] flex-1 basis-full bg-border-2 sm:order-none sm:basis-0" aria-hidden>
        <div ref={barRef} className="h-full bg-cyan" style={{ width: 0 }} />
      </div>
      <span ref={timeRef} className="num hidden w-[96px] text-right text-[11.5px] text-ink-3 sm:inline" />
      <div className="flex" role="group" aria-label="再生速度">
        {([0.5, 1, 2] as PlaybackRate[]).map((r) => (
          <button key={r} aria-pressed={rate === r} className={`btn -ml-px !px-2 ${rate === r ? 'btn-active' : ''}`} onClick={() => controller.setRate(r)}>
            {r}倍
          </button>
        ))}
      </div>
      <div className="relative ml-auto sm:ml-0" ref={menuRef}>
        <button className={`btn ${open ? 'btn-active' : ''}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Layers size={13} /> 表示
        </button>
        {open && (
          <div className="absolute right-0 bottom-full z-30 mb-1 w-52 border border-border bg-panel-2 p-2 shadow-xl">
            {TOGGLES.map(([k, label]) => (
              <label key={k} className={`flex min-h-[30px] items-center gap-2 text-[13px] ${k !== 'overlay' && !overlay.overlay ? 'text-ink-3' : 'text-ink'}`}>
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-cyan"
                  checked={overlay[k]}
                  disabled={k !== 'overlay' && !overlay.overlay}
                  onChange={() => controller.store.update((s) => ({ overlay: { ...s.overlay, [k]: !s.overlay[k] } }))}
                />
                {label}
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
