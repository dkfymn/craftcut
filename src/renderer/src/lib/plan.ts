import { ratioOf } from '../types'
import type { Clip, RatioId } from '../types'
import { clipEndMs, laneOfClip } from '../types'
import type { LaneFlagMap, MediaItem, TrackFlagMap } from '../store'
import { combinedFilter } from './presets'
import { clamp } from './format'
import type { ExportOverlay, ExportPlan, ExportSegment } from '../../../preload/index'

export interface PlanInput {
  output: string
  ratio: RatioId
  fps: number
  backgroundColor: string
  clips: Clip[]
  media: MediaItem[]
  trackFlags?: TrackFlagMap
  laneFlags?: LaneFlagMap
  muted: boolean
  crf: number
  /** Optional partial export range (CapCut In/Out markers, ms). */
  rangeStartMs?: number | null
  rangeEndMs?: number | null
}

export interface TextRasterSpec {
  text: string
  fontFamily: string
  fontSize: number
  bold: boolean
  italic: boolean
  align: 'left' | 'center' | 'right'
  color: string
  strokeColor: string
  strokeWidth: number
  bgColor: string
  bgOpacity: number
  opacity: number
  scale?: number
  scaleX?: number
  scaleY?: number
  flipH?: boolean
  flipV?: boolean
  frameW: number
  frameH: number
}

export interface PlanDeps {
  /** Rasterise one styled text block to a transparent PNG. */
  rasterizeText?: (spec: TextRasterSpec) => { png: string; w: number; h: number }
}

const byId = (media: MediaItem[], id: string | null): MediaItem | undefined =>
  id ? media.find((m) => m.id === id) : undefined

function segment(c: Clip, m: MediaItem, volume: number): ExportSegment {
  const f = combinedFilter(c)
  const sourceLen = c.trimEndMs > c.trimStartMs ? c.trimEndMs - c.trimStartMs : c.durationMs * c.speed
  return {
    file: m.file,
    layer: c.layer ?? (c.track === 'audio' ? -1 : 0),
    startMs: c.startMs,
    trimStartMs: c.trimStartMs,
    trimEndMs: c.trimStartMs + sourceLen,
    durationMs: c.durationMs,
    volume: clamp(volume, 0, 4),
    speed: clamp(c.speed, 0.25, 4),
    isImage: m.kind === 'photo',
    muted: c.muted || volume <= 0.0001,
    fadeInMs: c.fadeInMs,
    fadeOutMs: c.fadeOutMs,
    brightness: f.brightness,
    contrast: f.contrast,
    saturation: f.saturation,
    hue: f.hue,
    sepia: f.sepia,
    opacity: c.opacity,
    sw: m.width || 0,
    sh: m.height || 0,
    scale: clamp(c.scale, 0.05, 20),
    scaleX: c.scaleX ?? 1,
    scaleY: c.scaleY ?? 1,
    flipH: !!c.flipH,
    flipV: !!c.flipV,
    x: c.x,
    y: c.y,
    rotation: c.rotation,
    transitionIn: { ...c.transitionIn },
    transitionOut: { ...c.transitionOut }
  }
}

function isLaneVisible(c: Clip, input: PlanInput): boolean {
  const lf = input.laneFlags?.[laneOfClip(c)]
  if (lf) return lf.visible
  if (input.trackFlags) {
    return c.track === 'text' ? input.trackFlags.text.visible : input.trackFlags.video.visible
  }
  return true
}

function isLaneMuted(c: Clip, input: PlanInput): boolean {
  const lf = input.laneFlags?.[laneOfClip(c)]
  if (lf) return lf.muted
  if (input.trackFlags) {
    return c.track === 'audio' ? input.trackFlags.audio.muted : input.trackFlags.video.muted
  }
  return false
}

/**
 * Turn the timeline into a declarative export plan. The same scale/pad, filter,
 * layer stacking and fade rules the Canvas compositor uses live here, so
 * preview and export agree.
 */
