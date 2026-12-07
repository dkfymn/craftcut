import { create } from 'zustand'
import type { Clip, ClipKind, Fps, RatioId, TrackKind, TransitionKind, FilterPreset } from './types'
import { clipEndMs } from './types'
import { createClip, duplicateClip, splitAt, uid, durationMs as durationOfClips } from './lib/edit'
import { textPreset } from './lib/presets'

export type { Clip, ClipKind, RatioId, TrackKind }

export interface MediaItem {
  id: string
  name: string
  kind: 'video' | 'photo' | 'audio'
  file: string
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

/** Per-track switches: `visible` drops the track's picture, `muted` its sound. */
export interface TrackFlags {
  visible: boolean
  muted: boolean
  locked: boolean
}

export type TrackFlagMap = Record<TrackKind, TrackFlags>

export const TRACK_KINDS: TrackKind[] = ['video', 'text', 'audio']

export function defaultTrackFlags(): TrackFlagMap {
  return {
    video: { visible: true, muted: false, locked: false },
    text: { visible: true, muted: false, locked: false },
    audio: { visible: true, muted: false, locked: false }
  }
}

export interface Project {
  name: string
  ratio: RatioId
  fps: Fps
  backgroundColor: string
}

export function defaultProject(): Project {
  return { name: 'Untitled Project', ratio: '16:9', fps: 30, backgroundColor: '#000000' }
}

interface Snapshot {
  clips: Clip[]
  project: Project
  trackFlags: TrackFlagMap
}

export interface EditorState {
  // --- document ------------------------------------------------------------
  projectPath: string | null
  dirty: boolean
  project: Project
  media: MediaItem[]
  clips: Clip[]
  trackFlags: TrackFlagMap

  // --- transient -----------------------------------------------------------
  playheadMs: number
  selection: string | null
  past: Snapshot[]
  future: Snapshot[]

  // UI preferences shared across panels.
  zoom: number
  snap: boolean
  autoRipple: boolean
  leftTab: string

  // --- actions -------------------------------------------------------------
  setProject: (patch: Partial<Project>) => void
  setZoom: (pps: number) => void
  toggleSnap: () => void
  toggleRipple: () => void
  setLeftTab: (tab: string) => void

  addMedia: (item: Omit<MediaItem, 'id' | 'thumb'>) => string
  updateMedia: (id: string, patch: Partial<MediaItem>) => void

  addClip: (clip: Clip, record?: boolean) => void
  addClips: (clips: Clip[]) => void
  updateClip: (id: string, patch: Partial<Clip>, record?: boolean) => void
  removeClip: (id: string) => void
  splitClip: (id: string, atMs: number) => void
  duplicate: (id: string) => void
  addTextPreset: (presetId: string) => void
  applyTransition: (id: string, kind: TransitionKind) => void
  applyFilter: (id: string, preset: FilterPreset) => void

  toggleTrackFlag: (track: TrackKind, key: keyof TrackFlags) => void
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
  return { ...c, transitionIn: { ...c.transitionIn }, adjust: { ...c.adjust } }
}

function snapshot(s: EditorState): Snapshot {
  return {
    clips: s.clips.map(cloneClip),
    project: { ...s.project },
    trackFlags: {
      video: { ...s.trackFlags.video },
      text: { ...s.trackFlags.text },
      audio: { ...s.trackFlags.audio }
    }
  }
}

function commit(s: EditorState): Partial<EditorState> {
  return {
    past: [...s.past, snapshot(s)].slice(-120),
    future: [],
    dirty: true
  }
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

  playheadMs: 0,
  selection: null,
  past: [],
  future: [],

  zoom: 60,
  snap: true,
  autoRipple: false,
  leftTab: 'media',

  setProject: (patch) => set((s) => ({ ...commit(s), project: { ...s.project, ...patch } })),
  setZoom: (pps) => set({ zoom: Math.max(6, Math.min(600, Math.round(pps))) }),
  toggleSnap: () => set((s) => ({ snap: !s.snap })),
  toggleRipple: () => set((s) => ({ autoRipple: !s.autoRipple })),
  setLeftTab: (tab) => set({ leftTab: tab }),

  addMedia: (item) => {
    const id = uid('media')
    set((s) => ({ media: [...s.media, { ...item, id, thumb: null }] }))
    return id
  },

  updateMedia: (id, patch) =>
    set((s) => ({ media: s.media.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),

  addClip: (clip, record = true) =>
    set((s) => (record ? { ...commit(s), clips: [...s.clips, clip] } : { clips: [...s.clips, clip], dirty: true })),

  addClips: (clips) =>
    set((s) => ({ ...commit(s), clips: [...s.clips, ...clips] })),

  updateClip: (id, patch, record = true) =>
    set((s) => ({
      ...(record ? commit(s) : { dirty: true }),
      clips: s.clips.map((c) => (c.id === id ? { ...c, ...patch } : c))
    })),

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
    set({ ...commit(s), clips: res.clips, selection: res.id })
  },

  addTextPreset: (presetId) => {
    const s = get()
    const preset = textPreset(presetId) ?? textPreset('default')
    if (!preset) return
    const clip = createClip('text', 'text', {
      ...preset.patch,
      startMs: s.playheadMs,
      durationMs: 3000
    })
    set({ ...commit(s), clips: [...s.clips, clip], selection: clip.id })
  },

  applyTransition: (id, kind) => {
    const s = get()
    set({
      ...commit(s),
      clips: s.clips.map((c) => (c.id === id ? { ...c, transitionIn: { ...c.transitionIn, kind } } : c))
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

  toggleTrackFlag: (track, key) =>
    set((s) => ({
      ...commit(s),
      trackFlags: {
        ...s.trackFlags,
        [track]: { ...s.trackFlags[track], [key]: !s.trackFlags[track][key] }
      }
    })),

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
      clips?: Clip[]
      trackFlags?: TrackFlagMap
    } | null
    if (!d || typeof d !== 'object') return false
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
      clips: (d.clips ?? []).map(cloneClip),
      trackFlags: d.trackFlags ?? defaultTrackFlags(),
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
        version: 2,
        app: 'CraftCut',
        project: s.project,
        trackFlags: s.trackFlags,
        media: s.media.map((m) => ({ ...m, peaks: undefined })),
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
