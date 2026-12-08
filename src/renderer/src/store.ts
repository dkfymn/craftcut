import { create } from 'zustand'
import type {
  Clip,
  ClipKind,
  FilterPreset,
  Fps,
  RatioId,
  TrackKind,
  TransitionType
} from './types'
import { clipEndMs, laneKey, laneOfClip } from './types'
import {
  createClip,
  duplicateClip,
  durationMs as durationOfClips,
  normalizeClip,
  splitAt,
  uid
} from './lib/edit'
import { assignLayer } from './lib/layers'
import { clampTransitionMs } from './lib/transitions'
import { textPreset } from './lib/presets'

export type { Clip, ClipKind, RatioId, TrackKind }

export interface MediaItem {
  id: string
  name: string
  kind: 'video' | 'photo' | 'audio'
  file: string
  /** Optional cached `.webm` proxy for smooth Electron Linux preview. Export always uses `file`. */
  previewFile?: string | null
  proxyStatus?: 'none' | 'generating' | 'ready' | 'failed'
  videoCodec?: string
  pixFmt?: string
  /** Source length in seconds. */
  duration: number
  width: number
  height: number
  hasAudio: boolean
  thumb: string | null
  /** Filmstrip thumbnail URLs sampled across the source. */
  strip?: string[]
  /** Cached waveform peaks (0..1), computed lazily. */
  peaks?: number[]
}

/** Per-lane / per-track switches: `visible` drops picture, `muted` drops sound. */
export interface TrackFlags {
  visible: boolean
  muted: boolean
  locked: boolean
}

export type TrackFlagMap = Record<TrackKind, TrackFlags>
export type LaneFlagMap = Record<string, TrackFlags>

export const TRACK_KINDS: TrackKind[] = ['video', 'text', 'audio']

export function defaultTrackFlags(): TrackFlagMap {
  return {
    video: { visible: true, muted: false, locked: false },
    text: { visible: true, muted: false, locked: false },
    audio: { visible: true, muted: false, locked: false }
  }
}

export function defaultLaneFlags(): LaneFlagMap {
  return {
    'visual:0': { visible: true, muted: false, locked: false },
    'audio:-1': { visible: true, muted: false, locked: false }
  }
}

export function getLaneFlags(laneFlags: LaneFlagMap, key: string): TrackFlags {
  return laneFlags[key] ?? { visible: true, muted: false, locked: false }
}

export interface Project {
  name: string
  ratio: RatioId
  fps: Fps
  backgroundColor: string
  backgroundMode?: 'solid' | 'blur'
}

export function defaultProject(): Project {
  return { name: 'Untitled Project', ratio: '16:9', fps: 30, backgroundColor: '#000000', backgroundMode: 'solid' }
}

/** Temporary hover preview applied to one clip on the live Player canvas. */
export type HoverPreview =
  | { kind: 'filter'; clipId: string; preset: FilterPreset }
  | { kind: 'transition'; clipId: string; transition: TransitionType; dir: 'in' | 'out' }
  | { kind: 'textPreset'; presetId: string }

/** Shared in-app drag payload so HTML5 drags stay reliable across Chromium/Linux. */
export type DragAssetPayload =
  | { kind: 'media'; mediaId: string }
  | { kind: 'text'; presetId: string }
  | { kind: 'transition'; transition: TransitionType; dir?: 'in' | 'out' }
  | { kind: 'filter'; preset: FilterPreset }

export type GridMode = 'off' | 'thirds' | 'safe'

interface Snapshot {
  clips: Clip[]
  project: Project
  trackFlags: TrackFlagMap
  laneFlags: LaneFlagMap
}

export interface EditorState {
  // --- document ------------------------------------------------------------
  projectPath: string | null
  dirty: boolean
  project: Project
  media: MediaItem[]
  clips: Clip[]
  trackFlags: TrackFlagMap
  laneFlags: LaneFlagMap

  // --- transient -----------------------------------------------------------
  playheadMs: number
  selection: string | null
  past: Snapshot[]
  future: Snapshot[]
  hoverPreview: HoverPreview | null
  dragAsset: DragAssetPayload | null
  /** Last copied/cut clip, with every property preserved. */
  clipboard: Clip | null

  // UI preferences shared across panels.
  zoom: number
  snap: boolean
  autoRipple: boolean
  leftTab: string
  gridMode: GridMode
  uniformScale: boolean
  compareOriginal: boolean
  rangeInMs: number | null
  rangeOutMs: number | null

