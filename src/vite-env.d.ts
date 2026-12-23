/// <reference types="vite/client" />

/** vite.config.ts が注入するビルド時の真偽値。API キー自体はクライアントへ渡さない。 */
declare const __JEV_KEY_PRESENT__: boolean
/** 画像を Jev に送るか（JEV_IMAGES=off で false） */
declare const __JEV_IMAGES__: boolean

/** 単一 HTML ビルドが埋め込む資産（scripts/build-single-html.mjs 参照） */
interface Window {
  __JEV_EMBEDDED__?: {
    profiles?: Record<
      string,
      {
        videoDataUrl?: string
        /** 別ファイルの映像（公開ページ用） */
        videoUrl?: string
        detections?: import('@/types/inspection').RawDetection[]
      }
    >
  }
}
