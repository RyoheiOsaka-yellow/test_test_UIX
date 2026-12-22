import { useSyncExternalStore } from 'react'

/** 操作結果の短い通知（1 件だけ、4 秒で消える） */
let current: { id: number; text: string; tone: 'ok' | 'warn' } | null = null
let seq = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function toast(text: string, tone: 'ok' | 'warn' = 'ok') {
  const id = ++seq
  current = { id, text, tone }
  emit()
  setTimeout(() => {
    if (current?.id === id) {
      current = null
      emit()
    }
  }, 4000)
}

export const useToast = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