  // --- actions -------------------------------------------------------------
  setProject: (patch: Partial<Project>) => void
  setZoom: (pps: number) => void
  toggleSnap: () => void
  toggleRipple: () => void
  setLeftTab: (tab: string) => void
  cycleGridMode: () => void
  setGridMode: (mode: GridMode) => void
  toggleUniformScale: () => void
  toggleCompareOriginal: () => void
  setRangeIn: (ms: number | null) => void
  setRangeOut: (ms: number | null) => void
  clearRange: () => void
  setHoverPreview: (hover: HoverPreview | null) => void
  setDragAsset: (payload: DragAssetPayload | null) => void

  addMedia: (item: Omit<MediaItem, 'id' | 'thumb'>) => string
  updateMedia: (id: string, patch: Partial<MediaItem>) => void

  addClip: (clip: Clip, record?: boolean) => void
  addClips: (clips: Clip[]) => void
  placeClip: (clip: Clip, preferredLayer?: number, record?: boolean) => Clip
  updateClip: (id: string, patch: Partial<Clip>, record?: boolean) => void
  moveClipTo: (id: string, startMs: number, preferredLayer: number, record?: boolean) => void
  removeClip: (id: string) => void
  splitClip: (id: string, atMs: number) => void
  duplicate: (id: string) => void
  detachAudio: (id: string) => Clip | null
  addTextPreset: (presetId: string, atMs?: number, preferredLayer?: number) => void
  applyTransition: (id: string, type: TransitionType, dir?: 'in' | 'out') => void
  setTransitionDuration: (id: string, dir: 'in' | 'out', ms: number) => void
  applyFilter: (id: string, preset: FilterPreset) => void

  copyClip: (id: string) => Clip | null
  cutClip: (id: string) => Clip | null
  pasteClip: (atMs?: number) => Clip | null

  toggleTrackFlag: (track: TrackKind, key: keyof TrackFlags) => void
  toggleLaneFlag: (key: string, flag: keyof TrackFlags) => void
  setPlayhead: (ms: number) => void
  select: (id: string | null) => void

  pushHistory: () => void
  undo: () => void
  redo: () => void

  load: (data: unknown) => boolean
  newProject: () => void
  markSaved: (path: string | null) => void
  serialize: () => string
}

function cloneClip(c: Clip): Clip {
  return {
    ...c,
    transitionIn: { ...c.transitionIn },
    transitionOut: { ...c.transitionOut },
    adjust: { ...c.adjust }
  }
}

function cloneLaneFlags(map: LaneFlagMap): LaneFlagMap {
  const out: LaneFlagMap = {}
  for (const [k, v] of Object.entries(map)) out[k] = { ...v }
  return out
}

function snapshot(s: EditorState): Snapshot {
  return {
    clips: s.clips.map(cloneClip),
    project: { ...s.project },
    trackFlags: {
      video: { ...s.trackFlags.video },
      text: { ...s.trackFlags.text },
      audio: { ...s.trackFlags.audio }
    },
    laneFlags: cloneLaneFlags(s.laneFlags)
  }
}

function commit(s: EditorState): Partial<EditorState> {
  return {
    past: [...s.past, snapshot(s)].slice(-120),
    future: [],
    dirty: true
  }
}

/** Pure helper used by compositor to preview hover cards without mutating store. */
export function applyHoverPreview(clips: Clip[], hover: HoverPreview | null): Clip[] {
  if (!hover || hover.kind === 'textPreset') return clips
  return clips.map((c) => {
    if (c.id !== hover.clipId) return c
    if (hover.kind === 'filter') {
      return { ...c, adjust: { ...c.adjust, filterPreset: hover.preset } }
    }
    return hover.dir === 'out'
      ? { ...c, transitionOut: { ...c.transitionOut, type: hover.transition } }
      : { ...c, transitionIn: { ...c.transitionIn, type: hover.transition } }
  })
}

const LAST_TEXT_END = (clips: Clip[]): number =>
  clips.filter((c) => c.track === 'text').reduce((mx, c) => Math.max(mx, clipEndMs(c)), 0)

