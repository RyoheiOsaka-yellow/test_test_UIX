import { useCallback, useEffect, useState } from 'react'

export type ViewId = 'live' | 'review' | 'analysis'
const read = (): ViewId => {
  const h = location.hash.slice(1)
  return h === 'review' || h === 'analysis' ? h : 'live'
}

/** 画面の切替。URL のハッシュに残し、再読込や共有でも同じ画面を開く */
export function useView(): [ViewId, (v: ViewId) => void] {
  const [view, setView] = useState<ViewId>(read)
  useEffect(() => {
    const on = () => setView(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const go = useCallback((v: ViewId) => {
    location.hash = v
    setView(v)
  }, [])
  return [view, go]
}
