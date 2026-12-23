import { readFileSync } from 'node:fs'
import { vi } from 'vitest'
import { PROFILES } from '@/profiles'
import { SCENARIOS } from '@/data/scenarios'
import { assignConditions, configureTrigger, gateTimeOf, timelineToTracks } from '@/data/demoDetections'
import { simulateObjectDecision } from '@/services/decisionEngine'
import { EventBus } from '@/services/eventBus'
import { VideoDetectionSimulator, type DecideFn } from '@/services/videoDetectionSimulator'
import { OBJECT_DECISION_OPTIONS, type InspectionEvent, type InspectionProfile, type RawDetection, type ScenarioId } from '@/types/inspection'

export function loadTracks(profileId: string) {
  const p = PROFILES[profileId]
  configureTrigger(p.trigger)
  const raw = JSON.parse(readFileSync(`public/demo/${p.mediaDir}/detections.json`, 'utf8')) as RawDetection[]
  return timelineToTracks(raw, { minDurationSeconds: p.minTrackSeconds ?? 0.5, sceneCuts: p.sceneCuts })
}

/** 映像を fps の描画頻度・latencyMs の判断遅延で 1 周再生し、イベントを返す（時計は仮想時間） */
export async function playOnce(profileId: string, opts: { fps: number; latencyMs?: number; loops?: number; scenario?: ScenarioId; before?: (sim: VideoDetectionSimulator) => void; profile?: InspectionProfile; decide?: DecideFn }) {
  vi.useFakeTimers()
  const profile = opts.profile ?? PROFILES[profileId]
  const scenario = SCENARIOS[opts.scenario ?? 'normal']
  const tracks = assignConditions(loadTracks(profileId), scenario)
  const bus = new EventBus()
  const events: InspectionEvent[] = []
  bus.subscribe((e) => events.push(e))
  const latency = opts.latencyMs ?? 80
  const sim = new VideoDetectionSimulator({
    bus,
    decide: opts.decide ?? (async (state) => {
      await new Promise((r) => setTimeout(r, latency))
      return { ...simulateObjectDecision(state, OBJECT_DECISION_OPTIONS), latencyMs: latency, engine: 'simulation' }
    }),
  })
  opts.before?.(sim)
  sim.load(tracks, scenario, profile, 0)
  const duration = Math.max(...tracks.map((t) => t.keyframes?.at(-1)?.t ?? 0)) + 0.04
  const dt = 1 / opts.fps
  const total = duration * (opts.loops ?? 1)
  for (let t = 0; t < total; t += dt) {
    sim.update(t % duration)
    await vi.advanceTimersByTimeAsync(dt * 1000)
  }
  sim.update((total - 1e-3) % duration)
  await vi.advanceTimersByTimeAsync(3000)
  vi.useRealTimers()
  const completed = events.filter((e) => e.type === 'INSPECTION_COMPLETED')
  return { sim, events, completed, tracks, expected: tracks.filter((t) => Number.isFinite(gateTimeOf(t)) && gateTimeOf(t) > 0).length }
}
