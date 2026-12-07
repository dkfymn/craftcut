import { createClip, uid } from './edit'
import { useStudio, type MediaItem } from '../store'
import { clipEndMs } from '../types'
import { baseName } from './format'

/** A file to bring into the pool: its path on disk and the name to show. */
export interface ImportSource {
  path: string
  name: string
}

const KIND_OF = (info: { hasVideo: boolean; hasAudio: boolean }): 'video' | 'audio' | 'photo' =>
  info.hasVideo ? 'video' : info.hasAudio ? 'audio' : 'photo'

const label = (kind: MediaItem['kind']): string =>
  kind === 'video' ? 'video' : kind === 'audio' ? 'audio' : 'image'

/** End of the last clip already on a track, so new clips never overlap. */
function trackEnd(track: 'video' | 'text' | 'audio'): number {
  return useStudio
    .getState()
    .clips.filter((c) => c.track === track)
    .reduce((end, c) => Math.max(end, clipEndMs(c)), 0)
}

/** Bring sources into the pool and lay them end to end on their tracks. */
export async function importSources(
  sources: ImportSource[],
  onStatus: (msg: string) => void
): Promise<MediaItem[]> {
  if (sources.length === 0) {
    onStatus('Nothing to import')
    return []
  }
  const store = useStudio.getState
  const added: MediaItem[] = []
  for (const src of sources) {
    try {
      const info = await window.craftcut.probe(src.path)
      if (!info.ok) {
        onStatus(`Could not read ${src.name}`)
        continue
      }
      const kind = KIND_OF(info)
      const mediaId = store().addMedia({
        name: src.name,
        kind,
        file: src.path,
        duration: info.duration,
        width: info.width,
        height: info.height,
        hasAudio: info.hasAudio
      })
      const track: 'video' | 'audio' = kind === 'audio' ? 'audio' : 'video'
      const lengthSec = kind === 'photo' ? 4 : info.duration > 0 ? info.duration : 5
      const lengthMs = Math.round(lengthSec * 1000)
      const clip = createClip(kind, track, {
        mediaId,
        name: baseName(src.name),
        startMs: trackEnd(track),
        durationMs: lengthMs,
        trimStartMs: 0,
        trimEndMs: lengthMs
      })
      store().addClip(clip, false)
      const item = store().media.find((m) => m.id === mediaId)
      if (item) added.push(item)
      onStatus(`Imported ${label(kind)} ${src.name}`)

      // Thumbnails (still frame + filmstrip) and audio peaks, in the background.
      void hydrate(mediaId, src.path, kind, info.duration)
    } catch (err) {
      onStatus(`Could not import ${src.name}: ${err instanceof Error ? err.message : 'unknown error'}`)
    }
  }
  onStatus(added.length === 0 ? 'Nothing to import' : `Imported ${added.length} ${added.length === 1 ? 'file' : 'files'}`)
  return added
}

async function hydrate(id: string, file: string, kind: MediaItem['kind'], duration: number): Promise<void> {
  const store = useStudio.getState
  try {
    const thumb = await window.craftcut.thumbnail(file, Math.min(1, duration / 2))
    if (thumb) store().updateMedia(id, { thumb })
    if (kind === 'video' && duration > 0.5) {
      const count = Math.min(8, Math.max(3, Math.round(duration / 2)))
      const strip: string[] = []
      for (let i = 0; i < count; i++) {
        const at = (duration * i) / count
        const t = await window.craftcut.thumbnail(file, at)
        if (t) strip.push(t)
      }
      if (strip.length) store().updateMedia(id, { strip })
    }
    if (kind === 'audio' || kind === 'video') {
      const peaks = await window.craftcut.waveform(file, 96)
      if (peaks.length) store().updateMedia(id, { peaks })
    }
  } catch {
    /* thumbnails/peaks are a nicety */
  }
}

/** Files dropped on the timeline: the browser exposes their path on disk. */
export async function importFiles(files: File[], onStatus: (msg: string) => void): Promise<void> {
  const sources: ImportSource[] = []
  for (const f of files) {
    const path = (f as File & { path?: string }).path
    if (path) sources.push({ path, name: f.name })
  }
  if (sources.length === 0 && files.length > 0) {
    onStatus('Drop files from your file manager, or use Import Media')
    return
  }
  await importSources(sources, onStatus)
}

/** Paths chosen in the main process's file dialog. */
export async function importPaths(paths: string[], onStatus: (msg: string) => void): Promise<void> {
  await importSources(
    paths.map((p) => ({ path: p, name: p.split(/[\\/]/).pop() || p })),
    onStatus
  )
}

/** Add a pool item to the timeline without re-importing. */
export function addMediaToTimeline(mediaId: string, onStatus: (msg: string) => void): string | null {
  const store = useStudio.getState
  const m = store().media.find((x) => x.id === mediaId)
  if (!m) return null
  const track: 'video' | 'audio' = m.kind === 'audio' ? 'audio' : 'video'
  const lengthMs = m.kind === 'photo' ? 4000 : Math.round((m.duration > 0 ? m.duration : 5) * 1000)
  const clip = createClip(m.kind, track, {
    id: uid('clip'),
    mediaId,
    name: m.name,
    startMs: trackEnd(track),
    durationMs: lengthMs,
    trimEndMs: lengthMs
  })
  store().addClip(clip)
  store().select(clip.id)
  onStatus(`Added ${m.name} to the timeline`)
  return clip.id
}
