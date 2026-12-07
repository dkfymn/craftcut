import type { Clip, ClipKind, TrackKind } from '../types'
import { clipEndMs, defaultAdjust } from '../types'
import { normalizeTransition } from './transitions'

// ---------------------------------------------------------------------------
// Pure timeline logic. No DOM, no store, no React — so it can be unit tested
// directly and reused by the store, the compositor and the planner.
// ---------------------------------------------------------------------------

let seq = 0
export function uid(prefix: string): string {
  seq += 1
  return `${prefix}_${Date.now().toString(36)}_${seq.toString(36)}`
}

/** Build a fully-populated clip; pass overrides for the fields you care about. */
export function createClip(kind: ClipKind, track: TrackKind, overrides: Partial<Clip> = {}): Clip {
  const base: Clip = {
    id: uid('clip'),
    mediaId: null,
    kind,
    track,
    name: kind === 'text' ? 'Text' : kind.charAt(0).toUpperCase() + kind.slice(1),
    layer: track === 'audio' ? -1 : 0,
    startMs: 0,
    durationMs: kind === 'text' ? 3000 : 0,
    trimStartMs: 0,
    trimEndMs: 0,
    speed: 1,
    x: 50,
    y: 50,
    scale: 1,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    opacity: 1,
    flipH: false,
    flipV: false,
    volume: 1,
    muted: false,
    fadeInMs: 0,
    fadeOutMs: 0,
    transitionIn: { type: 'none', durationMs: 500 },
    transitionOut: { type: 'none', durationMs: 500 },
    adjust: defaultAdjust(),
    text: kind === 'text' ? 'Your text here' : '',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 64,
    bold: false,
    italic: false,
    align: 'center',
    color: '#ffffff',
    strokeColor: '#000000',
    strokeWidth: 0,
    bgColor: '#000000',
    bgOpacity: 0
  }
  return { ...base, ...overrides }
}

/** Upgrade a v2 or partial clip into a complete v3 Clip. */
export function normalizeClip(raw: Partial<Clip> & Pick<Clip, 'id' | 'kind' | 'track'>): Clip {
  const base = createClip(raw.kind, raw.track)
  return {
    ...base,
    ...raw,
    layer:
      typeof raw.layer === 'number'
        ? raw.layer
        : raw.track === 'audio'
          ? -1
          : 0,
    scaleX: typeof raw.scaleX === 'number' ? raw.scaleX : 1,
    scaleY: typeof raw.scaleY === 'number' ? raw.scaleY : 1,
    flipH: !!raw.flipH,
    flipV: !!raw.flipV,
    transitionIn: normalizeTransition(raw.transitionIn),
    transitionOut: normalizeTransition(raw.transitionOut),
    adjust: { ...defaultAdjust(), ...(raw.adjust ?? {}) }
  }
}

export function trackClips(clips: Clip[], track: TrackKind): Clip[] {
  return clips
    .filter((c) => c.track === track)
    .sort((a, b) => a.startMs - b.startMs)
}

/** Longest clip end across the timeline, in ms. */
export function durationMs(clips: Clip[]): number {
  return clips.reduce((mx, c) => Math.max(mx, clipEndMs(c)), 0)
}

/** Clips live at time `t` (ms). */
export function activeAt(clips: Clip[], t: number): Clip[] {
  return clips.filter((c) => t >= c.startMs && t < clipEndMs(c))
}

const MIN_CLIP_MS = 100

/** Split a clip at an absolute timeline position. Returns null when invalid. */
export function splitAt(clips: Clip[], id: string, atMs: number): { clips: Clip[]; id: string } | null {
  const c = clips.find((x) => x.id === id)
  if (!c) return null
  const cut = atMs - c.startMs
  if (cut <= MIN_CLIP_MS || cut >= c.durationMs - MIN_CLIP_MS) return null
  const left: Clip = { ...c, durationMs: cut }
  const right: Clip = {
    ...c,
    id: uid('clip'),
    startMs: c.startMs + cut,
    durationMs: c.durationMs - cut,
    // move the source in-point forward by the cut amount, scaled by speed
    trimStartMs: c.trimStartMs + cut * c.speed
  }
  const next = clips.flatMap((x) => (x.id === id ? [left, right] : [x]))
  return { clips: next, id: right.id }
}