export function buildPlan(input: PlanInput, deps: PlanDeps = {}): ExportPlan {
  const r = ratioOf(input.ratio)
  const hasRange =
    input.rangeStartMs != null &&
    input.rangeEndMs != null &&
    Number.isFinite(input.rangeStartMs) &&
    Number.isFinite(input.rangeEndMs) &&
    input.rangeEndMs > input.rangeStartMs
  const rangeStart = hasRange ? Math.max(0, Math.round(input.rangeStartMs!)) : 0
  const rangeEnd = hasRange ? Math.round(input.rangeEndMs!) : Infinity

  const clipped: Clip[] = []
  for (const c of input.clips) {
    if (!hasRange) {
      clipped.push(c)
      continue
    }
    const cEnd = clipEndMs(c)
    if (cEnd <= rangeStart || c.startMs >= rangeEnd) continue
    const visStart = Math.max(c.startMs, rangeStart)
    const visEnd = Math.min(cEnd, rangeEnd)
    const cutHeadMs = visStart - c.startMs
    const newDur = Math.max(40, visEnd - visStart)
    const newTrimStart = c.trimStartMs + cutHeadMs * c.speed
    clipped.push({
      ...c,
      startMs: visStart - rangeStart,
      durationMs: newDur,
      trimStartMs: newTrimStart,
      trimEndMs: newTrimStart + newDur * c.speed
    })
  }

  const sorted = [...clipped].sort((a, b) => {
    const la = a.layer ?? 0
    const lb = b.layer ?? 0
    if (la !== lb) return la - lb
    return a.startMs - b.startMs
  })

  const video: ExportSegment[] = []
  const audio: ExportSegment[] = []
  const overlays: ExportOverlay[] = []
  const raster = deps.rasterizeText ?? rasterizeTextBlock

  for (const c of sorted) {
    const m = byId(input.media, c.mediaId)

    if (c.track === 'video' && m) {
      if (isLaneVisible(c, input)) {
        video.push(segment(c, m, 0))
        if (m.kind === 'video' && !isLaneMuted(c, input) && !input.muted && !c.muted && c.volume > 0.0001) {
          audio.push(segment(c, m, c.volume))
        }
      }
      continue
    }

    if (c.track === 'audio' && m) {
      if (!input.muted && !c.muted && !isLaneMuted(c, input)) {
        audio.push(segment(c, m, c.volume))
      }
      continue
    }

    if (c.track === 'text' && isLaneVisible(c, input) && c.text) {
      const { png, w, h } = raster({
        text: c.text,
        fontFamily: c.fontFamily,
        fontSize: c.fontSize,
        bold: c.bold,
        italic: c.italic,
        align: c.align,
        color: c.color,
        strokeColor: c.strokeColor,
        strokeWidth: c.strokeWidth,
        bgColor: c.bgColor,
        bgOpacity: c.bgOpacity,
        opacity: c.opacity,
        scale: c.scale,
        scaleX: c.scaleX ?? 1,
        scaleY: c.scaleY ?? 1,
        flipH: !!c.flipH,
        flipV: !!c.flipV,
        frameW: r.width,
        frameH: r.height
      })
      if (!png) continue
      const cx = Math.round((c.x / 100) * r.width)
      const cy = Math.round((c.y / 100) * r.height)
      overlays.push({
        png,
        layer: c.layer ?? 1,
        x: Math.round(cx - w / 2),
        y: Math.round(cy - h / 2),
        cx,
        cy,
        rotation: c.rotation,
        startMs: c.startMs,
        endMs: clipEndMs(c)
      })
    }
  }

  const length = hasRange ? rangeEnd - rangeStart : sorted.reduce((mx, c) => Math.max(mx, clipEndMs(c)), 0)

  return {
    output: input.output,
    width: r.width,
    height: r.height,
    fps: input.fps,
    durationMs: Math.max(200, length),
    backgroundColor: input.backgroundColor,
    video,
    audio,
    overlays,
    muted: input.muted,
    crf: input.crf
  }
}

/** Rasterise one styled text block to a transparent PNG using the DOM. */
export function rasterizeTextBlock(spec: TextRasterSpec): { png: string; w: number; h: number } {
  const sx = (spec.scale ?? 1) * (spec.scaleX ?? 1)
  const sy = (spec.scale ?? 1) * (spec.scaleY ?? 1)
  const size = Math.max(8, Math.round((spec.fontSize * spec.frameW) / 1920))
  const strokeW = spec.strokeWidth * (spec.frameW / 1920)
  const lineH = Math.round(size * 1.22)
  const font = `${spec.italic ? 'italic ' : ''}${spec.bold ? '700' : '500'} ${size}px ${spec.fontFamily}`
  const pad = Math.round(size * 0.4 + strokeW)
  const lines = spec.text.split('\n')

  const probe = document.createElement('canvas').getContext('2d')
  let textW = 1
  if (probe) {
    probe.font = font
    for (const l of lines) textW = Math.max(textW, probe.measureText(l || ' ').width)
  }
  const baseW = Math.max(2, Math.ceil(textW + pad * 2))
  const baseH = Math.max(2, Math.ceil(lineH * lines.length + pad * 2))
  const w = Math.min(spec.frameW * 2, Math.max(2, Math.ceil(baseW * Math.abs(sx))))
  const h = Math.min(spec.frameH * 2, Math.max(2, Math.ceil(baseH * Math.abs(sy))))

  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  const ctx = cv.getContext('2d')
  if (!ctx) return { png: '', w, h }
  ctx.save()
  ctx.translate(w / 2, h / 2)
  ctx.scale((spec.flipH ? -1 : 1) * sx, (spec.flipV ? -1 : 1) * sy)
  ctx.translate(-baseW / 2, -baseH / 2)
  ctx.globalAlpha = clamp(spec.opacity, 0, 1)
  if (spec.bgOpacity > 0) {
    ctx.fillStyle = withAlpha(spec.bgColor, spec.bgOpacity)
    ctx.fillRect(0, 0, baseW, baseH)
  }
  ctx.font = font
  ctx.textBaseline = 'middle'
  ctx.textAlign = spec.align
  ctx.lineJoin = 'round'
  const anchorX = spec.align === 'left' ? pad : spec.align === 'right' ? baseW - pad : baseW / 2
  const startY = pad + size * 0.5
  for (let i = 0; i < lines.length; i++) {
    const y = startY + i * lineH
    if (strokeW > 0) {
      ctx.lineWidth = strokeW
      ctx.strokeStyle = spec.strokeColor
      ctx.strokeText(lines[i], anchorX, y)
    }
    ctx.fillStyle = spec.color
    ctx.fillText(lines[i], anchorX, y)
  }
  ctx.restore()
  return { png: cv.toDataURL('image/png'), w, h }
}

function withAlpha(hex: string, a: number): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h
  const n = parseInt(full.slice(0, 6) || '000000', 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(a, 0, 1)})`
}
