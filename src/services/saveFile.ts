/**
 * ファイルの保存。通常のブラウザでは <a download>、claude.ai のアーティファクト内では
 * downloads 機能（保存のたびに閲覧者が確認する）を使う。
 */
interface DownloadsApi {
  save(req: { filename: string; data: string | Blob }): Promise<{ status: string }>
}
interface ClaudeHost {
  use?: (name: string) => Promise<unknown>
}

export type SaveOutcome = 'saved' | 'declined' | 'unavailable'

const host = () => (typeof window === 'undefined' ? undefined : (window as unknown as { claude?: ClaudeHost }).claude)

export async function saveFile(filename: string, data: string, mime: string): Promise<SaveOutcome> {
  const claude = host()
  if (claude?.use) {
    const api = (await claude.use('downloads').catch(() => null)) as DownloadsApi | null
    if (!api) return 'unavailable'
    try {
      await api.save({ filename, data })
      return 'saved'
    } catch (e) {
      return (e as { code?: string }).code === 'declined' ? 'declined' : 'unavailable'
    }
  }
  const url = URL.createObjectURL(new Blob([data], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'saved'
}
