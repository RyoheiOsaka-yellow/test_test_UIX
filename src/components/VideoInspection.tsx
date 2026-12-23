import { useEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import type { InspectionProfile, VideoSource } from '@/types/inspection'
import { getController } from '@/services/inspectionController'
import { useInspectionStore } from '@/services/inspectionStore'
import { DetectionOverlay, drawOverlay } from './DetectionOverlay'
import { InspectionGate } from './InspectionGate'
import { SyntheticFeed, drawSyntheticFeed } from './SyntheticFeed'
import { drawSyntheticFillingFeed } from './SyntheticFillingFeed'
import { CanvasPixelSource } from '@/services/fillLevelMeter'

/** 動画ソースの探索: 単一HTMLへの埋め込み → /demo/<dir>/video.mp4 → .webm → 合成映像 */
async function probeVideo(profile: InspectionProfile): Promise<VideoSource> {
  const known = window.__JEV_EMBEDDED__?.profiles
  if (known) {
    const e = known[profile.id]
    if (e?.videoDataUrl) return { kind: 'video', url: e.videoDataUrl }
    if (!e?.videoUrl) return { kind: 'placeholder' }
    // 公開ページ: 選んだ検査の映像だけを読み込む。Blob にすると周回・シークが配信側の対応に左右されない
    try {
      const res = await fetch(e.videoUrl)
      if (res.ok) return { kind: 'video', url: (e.videoDataUrl = URL.createObjectURL(await res.blob())) }
    } catch {
      /* 合成映像へ */
    }
    return { kind: 'placeholder' }
  }
  for (const rel of [`demo/${profile.mediaDir}/video.mp4`, `demo/${profile.mediaDir}/video.webm`]) {
    const url = `${import.meta.env.BASE_URL}${rel}`
    try {
      const res = await fetch(url, { method: 'HEAD' })
      const type = res.headers.get('content-type') ?? ''
      if (res.ok && type.startsWith('video/')) return { kind: 'video', url }
    } catch {
      /* 次の候補へ */
    }
  }
  return { kind: 'placeholder' }
}

/**
 * メインの映像ステージ: 動画（または合成映像）+ キャンバス重畳 + ゲート + 検査パネル。
 * requestAnimationFrame のループを持ち、シミュレータを進めて検知結果を
 * メディア時刻に同期して描画する。
 */
export function VideoInspection() {
  const [source, setSource] = useState<VideoSource | 'probing'>('probing')
  const overlay = useInspectionStore((s) => s.overlay)
  const entered = useInspectionStore((s) => s.objectsEntered)
  const km = useInspectionStore((s) => s.scanDistanceKm)
  const skipped = useInspectionStore((s) => s.duplicatesSkipped)
  const playing = useInspectionStore((s) => s.playing)
  const started = useInspectionStore((s) => s.demoStartedAt)
  const trackSource = useInspectionStore((s) => s.trackSource)
  const profile = useInspectionStore((s) => s.profile)
  const trigger = useInspectionStore((s) => s.trigger)
  const overlayRef = useRef(overlay)
  overlayRef.current = overlay
  const profileRef = useRef(profile)
  profileRef.current = profile
  const triggerRef = useRef(trigger)
  triggerRef.current = trigger

  const videoRef = useRef<HTMLVideoElement>(null)
  const feedRef = useRef<HTMLCanvasElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    setSource('probing')
    probeVideo(profile)
      .then((src) => getController().resolveVideoSource(profile, src))
      .then((src) => {
        if (!cancelled) setSource(src)
      })
    return () => {
      cancelled = true
    }
  }, [profile])

  useEffect(() => {
    if (source === 'probing') return
    void getController().attachVideo(videoRef.current, source)
  }, [source])

  useEffect(() => {
    if (source === 'probing') return
    const controller = getController()
    const stage = stageRef.current!
    const canvas = canvasRef.current!
    const feed = feedRef.current
    const ctx = canvas.getContext('2d')!
    const feedCtx = feed?.getContext('2d') ?? null
    let raf = 0
    let w = 0
    let h = 0
    let dpr = 1

    const resize = () => {
      const rect = stage.getBoundingClientRect()
      dpr = Math.min(2, window.devicePixelRatio || 1)
      w = Math.max(1, Math.round(rect.width))
      h = Math.max(1, Math.round(rect.height))
      for (const c of [canvas, feed]) {
        if (!c) continue
        c.width = Math.round(w * dpr)
        c.height = Math.round(h * dpr)
      }
    }
    const ro = new ResizeObserver(resize)
    ro.observe(stage)
    resize()

    // 計測プロファイル用: 画素の読み出し元（実映像なら <video>、合成なら合成キャンバス）
    const image = () => (source.kind === 'video' ? videoRef.current : feedRef.current)
    controller.simulator.pixelSource = new CanvasPixelSource(image)
    controller.simulator.imageSource = image

    const frame = () => {
      const t = controller.tick()
      const sample = controller.simulator.sample(t)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      drawOverlay(ctx, w, h, sample, overlayRef.current, profileRef.current, triggerRef.current)
      if (feedCtx) {
        feedCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
        if (profileRef.current.syntheticFeed === 'filling') drawSyntheticFillingFeed(feedCtx, w, h, t, controller.simulator.groundTruth(t))
        else if (profileRef.current.syntheticFeed === 'none') {
          feedCtx.fillStyle = '#0a0e14'
          feedCtx.fillRect(0, 0, w, h)
        } else drawSyntheticFeed(feedCtx, w, h, t, controller.simulator.groundTruth(t))
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      controller.simulator.pixelSource = null
      controller.simulator.imageSource = null
    }
  }, [source])

  const isVideo = source !== 'probing' && source.kind === 'video'
  const isPlaceholder = source !== 'probing' && source.kind === 'placeholder'
  const real = trackSource === 'real'
  const facts: string[] = []
  if (profile.countUnique) facts.push(`追跡した実 ${entered}個`)
  if (profile.duplicateGuard) facts.push(`二重検出の除外 ${skipped}件`)
  if (profile.odometer) facts.push(`走査 ${km.toFixed(2)}km（時速${profile.odometer.kmh}kmと仮定）`)

  return (
    <figure className="m-0 flex min-h-0 flex-col gap-1 fit:flex-1">
      <div className="stage-box flex aspect-video w-full items-center justify-center fit:aspect-auto fit:min-h-0 fit:flex-1">
        <div ref={stageRef} className="stage relative overflow-hidden border border-border bg-black">
          {isVideo && (
            <video
              ref={videoRef}
              src={source.url}
              className="absolute inset-0 h-full w-full object-fill"
              muted
              playsInline
              preload="auto"
              onError={() => {
                // 再生できない（コーデック非対応など）場合は合成映像へ退避する
                getController().bus.emit('SYSTEM', '動画を再生できないため合成映像へ切り替えました', { severity: 'warn' })
                setSource({ kind: 'placeholder' })
              }}
            />
          )}
          {isPlaceholder && <SyntheticFeed canvasRef={feedRef} />}
          {source === 'probing' && <div className="absolute inset-0 flex items-center justify-center text-[13px] text-ink-2">映像を読み込んでいます</div>}
          <DetectionOverlay canvasRef={canvasRef} />
          <InspectionGate visible={overlay.overlay && overlay.inspectionGate} trigger={trigger} label={real || profile.syntheticFeed ? profile.triggerLabel : '検査ゲート'} />
          <span className={`pointer-events-none absolute top-2 right-2 px-2 py-1 text-[12px] font-bold ${isPlaceholder ? 'bg-yellow text-bg' : 'bg-bg/85 text-ink'}`}>
            {isPlaceholder ? '合成映像' : <>実映像<span className="hidden sm:inline">（検出は事前計算）</span></>}
          </span>
          {!playing && source !== 'probing' && (
            <button className="absolute inset-0 flex items-center justify-center bg-bg/35" onClick={() => getController().runDemo()}>
              <span className="flex items-center gap-2 bg-green px-5 py-3 text-[16px] font-bold text-bg">
                <Play size={18} fill="currentColor" /> {started ? '再開' : '検査を開始'}
              </span>
            </button>
          )}
        </div>
      </div>
      <figcaption className="flex shrink-0 flex-wrap gap-x-4 gap-y-0.5 text-[12px] text-ink-2">
        <span>{profile.cameraName}・{profile.objectLabel}検出：{real ? profile.detectorNote : '合成'}</span>
        <span className={profile.truthSource === 'injected' ? 'text-yellow' : ''}>{profile.attributeLabel}：{readingNote(profile)}</span>
        {facts.map((f) => (
          <span key={f} className="num">{f}</span>
        ))}
        {isVideo && profile.credit && (
          <a href={profile.credit.url} target="_blank" rel="noreferrer" className="text-ink-3 underline decoration-border hover:text-ink">映像：{profile.credit.text}</a>
        )}
      </figcaption>
    </figure>
  )
}

/** 属性をどう得たか。実測か注入かを映像のすぐ下に必ず出す */
function readingNote(p: InspectionProfile): string {
  if (p.photoJudged) return 'Jev が切り抜き画像を見て判断（試験提供の機能）'
  if (p.truthSource === 'injected') return '良否はデモ用の疑似注入'
  if (p.trigger.kind === 'state') return p.analyzer === 'crosswalk' ? '位置関係と速度から算出' : '骨格の時系列から算出'
  if (p.severityFromArea) return '検出枠の面積から算出'
  switch (p.measurement?.method) {
    case 'ripeness':
      return '画素の色から実測（日数は目安の表引き）'
    case 'size':
      return '枠の大きさから実測（基準比）'
    default:
      return '画素解析で実測'
  }
}
