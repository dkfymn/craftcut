import { createClip, uid } from './edit'
import { assignLayer, laneEndMs } from './layers'
import { useStudio, type MediaItem } from '../store'
import { clipEndMs } from '../types'
import { baseName } from './format'

/** A file to bring into the pool: its path on disk and the name to show. */
export interface ImportSource {
  path: string
  name: string
}

/** Where a freshly imported/inserted clip should land. */
export interface DropTarget {
  startMs?: number
  /** Preferred stacking layer; promoted automatically when occupied. */
  layer?: number
}

const KIND_OF = (info: { hasVideo: boolean; hasAudio: boolean }): 'video' | 'audio' | 'photo' =>
  info.hasVideo ? 'video' : info.hasAudio ? 'audio' : 'photo'

const label = (kind: MediaItem['kind']): string =>
  kind === 'video' ? 'video' : kind === 'audio' ? 'audio' : 'image'

/** End of a lane, so new untargeted clips never overlap. */
function laneEnd(layer: number, visual: boolean): number {
  return laneEndMs(useStudio.getState().clips, visual ? 'visual' : 'audio', layer)
}

/**
 * Bring sources into the pool and place them on the timeline. When no explicit
 * drop target is given, clips land end-to-end on their natural lane.
 */
export async function importSources(
  sources: ImportSource[],
  onStatus: (msg: string) => void,
  target?: DropTarget
): Promise<MediaItem[]> {
  if (sources.length === 0) {
    onStatus('Nothing to import')
    return []
  }
  const store = useStudio.getState
  const added: MediaItem[] = []
  let cursor = target?.startMs

  for (const src of sources) {
    try {
      const info = await window.craftcut.probe(src.path)
      if (!info.ok) {
        onStatus(`Could not read ${src.name}`)
        continue
      }
      const kind = KIND_OF(info)
      const needsProxy = kind === 'video' && !!info.needsProxy
      const mediaId = store().addMedia({
        name: src.name,
        kind,
        file: src.path,
        previewFile: null,
        proxyStatus: needsProxy ? 'generating' : 'none',
        videoCodec: info.videoCodec,
        pixFmt: info.pixFmt,
        duration: info.duration,
        width: info.width,
        height: info.height,
        hasAudio: info.hasAudio
      })
      const visual = kind !== 'audio'
      const preferredLayer = target?.layer ?? (visual ? 0 : -1)
      const lengthSec = kind === 'photo' ? 4 : info.duration > 0 ? info.duration : 5
      const lengthMs = Math.round(lengthSec * 1000)
      const startMs = cursor ?? laneEnd(preferredLayer, visual)

      const draft = createClip(kind, visual ? 'video' : 'audio', {
        mediaId,
        name: baseName(src.name),
        startMs,
        durationMs: lengthMs,
        trimStartMs: 0,
        trimEndMs: lengthMs,
        layer: preferredLayer
      })
      const layer = assignLayer(store().clips, draft, preferredLayer)
      const clip = { ...draft, layer }
      store().addClip(clip, false)
      store().select(clip.id)
      cursor = clipEndMs(clip)

      const item = store().media.find((m) => m.id === mediaId)
      if (item) added.push(item)
      onStatus(`Imported ${label(kind)} ${src.name}`)

      // Thumbnails (still frame + filmstrip), audio peaks, and fast `.webm` preview proxy in background.
      void hydrate(mediaId, src.path, kind, info.duration, info.hasAudio, needsProxy)
    } catch (err) {
      onStatus(`Could not import ${src.name}: ${err instanceof Error ? err.message : 'unknown error'}`)
    }
  }
  onStatus(added.length === 0 ? 'Nothing to import' : `Imported ${added.length} ${added.length === 1 ? 'file' : 'files'}`)
  return added
}

/** Generate (or reuse cached) `.webm` preview proxy for a media item. */
export async function ensureProxyForMedia(mediaId: string): Promise<string | null> {
  const store = useStudio.getState
  const item = store().media.find((m) => m.id === mediaId)
  if (!item || item.kind !== 'video') return null
  if (item.previewFile) return item.previewFile
  if (item.proxyStatus === 'generating') return null
  store().updateMedia(mediaId, { proxyStatus: 'generating' })
  try {
    const res = await window.craftcut.proxy(item.file, item.hasAudio)
    if (res.ok && res.path) {
      store().updateMedia(mediaId, { previewFile: res.path, proxyStatus: 'ready' })
      return res.path
    }
    store().updateMedia(mediaId, { proxyStatus: 'failed' })
    return null
  } catch {
    store().updateMedia(mediaId, { proxyStatus: 'failed' })
    return null
  }
}

async function hydrate(
  id: string,
  file: string,
  kind: MediaItem['kind'],
  duration: number,
  hasAudio = false,
  needsProxy = false
): Promise<void> {
  const store = useStudio.getState
  const proxyTask =
    kind === 'video' && needsProxy
      ? window.craftcut
          .proxy(file, hasAudio)
          .then((res) => {
            if (res.ok && res.path) {
              store().updateMedia(id, { previewFile: res.path, proxyStatus: 'ready' })
            } else {
              store().updateMedia(id, { proxyStatus: 'failed' })
            }
          })
          .catch(() => {
            store().updateMedia(id, { proxyStatus: 'failed' })
          })
      : Promise.resolve()

  try {
    const thumb = await window.craftcut.thumbnail(file, Math.min(1, duration / 2))
    if (thumb) store().updateMedia(id, { thumb })
    if (kind === 'video' && duration > 0.5) {
      const count = Math.min(8, Math.max(5, Math.round(duration / 2)))
      const strip = await window.craftcut.filmstrip(file, duration, count)
      if (strip.length) store().updateMedia(id, { strip })
    }
    if (kind === 'audio' || kind === 'video') {
      const peaks = await window.craftcut.waveform(file, 96)
      if (peaks.length) store().updateMedia(id, { peaks })
    }
  } catch {
    /* thumbnails/peaks are a nicety */
  }
  await proxyTask
}

