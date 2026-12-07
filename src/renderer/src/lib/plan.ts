import { ratioOf } from '../types'
import type { Clip, RatioId } from '../types'
import { clipEndMs } from '../types'
import type { MediaItem, TrackFlagMap } from '../store'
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
  trackFlags: TrackFlagMap
  muted: boolean
  crf: number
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
    x: c.x,
    y: c.y,
    rotation: c.rotation,
    transitionIn: { ...c.transitionIn }
  }
}

/**
 * Turn the timeline into a declarative export plan. The same scale/pad, filter
 * and fade rules the Canvas compositor uses live here, so preview and export
 * agree.
 */
export function buildPlan(input: PlanInput, deps: PlanDeps = {}): ExportPlan {
  const r = ratioOf(input.ratio)
  const sorted = [...input.clips].sort((a, b) => a.startMs - b.startMs)

  const video: ExportSegment[] = []
  const audio: ExportSegment[] = []
  const overlays: ExportOverlay[] = []
  const raster = deps.rasterizeText ?? rasterizeTextBlock

  const videoHidden = !input.trackFlags.video.visible
  const videoMuted = input.trackFlags.video.muted
  const audioMuted = input.trackFlags.audio.muted

  for (const c of sorted) {
    const m = byId(input.media, c.mediaId)

    if (c.track === 'video' && m) {
      if (!videoHidden) {
        video.push(segment(c, m, 0))
        if (m.kind === 'video' && !videoMuted && !input.muted && !c.muted && c.volume > 0.0001) {
          audio.push(segment(c, m, c.volume))
        }
      }
      continue
    }

    if (c.track === 'audio' && m) {
      if (!input.muted && !c.muted && !audioMuted) {
        audio.push(segment(c, m, c.volume))
      }
      continue
    }

    if (c.track === 'text' && input.trackFlags.text.visible && c.text) {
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
        frameW: r.width,
        frameH: r.height
      })
      if (!png) continue
      overlays.push({
        png,
        x: Math.round((c.x / 100) * r.width - w / 2),
        y: Math.round((c.y / 100) * r.height - h / 2),
        startMs: c.startMs,
        endMs: clipEndMs(c)
      })
    }
  }

  const length = sorted.reduce((mx, c) => Math.max(mx, clipEndMs(c)), 0)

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
  const w = Math.min(spec.frameW, Math.max(2, Math.ceil(textW + pad * 2)))
  const h = Math.min(spec.frameH, Math.max(2, Math.ceil(lineH * lines.length + pad * 2)))

  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  const ctx = cv.getContext('2d')
  if (!ctx) return { png: '', w, h }
  ctx.globalAlpha = clamp(spec.opacity, 0, 1)
  if (spec.bgOpacity > 0) {
    ctx.fillStyle = withAlpha(spec.bgColor, spec.bgOpacity)
    ctx.fillRect(0, 0, w, h)
  }
  ctx.font = font
  ctx.textBaseline = 'middle'
  ctx.textAlign = spec.align
  ctx.lineJoin = 'round'
  const anchorX = spec.align === 'left' ? pad : spec.align === 'right' ? w - pad : w / 2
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
  return { png: cv.toDataURL('image/png'), w, h }
}

function withAlpha(hex: string, a: number): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h
  const n = parseInt(full.slice(0, 6) || '000000', 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(a, 0, 1)})`
}