export const useStudio = create<EditorState>((set, get) => ({
  projectPath: null,
  dirty: false,
  project: defaultProject(),
  media: [],
  clips: [],
  trackFlags: defaultTrackFlags(),
  laneFlags: defaultLaneFlags(),

  playheadMs: 0,
  selection: null,
  past: [],
  future: [],
  hoverPreview: null,
  dragAsset: null,
  clipboard: null,

  zoom: 60,
  snap: true,
  autoRipple: false,
  leftTab: 'media',
  gridMode: 'off',
  uniformScale: true,
  compareOriginal: false,
  rangeInMs: null,
  rangeOutMs: null,

  setProject: (patch) => set((s) => ({ ...commit(s), project: { ...s.project, ...patch } })),
  setZoom: (pps) => set({ zoom: Math.max(6, Math.min(600, Math.round(pps))) }),
  toggleSnap: () => set((s) => ({ snap: !s.snap })),
  toggleRipple: () => set((s) => ({ autoRipple: !s.autoRipple })),
  setLeftTab: (tab) => set({ leftTab: tab }),
  cycleGridMode: () =>
    set((s) => ({
      gridMode: s.gridMode === 'off' ? 'thirds' : s.gridMode === 'thirds' ? 'safe' : 'off'
    })),
  setGridMode: (gridMode) => set({ gridMode }),
  toggleUniformScale: () => set((s) => ({ uniformScale: !s.uniformScale })),
  toggleCompareOriginal: () => set((s) => ({ compareOriginal: !s.compareOriginal })),
  setRangeIn: (ms) =>
    set((s) => {
      if (ms == null) return { rangeInMs: null }
      const next = Math.max(0, Math.round(ms))
      const out = s.rangeOutMs != null && s.rangeOutMs <= next ? null : s.rangeOutMs
      return { rangeInMs: next, rangeOutMs: out }
    }),
  setRangeOut: (ms) =>
    set((s) => {
      if (ms == null) return { rangeOutMs: null }
      const next = Math.max(0, Math.round(ms))
      const inn = s.rangeInMs != null && s.rangeInMs >= next ? null : s.rangeInMs
      return { rangeInMs: inn, rangeOutMs: next }
    }),
  clearRange: () => set({ rangeInMs: null, rangeOutMs: null }),
  setHoverPreview: (hoverPreview) => set({ hoverPreview }),
  setDragAsset: (dragAsset) => set({ dragAsset }),

  addMedia: (item) => {
    const id = uid('media')
    set((s) => ({ media: [...s.media, { ...item, id, thumb: null }] }))
    return id
  },

  updateMedia: (id, patch) =>
    set((s) => ({ media: s.media.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),

  addClip: (clip, record = true) =>
    set((s) => {
      const layer = assignLayer(s.clips, clip, clip.layer)
      const placed = { ...clip, layer }
      return record
        ? { ...commit(s), clips: [...s.clips, placed] }
        : { clips: [...s.clips, placed], dirty: true }
    }),

  addClips: (incoming) =>
    set((s) => {
      const next = [...s.clips]
      for (const c of incoming) {
        const layer = assignLayer(next, c, c.layer)
        next.push({ ...c, layer })
      }
      return { ...commit(s), clips: next }
    }),

  placeClip: (clip, preferredLayer, record = true) => {
    const s = get()
    const layer = assignLayer(s.clips, clip, preferredLayer ?? clip.layer)
    const placed: Clip = { ...clip, layer }
    set(
      record
        ? { ...commit(s), clips: [...s.clips, placed], selection: placed.id }
        : { clips: [...s.clips, placed], selection: placed.id, dirty: true }
    )
    return placed
  },

  updateClip: (id, patch, record = true) =>
    set((s) => ({
      ...(record ? commit(s) : { dirty: true }),
      clips: s.clips.map((c) => (c.id === id ? { ...c, ...patch } : c))
    })),

  moveClipTo: (id, startMs, preferredLayer, record = false) =>
    set((s) => {
      const cur = s.clips.find((c) => c.id === id)
      if (!cur) return {}
      const cleanStart = Math.max(0, Math.round(startMs))
      const candidate = { ...cur, startMs: cleanStart }
      const layer = assignLayer(s.clips, candidate, preferredLayer)
      return {
        ...(record ? commit(s) : { dirty: true }),
        clips: s.clips.map((c) => (c.id === id ? { ...c, startMs: cleanStart, layer } : c))
      }
    }),

  removeClip: (id) =>
    set((s) => ({
      ...commit(s),
      clips: s.clips.filter((c) => c.id !== id),
      selection: s.selection === id ? null : s.selection
    })),

  splitClip: (id, atMs) => {
    const s = get()
    const res = splitAt(s.clips, id, atMs)
    if (!res) return
    set({ ...commit(s), clips: res.clips, selection: res.id })
  },

  duplicate: (id) => {
    const s = get()
    const res = duplicateClip(s.clips, id)
    if (!res) return
    const last = res.clips[res.clips.length - 1]
    const layer = assignLayer(s.clips, last, last.layer)
    res.clips[res.clips.length - 1] = { ...last, layer }
    set({ ...commit(s), clips: res.clips, selection: res.id })
  },

  detachAudio: (id) => {
    const s = get()
    const src = s.clips.find((c) => c.id === id)
    if (!src || src.kind !== 'video' || !src.mediaId) return null
    const media = s.media.find((m) => m.id === src.mediaId)
    if (media && !media.hasAudio) return null
    const audioDraft = createClip('audio', 'audio', {
      id: uid('clip'),
      mediaId: src.mediaId,
      name: `${src.name} (Audio)`,
      startMs: src.startMs,
      durationMs: src.durationMs,
      trimStartMs: src.trimStartMs,
      trimEndMs: src.trimEndMs,
      speed: src.speed,
      volume: src.volume,
      muted: false,
      fadeInMs: src.fadeInMs,
      fadeOutMs: src.fadeOutMs,
      layer: -1
    })
    const layer = assignLayer(s.clips, audioDraft, -1)
    const audioClip: Clip = { ...audioDraft, layer }
    set({
      ...commit(s),
      clips: [...s.clips.map((c) => (c.id === id ? { ...c, muted: true } : c)), audioClip],
      selection: audioClip.id
    })
    return audioClip
  },

  addTextPreset: (presetId, atMs, preferredLayer = 1) => {
    const s = get()
    const preset = textPreset(presetId) ?? textPreset('default')
    if (!preset) return
    const draft = createClip('text', 'text', {
      ...preset.patch,
      startMs: atMs ?? s.playheadMs,
      durationMs: 3000,
      layer: preferredLayer
    })
    const layer = assignLayer(s.clips, draft, preferredLayer)
    const clip = { ...draft, layer }
    set({ ...commit(s), clips: [...s.clips, clip], selection: clip.id })
  },

  applyTransition: (id, type, dir = 'in') => {
    const s = get()
    set({
      ...commit(s),
      clips: s.clips.map((c) =>
        c.id === id
          ? dir === 'out'
            ? { ...c, transitionOut: { ...c.transitionOut, type } }
            : { ...c, transitionIn: { ...c.transitionIn, type } }
          : c
      )
    })
  },

  setTransitionDuration: (id, dir, ms) => {
    const s = get()
    const clip = s.clips.find((c) => c.id === id)
    if (!clip) return
    const value = clampTransitionMs(ms, clip.durationMs)
    set({
      ...commit(s),
      clips: s.clips.map((c) =>
        c.id === id
          ? dir === 'out'
            ? { ...c, transitionOut: { ...c.transitionOut, durationMs: value } }
            : { ...c, transitionIn: { ...c.transitionIn, durationMs: value } }
          : c
      )
    })
  },

  applyFilter: (id, preset) => {
    const s = get()
    set({
      ...commit(s),
      clips: s.clips.map((c) =>
        c.id === id ? { ...c, adjust: { ...c.adjust, filterPreset: preset } } : c
      )
    })
  },

  copyClip: (id) => {
    const c = get().clips.find((x) => x.id === id)
    if (!c) return null
    const copy = cloneClip(c)
    set({ clipboard: copy })
    return copy
  },

  cutClip: (id) => {
    const c = get().clips.find((x) => x.id === id)
    if (!c) return null
    const copy = cloneClip(c)
    set({ clipboard: copy })
    get().removeClip(id)
    return copy
  },

  pasteClip: (atMs) => {
    const s = get()
    const src = s.clipboard
    if (!src) return null
    const startMs = Math.max(0, Math.round(atMs ?? s.playheadMs))
    const copy: Clip = { ...cloneClip(src), id: uid('clip'), startMs }
    // Never overwrite: resolve to the next free lane above (visual) or below
    // (audio) when the preferred layer is occupied at this time.
    const layer = assignLayer(s.clips, copy, src.layer)
    const placed: Clip = { ...copy, layer }
    set({ ...commit(s), clips: [...s.clips, placed], selection: placed.id })
    return placed
  },

  toggleTrackFlag: (track, key) =>
    set((s) => ({
      ...commit(s),
      trackFlags: {
        ...s.trackFlags,
        [track]: { ...s.trackFlags[track], [key]: !s.trackFlags[track][key] }
      }
    })),

  toggleLaneFlag: (key, flag) =>
    set((s) => {
      const cur = getLaneFlags(s.laneFlags, key)
      return {
        ...commit(s),
        laneFlags: {
          ...s.laneFlags,
          [key]: { ...cur, [flag]: !cur[flag] }
        }
      }
    }),

  setPlayhead: (ms) => set({ playheadMs: Math.max(0, ms) }),
  select: (id) => set({ selection: id }),

  pushHistory: () => set((s) => commit(s)),

  undo: () =>
    set((s) => {
      if (s.past.length === 0) return {}
      const prev = s.past[s.past.length - 1]
      return {
        clips: prev.clips,
        project: prev.project,
        trackFlags: prev.trackFlags,
        laneFlags: prev.laneFlags,
        past: s.past.slice(0, -1),
        future: [snapshot(s), ...s.future],
        selection: null,
        dirty: true
      }
    }),

  redo: () =>
    set((s) => {
      if (s.future.length === 0) return {}
      const next = s.future[0]
      return {
        clips: next.clips,
        project: next.project,
        trackFlags: next.trackFlags,
        laneFlags: next.laneFlags,
        past: [...s.past, snapshot(s)],
        future: s.future.slice(1),
        selection: null,
        dirty: true
      }
    }),

  load: (data) => {
    const d = data as {
      project?: Partial<Project>
      ratio?: RatioId
      name?: string
      fps?: Fps
      media?: MediaItem[]
      clips?: Array<Partial<Clip> & Pick<Clip, 'id' | 'kind' | 'track'>>
      trackFlags?: TrackFlagMap
      laneFlags?: LaneFlagMap
    } | null
    if (!d || typeof d !== 'object') return false
    const normalizedClips = (d.clips ?? []).map((c) => normalizeClip(c))
    const tf = d.trackFlags ?? defaultTrackFlags()
    const lf: LaneFlagMap = d.laneFlags ? cloneLaneFlags(d.laneFlags) : defaultLaneFlags()
    if (!d.laneFlags) {
      lf[laneKey('video', 0)] = { ...tf.video }
      lf[laneKey('audio', -1)] = { ...tf.audio }
      for (const c of normalizedClips) {
        const k = laneOfClip(c)
        if (!lf[k]) {
          lf[k] = c.track === 'text' ? { ...tf.text } : c.track === 'audio' ? { ...tf.audio } : { ...tf.video }
        }
      }
    }
    set((s) => ({
      ...commit(s),
      project: {
        ...defaultProject(),
        ...(d.project ?? {}),
        ...(d.name ? { name: d.name } : {}),
        ...(d.ratio ? { ratio: d.ratio } : {}),
        ...(d.fps ? { fps: d.fps } : {})
      },
      media: d.media ?? [],
      clips: normalizedClips,
      trackFlags: tf,
      laneFlags: lf,
      playheadMs: 0,
      selection: null,
      projectPath: s.projectPath
    }))
    return true
  },

  newProject: () =>
    set((s) => ({
      ...commit(s),
      projectPath: null,
      project: defaultProject(),
      media: [],
      clips: [],
      trackFlags: defaultTrackFlags(),
      laneFlags: defaultLaneFlags(),
      playheadMs: 0,
      selection: null,
      dirty: false
    })),

  markSaved: (path) => set({ projectPath: path, dirty: false }),

  serialize: () => {
    const s = get()
    return JSON.stringify(
      {
        format: 'craftcut',
        version: 4,
        app: 'CraftCut',
        project: s.project,
        trackFlags: s.trackFlags,
        laneFlags: s.laneFlags,
        media: s.media.map((m) => ({ ...m, peaks: undefined, previewFile: undefined, proxyStatus: undefined })),
        clips: s.clips
      },
      null,
      2
    )
  }
}))

/** Total length of the timeline in ms. */
export function durationMs(clips: Clip[]): number {
  return durationOfClips(clips)
}

/** Last text end (ms), used to seed new overlays. */
export { LAST_TEXT_END }