/**
 * CapCut-style Freeze Frame: capture the exact video frame at `playheadMs`,
 * register it as a photo asset, and place a 2.5s still clip at the playhead.
 */
export async function freezeFrameAtPlayhead(
  clipId: string,
  playheadMs: number,
  onStatus: (msg: string) => void
): Promise<boolean> {
  const store = useStudio.getState
  const clip = store().clips.find((c) => c.id === clipId)
  if (!clip || clip.kind !== 'video' || !clip.mediaId) {
    onStatus('Select a video clip at the playhead to freeze')
    return false
  }
  const media = store().media.find((m) => m.id === clip.mediaId)
  if (!media) return false
  if (playheadMs < clip.startMs || playheadMs > clipEndMs(clip)) {
    onStatus('Move playhead inside the selected video clip')
    return false
  }
  const sourceSec = Math.max(0, (clip.trimStartMs + (playheadMs - clip.startMs) * clip.speed) / 1000)
  onStatus('Capturing freeze frame…')
  const res = await window.craftcut.freezeFrame(media.file, sourceSec)
  if (!res.ok || !res.path) {
    onStatus(`Freeze frame failed: ${res.error ?? 'unknown error'}`)
    return false
  }
  const freezeName = `${clip.name} (Freeze)`
  const mediaId = store().addMedia({
    name: freezeName,
    kind: 'photo',
    file: res.path,
    duration: 2.5,
    width: media.width,
    height: media.height,
    hasAudio: false
  })
  const thumb = await window.craftcut.thumbnail(res.path, 0)
  if (thumb) store().updateMedia(mediaId, { thumb })
  const draft = createClip('photo', 'video', {
    id: uid('clip'),
    mediaId,
    name: freezeName,
    startMs: Math.round(playheadMs),
    durationMs: 2500,
    trimStartMs: 0,
    trimEndMs: 2500,
    scale: clip.scale,
    scaleX: clip.scaleX,
    scaleY: clip.scaleY,
    x: clip.x,
    y: clip.y,
    rotation: clip.rotation,
    flipH: clip.flipH,
    flipV: clip.flipV,
    adjust: { ...clip.adjust },
    layer: clip.layer + 1
  })
  store().placeClip(draft, clip.layer + 1)
  onStatus(`Freeze frame inserted (${sourceSec.toFixed(2)}s)`)
  return true
}

/** Resolve real paths for File objects dropped from the OS file manager. */
export function pathsForFiles(files: File[]): ImportSource[] {
  const sources: ImportSource[] = []
  for (const f of files) {
    let p = ''
    try {
      p = window.craftcut.getPathForFile(f)
    } catch {
      p = ''
    }
    if (!p) p = (f as File & { path?: string }).path ?? ''
    if (p) sources.push({ path: p, name: f.name })
  }
  return sources
}

/** Files dropped on the media pool / timeline. */
export async function importFiles(
  files: File[],
  onStatus: (msg: string) => void,
  target?: DropTarget
): Promise<void> {
  const sources = pathsForFiles(files)
  if (sources.length === 0 && files.length > 0) {
    onStatus('Drop files from your file manager, or use Import Media')
    return
  }
  await importSources(sources, onStatus, target)
}

/** Paths chosen in the main process's file dialog. */
export async function importPaths(paths: string[], onStatus: (msg: string) => void): Promise<void> {
  await importSources(
    paths.map((p) => ({ path: p, name: p.split(/[\\/]/).pop() || p })),
    onStatus
  )
}

/** Insert a pool item on the timeline, honouring a drop target when given. */
export function insertMediaAt(mediaId: string, onStatus: (msg: string) => void, target?: DropTarget): string | null {
  const store = useStudio.getState
  const m = store().media.find((x) => x.id === mediaId)
  if (!m) return null
  const visual = m.kind !== 'audio'
  const preferredLayer = target?.layer ?? (visual ? 0 : -1)
  const lengthMs = m.kind === 'photo' ? 4000 : Math.round((m.duration > 0 ? m.duration : 5) * 1000)
  const startMs = target?.startMs ?? laneEnd(preferredLayer, visual)
  const draft = createClip(m.kind, visual ? 'video' : 'audio', {
    id: uid('clip'),
    mediaId,
    name: m.name,
    startMs,
    durationMs: lengthMs,
    trimEndMs: lengthMs,
    layer: preferredLayer
  })
  store().placeClip(draft, preferredLayer)
  onStatus(`Added ${m.name} to the timeline`)
  return draft.id
}

/** Add a pool item to the timeline end (legacy convenience). */
export function addMediaToTimeline(mediaId: string, onStatus: (msg: string) => void): string | null {
  return insertMediaAt(mediaId, onStatus)
}
