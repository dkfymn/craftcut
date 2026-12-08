import { contextBridge, ipcRenderer, webUtils } from 'electron'

export interface ProbeResult {
  ok: boolean
  error?: string
  duration: number
  width: number
  height: number
  hasVideo: boolean
  hasAudio: boolean
  videoCodec?: string
  pixFmt?: string
  needsProxy?: boolean
}

export interface ProxyResult {
  ok: boolean
  path?: string
  cached?: boolean
  error?: string
}

export interface FreezeFrameResult {
  ok: boolean
  path?: string
  error?: string
}

export type TransitionType =
  | 'none'
  | 'fade'
  | 'fadeBlack'
  | 'fadeWhite'
  | 'slideLeft'
  | 'slideRight'
  | 'zoomIn'
  | 'zoomOut'

/** One entry on the exporter's video or audio track, in timeline order. All times ms. */
export interface ExportSegment {
  file: string
  layer?: number
  startMs: number
  trimStartMs: number
  trimEndMs: number
  durationMs: number
  /** 0..4; 0 is silent. */
  volume: number
  speed: number
  isImage: boolean
  muted: boolean
  fadeInMs: number
  fadeOutMs: number
  brightness: number
  contrast: number
  saturation: number
  hue: number
  sepia: number
  opacity: number
  /** Intrinsic source size, for scale/pad parity. */
  sw: number
  sh: number
  scale: number
  scaleX?: number
  scaleY?: number
  flipH?: boolean
  flipV?: boolean
  x: number
  y: number
  rotation: number
  transitionIn: { type: TransitionType; durationMs: number }
  transitionOut?: { type: TransitionType; durationMs: number }
}

export type ExportAudio = ExportSegment

/** A PNG (data URL) drawn over the composed picture between startMs and endMs. */
export interface ExportOverlay {
  png: string
  layer?: number
  x: number
  y: number
  cx?: number
  cy?: number
  rotation?: number
  startMs: number
  endMs: number
}

export interface ExportPlan {
  output: string
  width: number
  height: number
  fps: number
  durationMs: number
  backgroundColor: string
  video: ExportSegment[]
  audio: ExportAudio[]
  overlays: ExportOverlay[]
  muted: boolean
  crf: number
}

export interface ExportProgress {
  id: string
  ratio: number
  status: 'running' | 'done' | 'error' | 'cancelled'
  message?: string
}

export interface AppSettings {
  ffmpegMode: 'bundled' | 'system'
  systemFfmpegPath: string
  systemFfprobePath: string
}

export interface FfmpegStatus {
  ok: boolean
  mode: 'bundled' | 'system'
  path: string
  version: string
  error?: string
}

export interface CraftCutBridge {
  fileUrl: (file: string) => string
  getPathForFile: (file: File) => string
  pickFiles: () => Promise<string[]>
  probe: (file: string) => Promise<ProbeResult>
  thumbnail: (file: string, at: number) => Promise<string | null>
  filmstrip: (file: string, duration: number, count?: number) => Promise<string[]>
  waveform: (file: string, buckets: number) => Promise<number[]>
  proxy: (file: string, hasAudio?: boolean) => Promise<ProxyResult>
  freezeFrame: (file: string, atSeconds: number) => Promise<FreezeFrameResult>

  saveProject: (
    json: string,
    existingPath: string | null,
    saveAs?: boolean
  ) => Promise<{ ok: true; path: string } | { ok: false; error?: string }>
  openProject: () => Promise<{ path: string; json: string } | null>

  pickOutput: (suggested: string) => Promise<string | null>
  openPath: (path: string) => Promise<boolean>
  exportStart: (plan: ExportPlan) => Promise<{ ok: true; id: string } | { ok: false; error?: string }>
  exportCancel: (id: string) => Promise<boolean>
  onExportProgress: (cb: (p: ExportProgress) => void) => () => void

  getSettings: () => Promise<AppSettings>
  setSettings: (s: AppSettings) => Promise<AppSettings>
  ffmpegStatus: () => Promise<FfmpegStatus>
}

const api: CraftCutBridge = {
  fileUrl: (file: string): string => `media://file/${encodeURIComponent(file)}`,
  getPathForFile: (file: File): string => {
    try {
      const p = webUtils?.getPathForFile?.(file)
      if (p) return p
    } catch {
      /* fallback below */
    }
    return (file as File & { path?: string }).path ?? ''
  },

  pickFiles: (): Promise<string[]> => ipcRenderer.invoke('media:pickFiles'),
  probe: (file: string): Promise<ProbeResult> => ipcRenderer.invoke('media:probe', file),
  thumbnail: (file: string, at: number): Promise<string | null> =>
    ipcRenderer.invoke('media:thumbnail', file, at),
  filmstrip: (file: string, duration: number, count = 6): Promise<string[]> =>
    ipcRenderer.invoke('media:filmstrip', file, duration, count),
  waveform: (file: string, buckets: number): Promise<number[]> =>
    ipcRenderer.invoke('media:waveform', file, buckets),
  proxy: (file: string, hasAudio = true): Promise<ProxyResult> =>
    ipcRenderer.invoke('media:proxy', file, hasAudio),
  freezeFrame: (file: string, atSeconds: number): Promise<FreezeFrameResult> =>
    ipcRenderer.invoke('media:freezeFrame', file, atSeconds),

  saveProject: (
    json: string,
    existingPath: string | null,
    saveAs = false
  ): Promise<{ ok: true; path: string } | { ok: false; error?: string }> =>
    ipcRenderer.invoke('project:save', json, existingPath, saveAs),
  openProject: (): Promise<{ path: string; json: string } | null> =>
    ipcRenderer.invoke('project:open'),

  pickOutput: (suggested: string): Promise<string | null> =>
    ipcRenderer.invoke('media:pickOutput', suggested),
  openPath: (target: string): Promise<boolean> => ipcRenderer.invoke('shell:openPath', target),
  exportStart: (
    plan: ExportPlan
  ): Promise<{ ok: true; id: string } | { ok: false; error?: string }> =>
    ipcRenderer.invoke('export:start', plan),
  exportCancel: (id: string): Promise<boolean> => ipcRenderer.invoke('export:cancel', id),
  onExportProgress: (cb: (p: ExportProgress) => void): (() => void) => {
    const handler = (_e: unknown, payload: ExportProgress): void => cb(payload)
    ipcRenderer.on('export:progress', handler)
    return () => ipcRenderer.removeListener('export:progress', handler)
  },

  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  setSettings: (s: AppSettings): Promise<AppSettings> => ipcRenderer.invoke('settings:set', s),
  ffmpegStatus: (): Promise<FfmpegStatus> => ipcRenderer.invoke('ffmpeg:status')
}

contextBridge.exposeInMainWorld('craftcut', api)
