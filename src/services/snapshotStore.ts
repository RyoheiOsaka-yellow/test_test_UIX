import type { NormalizedBBox } from '@/types/inspection'

/**
 * 判定した瞬間の切り抜き画像。人の確認・履歴・レポートで「何を見て判断したか」を残すためのもの。
 * 画像は React の状態に載せず、記録キーで引く。上限を超えたら古いものから捨てる（確認待ちは残す）。
 */
export interface Snapshot {
  url: string
  width: number
  height: number
  /** 切り抜き内での物体の枠（0..1） */
  box: NormalizedBBox
}

const MAX = 600
const MAX_SIDE = 260
/** 物体の周囲をどれだけ含めるか（枠の大きさに対する割合） */
const CONTEXT = 0.45

export class SnapshotStore {
  private map = new Map<string, Snapshot>()
  private canvas: HTMLCanvasElement | null = null
  /** 捨ててはいけないキー（確認待ち）を返す */
  protectedKeys: () => ReadonlySet<string> = () => new Set()

  get(key: string) {
    return this.map.get(key)
  }

  get size() {
    return this.map.size
  }

  clear() {
    this.map.clear()
  }

  set(key: string, snap: Snapshot) {
    this.map.set(key, snap)
    if (this.map.size <= MAX) return
    const keep = this.protectedKeys()
    for (const k of this.map.keys()) {
      if (this.map.size <= MAX) break
      if (!keep.has(k)) this.map.delete(k)
    }
  }

  /** 映像（または合成キャンバス）から物体の周辺を切り抜く。画素が読めなければ null */
  capture(src: HTMLVideoElement | HTMLCanvasElement | null, bbox: NormalizedBBox): Snapshot | null {
    if (!src || typeof document === 'undefined') return null
    const isVideo = src instanceof HTMLVideoElement
    const sw = isVideo ? src.videoWidth : src.width
    const sh = isVideo ? src.videoHeight : src.height
    if (!sw || !sh) return null
    const px = Math.max(bbox[2] * CONTEXT, 0.02)
    const py = Math.max(bbox[3] * CONTEXT, 0.03)
    const x0 = Math.max(0, bbox[0] - px)
    const y0 = Math.max(0, bbox[1] - py)
    const x1 = Math.min(1, bbox[0] + bbox[2] + px)
    const y1 = Math.min(1, bbox[1] + bbox[3] + py)
    const cw = (x1 - x0) * sw
    const ch = (y1 - y0) * sh
    if (cw < 4 || ch < 4) return null
    const k = Math.min(MAX_SIDE / cw, MAX_SIDE / ch, 3)
    const w = Math.max(8, Math.round(cw * k))
    const h = Math.max(8, Math.round(ch * k))
    this.canvas ??= document.createElement('canvas')
    this.canvas.width = w
    this.canvas.height = h
    try {
      this.canvas.getContext('2d')!.drawImage(src, x0 * sw, y0 * sh, cw, ch, 0, 0, w, h)
      return {
        url: this.canvas.toDataURL('image/jpeg', 0.78),
        width: w,
        height: h,
        box: [(bbox[0] - x0) / (x1 - x0), (bbox[1] - y0) / (y1 - y0), bbox[2] / (x1 - x0), bbox[3] / (y1 - y0)],
      }
    } catch {
      return null
    }
  }
}

export const snapshotStore = new SnapshotStore()