export function duplicateClip(clips: Clip[], id: string): { clips: Clip[]; id: string } | null {
  const c = clips.find((x) => x.id === id)
  if (!c) return null
  const copy: Clip = {
    ...c,
    id: uid('clip'),
    startMs: c.startMs + c.durationMs,
    transitionIn: { ...c.transitionIn },
    transitionOut: { ...c.transitionOut },
    adjust: { ...c.adjust }
  }
  return { clips: [...clips, copy], id: copy.id }
}

/** Trim the left edge to a new start (keeping the source in-point aligned). */
export function trimLeft(clip: Clip, newStartMs: number): Clip {
  const delta = newStartMs - clip.startMs
  const clamped = Math.max(-clip.trimStartMs / clip.speed, Math.min(clip.durationMs - MIN_CLIP_MS, delta))
  return {
    ...clip,
    startMs: clip.startMs + clamped,
    durationMs: clip.durationMs - clamped,
    trimStartMs: clip.trimStartMs + clamped * clip.speed
  }
}

/** Trim the right edge to a new end (keeping the source out-point aligned). */
export function trimRight(clip: Clip, newEndMs: number): Clip {
  const len = Math.max(MIN_CLIP_MS, newEndMs - clip.startMs)
  return { ...clip, durationMs: len, trimEndMs: clip.trimStartMs + len * clip.speed }
}

/** Snap `value` to the nearest candidate within `threshold`; else unchanged. */
export function snapMs(value: number, candidates: number[], thresholdMs: number): number {
  let best = value
  let bestDist = thresholdMs + 1
  for (const c of candidates) {
    const d = Math.abs(c - value)
    if (d < bestDist) {
      bestDist = d
      best = c
    }
  }
  return bestDist <= thresholdMs ? best : value
}

/** Candidate snap positions: 0, clip edges and the playhead. */
export function snapCandidates(clips: Clip[], excludeId: string | null, playheadMs: number): number[] {
  const out: number[] = [0, playheadMs]
  for (const c of clips) {
    if (c.id === excludeId) continue
    out.push(c.startMs, clipEndMs(c))
  }
  return out
}

// ---------------------------------------------------------------------------
// Geometry, shared by the preview compositor and the on-canvas manipulation.
// ---------------------------------------------------------------------------
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Scale-and-pad a source into a frame; identical to the exporter's rule. */
export function fitRect(sw: number, sh: number, frameW: number, frameH: number): Rect {
  if (!sw || !sh) return { x: 0, y: 0, w: frameW, h: frameH }
  const scale = Math.min(frameW / sw, frameH / sh)
  const w = sw * scale
  const h = sh * scale
  return { x: (frameW - w) / 2, y: (frameH - h) / 2, w, h }
}

/** Apply a clip's centre/scale to a base rect, in frame pixels. */
export function placedRect(clip: Clip, base: Rect, frameW: number, frameH: number): Rect {
  const cx = (clip.x / 100) * frameW
  const cy = (clip.y / 100) * frameH
  const w = base.w * clip.scale * (clip.scaleX ?? 1)
  const h = base.h * clip.scale * (clip.scaleY ?? 1)
  return { x: cx - w / 2, y: cy - h / 2, w, h }
}

/** Rotate a point around a pivot by `deg`. */
export function rotatePoint(
  px: number,
  py: number,
  cx: number,
  cy: number,
  deg: number
): { x: number; y: number } {
  const r = (deg * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  const dx = px - cx
  const dy = py - cy
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos }
}

export function rectCenter(r: Rect): { x: number; y: number } {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}

export function pointInRect(r: Rect, px: number, py: number): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h
}

/** The four corners of a placed rect, rotated about its centre. */
export function corners(r: Rect, deg: number): Array<{ x: number; y: number }> {
  const c = rectCenter(r)
  return [
    rotatePoint(r.x, r.y, c.x, c.y, deg),
    rotatePoint(r.x + r.w, r.y, c.x, c.y, deg),
    rotatePoint(r.x + r.w, r.y + r.h, c.x, c.y, deg),
    rotatePoint(r.x, r.y + r.h, c.x, c.y, deg)
  ]
}

/** Bottom-centre rotation handle position in frame pixels. */
export function rotateHandlePos(r: Rect, deg: number, offsetPx: number): { x: number; y: number } {
  const c = rectCenter(r)
  return rotatePoint(c.x, r.y + r.h + offsetPx, c.x, c.y, deg)
}

/** Hit test a point against a rotated placed rect. */
export function hitTest(r: Rect, deg: number, px: number, py: number): boolean {
  const c = rectCenter(r)
  const local = rotatePoint(px, py, c.x, c.y, -deg)
  return pointInRect(r, local.x, local.y)
}
