import type { Transition, TransitionType } from '../types'

// ---------------------------------------------------------------------------
// Transitions: a single numeric definition drives both the Canvas 2D preview
// and the FFmpeg filter graph, so what you see is what you export.
//
// Every visual clip has an independent `transitionIn` (rises into the clip) and
// `transitionOut` (falls out of the clip), each with its own type and duration.
// ---------------------------------------------------------------------------

export const TRANSITION_MIN_MS = 100
export const TRANSITION_MAX_MS = 3000

export interface TransitionOption {
  id: TransitionType
  label: string
  hint: string
  group: 'basic' | 'motion'
}

export const TRANSITION_OPTIONS: TransitionOption[] = [
  { id: 'none', label: 'None', hint: 'Hard cut', group: 'basic' },
  { id: 'fade', label: 'Fade', hint: 'Dissolve in / out', group: 'basic' },
  { id: 'fadeBlack', label: 'Fade to Black', hint: 'Through black', group: 'basic' },
  { id: 'fadeWhite', label: 'Fade to White', hint: 'Through white', group: 'basic' },
  { id: 'slideLeft', label: 'Slide Left', hint: 'Glides in from the right', group: 'motion' },
  { id: 'slideRight', label: 'Slide Right', hint: 'Glides in from the left', group: 'motion' },
  { id: 'zoomIn', label: 'Zoom In', hint: 'Grows into place', group: 'motion' },
  { id: 'zoomOut', label: 'Zoom Out', hint: 'Shrinks into place', group: 'motion' }
]

export const TRANSITION_TYPES: TransitionType[] = TRANSITION_OPTIONS.map((t) => t.id)

export function transitionOption(id: TransitionType): TransitionOption {
  return TRANSITION_OPTIONS.find((t) => t.id === id) ?? TRANSITION_OPTIONS[0]
}

const clamp = (n: number, lo: number, hi: number): number => (n < lo ? lo : n > hi ? hi : n)

/** Clamp a transition length to [0.1s, 3s] and to at most half the clip. */
export function clampTransitionMs(ms: number, clipDurationMs: number): number {
  const upper = Math.min(TRANSITION_MAX_MS, Math.max(TRANSITION_MIN_MS, Math.floor(clipDurationMs / 2)))
  return Math.round(clamp(ms, TRANSITION_MIN_MS, upper))
}

/** Normalise an unknown/partial transition (also migrates the old `kind` field). */
export function normalizeTransition(raw: unknown): Transition {
  const r = (raw ?? {}) as { type?: string; kind?: string; durationMs?: number }
  const rawType = String(r.type ?? r.kind ?? 'none')
  const type: TransitionType = TRANSITION_TYPES.includes(rawType as TransitionType)
    ? (rawType as TransitionType)
    : rawType === 'crossfade'
      ? 'fade'
      : 'none'
  const durationMs = typeof r.durationMs === 'number' ? r.durationMs : 500
  return { type, durationMs }
}

/** 0 at the clip start, 1 once the in-transition has elapsed. */
export function transitionInProgress(durationMs: number, clipDurationMs: number, localMs: number): number {
  const d = clampTransitionMs(durationMs, clipDurationMs)
  if (localMs <= 0) return 0
  if (localMs >= d) return 1
  return clamp(localMs / d, 0, 1)
}

/** 1 until the out window begins, 0 at the clip end. */
export function transitionOutProgress(durationMs: number, clipDurationMs: number, localMs: number): number {
  const d = clampTransitionMs(durationMs, clipDurationMs)
  const start = Math.max(0, clipDurationMs - d)
  if (localMs <= start) return 1
  if (localMs >= clipDurationMs) return 0
  return clamp((clipDurationMs - localMs) / d, 0, 1)
}

export interface TransitionSample {
  /** Alpha multiplier 0..1. */
  alpha: number
  /** Solid wash colour drawn over the clip, if any. */
  wash: 'black' | 'white' | null
  /** Wash opacity 0..1 (1 = fully covered). */
  washAlpha: number
  /** Horizontal shift, as a fraction of frame width (positive = to the right). */
  offsetX: number
  /** Uniform scale multiplier around the clip centre. */
  scale: number
}

const IDENTITY: TransitionSample = { alpha: 1, wash: null, washAlpha: 0, offsetX: 0, scale: 1 }

/**
 * Sample one transition edge at a clip-local time. `dir` selects the intro
 * (progress 0 -> 1) or the outro (progress 1 -> 0).
 */
export function sampleTransition(
  type: TransitionType,
  durationMs: number,
  clipDurationMs: number,
  localMs: number,
  dir: 'in' | 'out'
): TransitionSample {
  if (type === 'none') return { ...IDENTITY }
  const p = dir === 'in' ? transitionInProgress(durationMs, clipDurationMs, localMs) : transitionOutProgress(durationMs, clipDurationMs, localMs)
  const edge = 1 - p // how "not yet arrived" the clip is at this edge
  switch (type) {
    case 'fade':
      return { ...IDENTITY, alpha: p }
    case 'fadeBlack':
      return { ...IDENTITY, wash: 'black', washAlpha: edge }
    case 'fadeWhite':
      return { ...IDENTITY, wash: 'white', washAlpha: edge }
    case 'slideLeft':
      return { ...IDENTITY, offsetX: dir === 'in' ? edge : -edge }
    case 'slideRight':
      return { ...IDENTITY, offsetX: dir === 'in' ? -edge : edge }
    case 'zoomIn':
      return { ...IDENTITY, scale: dir === 'in' ? 0.6 + 0.4 * p : 1 + 0.4 * edge }
    case 'zoomOut':
      return { ...IDENTITY, scale: dir === 'in' ? 1.4 - 0.4 * p : 1 - 0.4 * edge }
    default:
      return { ...IDENTITY }
  }
}

/** Combine the in and out edges of one clip at a clip-local time. */
export function sampleClipTransitions(
  inType: TransitionType,
  inMs: number,
  outType: TransitionType,
  outMs: number,
  clipDurationMs: number,
  localMs: number
): TransitionSample {
  const a = sampleTransition(inType, inMs, clipDurationMs, localMs, 'in')
  const b = sampleTransition(outType, outMs, clipDurationMs, localMs, 'out')
  const wash = a.washAlpha >= b.washAlpha ? a : b
  return {
    alpha: a.alpha * b.alpha,
    wash: wash.wash,
    washAlpha: wash.washAlpha,
    offsetX: a.offsetX + b.offsetX,
    scale: a.scale * b.scale
  }
}
