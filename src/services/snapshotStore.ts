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

interface CropOptions {
  /** 物体の周囲をどれだけ含めるか（枠の大きさに対する割合） */
  context: number
  maxSide: number
  /** 短い辺がこれに満たなければ余白を足す */
  minSide: number
  maxScale: number
  quality: number
  /** 対象を枠線で示す（隣の物体と取り違えないように） */
  outline?: string
}
const THUMB: CropOptions = { context: 0.45, maxSide: 260, minSide: 8, maxScale: 3, quality: 0.78 }
/** Jev の画像は一辺 280〜1568 px。外れると依頼ごと拒否される */
export const JEV_IMAGE_MIN = 280
const PHOTO: CropOptions = { context: 0.35, maxSide: 768, minSide: JEV_IMAGE_MIN, maxScale: 8, quality: 0.9, outline: '#ff00ff' }

export class SnapshotStore {
  private map = new Map<string, Snapshot>()
  /** 判断に送る画像（1 回読んだら消す） */
  private photos = new Map<string, string>()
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
    this.photos.clear()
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

  /** Jev に送る JPEG（base64）を用意する。周囲も少し含めて切り、どれが対象かを枠線で示す */
  preparePhoto(key: string, src: HTMLVideoElement | HTMLCanvasElement | null, bbox: NormalizedBBox) {
    const img = this.crop(src, bbox, PHOTO)
    if (img) this.photos.set(key, img.url.slice(img.url.indexOf(',') + 1))
  }

  takePhoto(key: string): string | undefined {
    const p = this.photos.get(key)
    this.photos.delete(key)
    return p
  }

  /** 一覧・確認画面に出す切り抜き */
  capture(src: HTMLVideoElement | HTMLCanvasElement | null, bbox: NormalizedBBox): Snapshot | null {
    return this.crop(src, bbox, THUMB)
  }

  /** 映像（または合成キャンバス）から物体の周辺を切り抜く。画素が読めなければ null */
  private crop(src: HTMLVideoElement | HTMLCanvasElement | null, bbox: NormalizedBBox, o: CropOptions): Snapshot | null {
    if (!src || typeof document === 'undefined') return null
    const isVideo = src instanceof HTMLVideoElement
    const sw = isVideo ? src.videoWidth : src.width
    const sh = isVideo ? src.videoHeight : src.height
    if (!sw || !sh) return null
    const px = Math.max(bbox[2] * o.context, o.context * 0.045)
    const py = Math.max(bbox[3] * o.context, o.context * 0.067)
    const x0 = Math.max(0, bbox[0] - px)
    const y0 = Math.max(0, bbox[1] - py)
    const x1 = Math.min(1, bbox[0] + bbox[2] + px)
    const y1 = Math.min(1, bbox[1] + bbox[3] + py)
    const cw = (x1 - x0) * sw
    const ch = (y1 - y0) * sh
    if (cw < 4 || ch < 4) return null
    const k = Math.min(o.maxSide / cw, o.maxSide / ch, o.maxScale)
    const iw = Math.round(cw * k)
    const ih = Math.round(ch * k)
    const w = Math.max(o.minSide, iw)
    const h = Math.max(o.minSide, ih)
    const dx = Math.round((w - iw) / 2)
    const dy = Math.round((h - ih) / 2)
    this.canvas ??= document.createElement('canvas')
    this.canvas.width = w
    this.canvas.height = h
    try {
      const g = this.canvas.getContext('2d')!
      g.fillStyle = '#808080'
      g.fillRect(0, 0, w, h)
      g.drawImage(src, x0 * sw, y0 * sh, cw, ch, dx, dy, iw, ih)
      const bx = dx + ((bbox[0] - x0) / (x1 - x0)) * iw
      const by = dy + ((bbox[1] - y0) / (y1 - y0)) * ih
      const bw = (bbox[2] / (x1 - x0)) * iw
      const bh = (bbox[3] / (y1 - y0)) * ih
      if (o.outline) {
        g.strokeStyle = o.outline
        g.lineWidth = 4
        g.strokeRect(bx - 2, by - 2, bw + 4, bh + 4)
      }
      return {
        url: this.canvas.toDataURL('image/jpeg', o.quality),
        width: w,
        height: h,
        box: [bx / w, by / h, bw / w, bh / h],
      }
    } catch {
      return null
    }
  }
}

export const snapshotStore = new SnapshotStore()
