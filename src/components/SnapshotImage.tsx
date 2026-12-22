import { ImageOff } from 'lucide-react'
import { snapshotStore } from '@/services/snapshotStore'

/** 判定した瞬間の切り抜き。box を付けると対象の枠を重ねる（密集物でどれが対象かを示す） */
export function SnapshotImage({ recordKey, alt, box = false, className = '' }: { recordKey?: string; alt: string; box?: boolean; className?: string }) {
  const s = recordKey ? snapshotStore.get(recordKey) : undefined
  if (!s) {
    return (
      <div className={`flex items-center justify-center bg-bg-2 text-ink-3 ${className}`} title="切り抜き画像なし">
        <ImageOff size={16} aria-label="画像なし" />
      </div>
    )
  }
  return (
    <svg viewBox={`0 0 ${s.width} ${s.height}`} preserveAspectRatio="xMidYMid meet" className={`bg-bg-2 ${className}`} role="img" aria-label={alt}>
      <image href={s.url} width={s.width} height={s.height} />
      {box && (
        <rect x={s.box[0] * s.width} y={s.box[1] * s.height} width={s.box[2] * s.width} height={s.box[3] * s.height} fill="none" stroke="#e4eaf1" strokeWidth="1.5" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
      )}
    </svg>
  )
}
