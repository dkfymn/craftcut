// ---------------------------------------------------------------------------
// CraftCut core data model.
//
// Timeline positions, durations and trims are stored in **milliseconds**; the
// compositor and the FFmpeg planner convert to seconds at their boundary. A
// single `Clip` shape is shared by the store, the Canvas compositor, the export
// planner and the project file, discriminated by `kind` / `track`.
//
// Stacking is free-form: `layer` 0 is the main spine, positive layers are
// picture overlays (video, photo or text) drawn above it, and negative layers
// are audio lanes below it. Lanes are derived from the clips at render time, so
// an empty lane simply stops existing.
// ---------------------------------------------------------------------------

export type TrackKind = 'video' | 'text' | 'audio'
export type ClipKind = 'video' | 'photo' | 'text' | 'audio'
export type RatioId = '16:9' | '9:16' | '1:1' | '4:5'
export type Fps = 24 | 30 | 60
export type TransitionType =
  | 'none'
  | 'fade'
  | 'fadeBlack'
  | 'fadeWhite'
  | 'slideLeft'
  | 'slideRight'
  | 'zoomIn'
  | 'zoomOut'
/** @deprecated kept so older imports keep compiling; prefer `TransitionType`. */
export type TransitionKind = TransitionType
export type FilterPreset = 'none' | 'cinematic' | 'warm' | 'cool' | 'noir' | 'vivid' | 'vintage'
export type TextAlign = 'left' | 'center' | 'right'
export type LaneKind = 'visual' | 'audio'

export interface RatioOption {
  id: RatioId
  label: string
  short: string
  width: number
  height: number
}

export const RATIOS: RatioOption[] = [
  { id: '16:9', label: '16:9 — 1920 × 1080', short: '16:9', width: 1920, height: 1080 },
  { id: '9:16', label: '9:16 — 1080 × 1920', short: '9:16', width: 1080, height: 1920 },
  { id: '1:1', label: '1:1 — 1080 × 1080', short: '1:1', width: 1080, height: 1080 },
  { id: '4:5', label: '4:5 — 1080 × 1350', short: '4:5', width: 1080, height: 1350 }
]

export function ratioOf(id: RatioId): RatioOption {
  return RATIOS.find((r) => r.id === id) ?? RATIOS[0]
}

export const FPS_OPTIONS: Fps[] = [24, 30, 60]

export interface Adjust {
  /** -1..1, 0 = untouched. */
  brightness: number
  /** -1..1, 0 = untouched. */
  contrast: number
  /** 0..3, 1 = untouched. */
  saturation: number
  /** -1..1, warm (+) to cool (−), 0 = untouched. */
  temperature: number
  filterPreset: FilterPreset
}

export interface Transition {
  type: TransitionType
  durationMs: number
}

/** One item on the timeline. */
export interface Clip {
  id: string
  mediaId: string | null
  kind: ClipKind
  track: TrackKind
  name: string

  /**
   * Stacking lane. 0 = main spine, 1..N = picture overlays above it,
   * -1..-N = audio lanes below it. Kept consistent by `lib/layers`.
   */
  layer: number

  // --- timing (ms) ---------------------------------------------------------
  /** Position on the timeline. */
  startMs: number
  /** Length on the timeline (after speed). */
  durationMs: number
  /** In-point inside the source media. */
  trimStartMs: number
  /** Out-point inside the source media (absolute, not a length). */
  trimEndMs: number
  speed: number

  // --- transform -----------------------------------------------------------
  /** Centre position as a percentage of the frame. */
  x: number
  y: number
  /** Uniform base scale. */
  scale: number
  /** Extra horizontal stretch (non-uniform resize), 1 = untouched. */
  scaleX: number
  /** Extra vertical stretch (non-uniform resize), 1 = untouched. */
  scaleY: number
  rotation: number
  opacity: number
  flipH: boolean
  flipV: boolean

  // --- audio ---------------------------------------------------------------
  volume: number
  muted: boolean
  fadeInMs: number
  fadeOutMs: number

  // --- video/photo look ----------------------------------------------------
  /** Intro transition (rises into the clip). */
  transitionIn: Transition
  /** Outro transition (falls out of the clip). */
  transitionOut: Transition
  adjust: Adjust

  // --- text ----------------------------------------------------------------
  text: string
  fontFamily: string
  fontSize: number
  bold: boolean
  italic: boolean
  align: TextAlign
  color: string
  strokeColor: string
  strokeWidth: number
  bgColor: string
  bgOpacity: number
}

export const FRAME_BASE = 1920

export function clipEndMs(c: Clip): number {
  return c.startMs + c.durationMs
}

export function clipLengthMs(c: Clip): number {
  return Math.max(0, c.durationMs)
}

/** True for every clip that contributes a picture (audio lanes excluded). */
export function isVisualClip(c: Pick<Clip, 'track'>): boolean {
  return c.track !== 'audio'
}

/** Canonical lane key shared by the timeline gutter, store flags and compositor. */
export function laneKey(track: TrackKind, layer: number): string {
  return `${track === 'audio' ? 'audio' : 'visual'}:${layer}`
}

export function laneOfClip(c: Pick<Clip, 'track' | 'layer'>): string {
  return laneKey(c.track, c.layer)
}

/** Point size used by the compositor / overlay rasteriser, scaled off a 1920 frame. */
export function fontPxScaled(c: Clip, frameW: number): number {
  return Math.max(8, Math.round((c.fontSize * frameW) / FRAME_BASE))
}

export function defaultAdjust(): Adjust {
  return { brightness: 0, contrast: 0, saturation: 1, temperature: 0, filterPreset: 'none' }
}
