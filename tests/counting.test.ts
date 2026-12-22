import { describe, expect, test } from 'vitest'
import { assignConditions } from '@/data/demoDetections'
import { SCENARIOS } from '@/data/scenarios'
import { PROFILES } from '@/profiles'
import { simulateObjectDecision } from '@/services/decisionEngine'
import { EventBus } from '@/services/eventBus'
import { VideoDetectionSimulator } from '@/services/videoDetectionSimulator'
import { loadTracks, playOnce } from './helpers'

/** ライン通過の記録が、描画の速さ・判断の遅さ・周回で変わらないこと */
describe('計数', () => {
  test.each(['bottle-cap', 'road-scan', 'tomato-harvest', 'parcel-label', 'pcb-assembly'])('%s: 通過した全数を記録する', async (id) => {
    for (const [fps, latencyMs] of [[8, 80], [30, 80], [60, 80], [30, 1500]] as const) {
      const r = await playOnce(id, { fps, latencyMs })
      expect(r.completed.length, `${fps}fps / 遅延${latencyMs}ms`).toBe(r.expected)
    }
  })

  test('potato-count: 二重検出を除いた全数を記録し、描画速度で変わらない', async () => {
    const counts = []
    for (const fps of [8, 30, 60]) {
      const r = await playOnce('potato-count', { fps })
      const skipped = r.events.filter((e) => e.type === 'DUPLICATE_SKIPPED').length
      expect(r.completed.length + skipped).toBe(r.expected)
      counts.push(r.completed.length)
    }
    expect(new Set(counts).size).toBe(1)
    console.log('potato', counts)
  })

  test('場面の切り替わりをまたぐ追跡は残らない', () => {
    for (const id of ['tomato-harvest', 'fall-detection']) {
      const cuts = PROFILES[id].sceneCuts!
      const tracks = loadTracks(id)
      expect(tracks.length).toBeGreaterThan(0)
      expect(new Set(tracks.map((t) => t.id)).size).toBe(tracks.length)
      for (const t of tracks) expect(cuts.some((c) => t.keyframes![0].t < c - 1e-6 && t.keyframes!.at(-1)!.t >= c), `${id} #${t.id}`).toBe(false)
    }
  })

  test('周回しても 1 周ごとに同じ数を記録し、記録キーは重複しない', async () => {
    const r = await playOnce('bottle-cap', { fps: 30, loops: 3 })
    expect(r.completed.length).toBe(r.expected * 3)
    const keys = r.completed.map((e) => (e.data as { record: { key: string } }).record.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  test('返答待ちの判断は、周回では記録し、やり直しでは捨てる', async () => {
    for (const [countLoop, recorded] of [[true, true], [false, false]] as const) {
      const profile = PROFILES['bottle-cap']
      const tracks = assignConditions(loadTracks('bottle-cap'), SCENARIOS.normal)
      const waiting: Array<() => void> = []
      const bus = new EventBus()
      let done = 0
      bus.on('INSPECTION_COMPLETED', () => done++)
      const sim = new VideoDetectionSimulator({
        bus,
        decide: async (state) => {
          await new Promise<void>((r) => waiting.push(r))
          return { ...simulateObjectDecision(state, ['PASS', 'REJECT', 'HUMAN_REVIEW']), latencyMs: 1, engine: 'simulation' }
        },
      })
      sim.load(tracks, SCENARIOS.normal, profile, 0)
      for (let t = 0; t < 6; t += 1 / 30) sim.update(t)
      const n = waiting.length
      expect(n).toBeGreaterThan(3)
      sim.reset(0, countLoop)
      waiting.forEach((r) => r())
      await new Promise((r) => setTimeout(r, 5))
      expect(done).toBe(recorded ? n : 0)
    }
  })

  test('判定は描画速度で変わらない', async () => {
    const run = async (fps: number) => (await playOnce('bottle-cap', { fps })).completed.map((e) => `${e.objectId}:${(e.data as { decision: { decision: string } }).decision.decision}`).sort()
    expect(await run(10)).toEqual(await run(60))
  })

  test('一時停止中に証拠を積み増さない', async () => {
    const r = await playOnce('potato-count', { fps: 30 })
    const evidence = r.completed.map((e) => (e.data as { state: { evidence?: { samples: number } } }).state.evidence!.samples)
    expect(Math.max(...evidence)).toBeLessThanOrEqual(30)
    const before = r.events.length
    for (let i = 0; i < 100; i++) r.sim.update(8.0)
    expect(r.events.length).toBe(before)
  })
})
