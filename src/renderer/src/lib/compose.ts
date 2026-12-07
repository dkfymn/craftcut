import type { RatioId } from '../types'
import { ratioOf } from '../types'
import type { Clip } from '../types'
import type { MediaItem, TrackFlagMap } from '../store'
import { combinedFilter, cssFilter } from './presets'
import { clamp } from './format'
import { fitRect, placedRect, type Rect } from './edit'

export interface FrameState {
  ratio: RatioId
  timeMs: number
  clips: Clip[]
  media: MediaItem[]
  videos: Map<string, HTMLVideoElement>
  images: Map<string, HTMLImageElement>
  trackFlags: TrackFlagMap
  backgroundColor: string
}

export function frameOf(ratio: RatioId): { w: number; h: number } {
  const r = ratioOf(ratio)
  return { w: r.width, h: r.height }
}

const live = (c: Clip, t: number): boolean => t >= c.startMs && t < c.startMs + c.durationMs

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h
  const n = parseInt(full.slice(0, 6) || '000000', 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1)})`
}

function sourceDim(
  m: MediaItem,
  el: HTMLVideoElement | HTMLImageElement | undefined
): { w: number; h: number } {
  if (el) {
    const w = m.kind === 'photo' ? (el as HTMLImageElement).naturalWidth : (el as HTMLVideoElement).videoWidth
    const h = m.kind === 'photo' ? (el as HTMLImageElement).naturalHeight : (el as HTMLVideoElement).videoHeight
    if (w && h) return { w, h }
  }
  return { w: m.width || 16, h: m.height || 9 }
}

/** Fade + transition opacity for a clip at time t (0..1). */
export function clipAlpha(c: Clip, t: number): number {
  let a = c.opacity
  const local = t - c.startMs
  if (c.fadeInMs > 0) a *= clamp(local / c.fadeInMs, 0, 1)
  if (c.fadeOutMs > 0) a *= clamp((c.durationMs - local) / c.fadeOutMs, 0, 1)
  const tr = c.transitionIn
  if (tr.kind === 'crossfade' && tr.durationMs > 0) {
    a *= clamp(local / tr.durationMs, 0, 1)
  }
  return clamp(a, 0, 1)
}

/** Solid wash drawn over a clip's box for fadeBlack / fadeWhite transitions. */
function transitionWash(c: Clip, t: number): { color: string; alpha: number } | null {
  const tr = c.transitionIn
  if (tr.kind !== 'fadeBlack' && tr.kind !== 'fadeWhite') return null
  if (tr.durationMs <= 0) return null
  const local = t - c.startMs
  if (local >= tr.durationMs) return null
  const p = clamp(local / tr.durationMs, 0, 1)
  return { color: tr.kind === 'fadeWhite' ? '#ffffff' : '#000000', alpha: 1 - p }
}

/** The unrotated frame-space box a clip occupies (video fit+scale, or text block). */
export function clipBaseRect(
  c: Clip,
  media: MediaItem[],
  videos: Map<string, HTMLVideoElement>,
  images: Map<string, HTMLImageElement>,
  ctx: CanvasRenderingContext2D | null,
  frameW: number,
  frameH: number
): Rect | null {
  if (c.track === 'text') {
    if (!ctx) return { x: 0, y: 0, w: frameW * 0.4, h: frameH * 0.1 }
    const lay = layoutText(ctx, c, frameW, frameH)
    const rect = placedRect(c, { x: 0, y: 0, w: lay.blockW, h: lay.blockH }, frameW, frameH)
    return rect
  }
  const m = c.mediaId ? media.find((x) => x.id === c.mediaId) : undefined
  if (!m) return null
  const el = m.kind === 'photo' ? images.get(m.id) : videos.get(m.id)
  const { w, h } = sourceDim(m, el)
  const base = fitRect(w, h, frameW, frameH)
  return placedRect(c, base, frameW, frameH)
}

interface TextLayout {
  lines: string[]
  font: string
  size: number
  lineH: number
  blockW: number
  blockH: number
  anchor: 'left' | 'center' | 'right'
}

function fontString(c: Clip, size: number): string {
  const style = c.italic ? 'italic ' : ''
  const weight = c.bold ? '700' : '500'
  return `${style}${weight} ${size}px ${c.fontFamily}`
}

export function layoutText(
  ctx: CanvasRenderingContext2D,
  c: Clip,
  frameW: number,
  _frameH: number
): TextLayout {
  const size = Math.max(8, Math.round((c.fontSize * frameW) / 1920))
  const font = fontString(c, size)
  ctx.font = font
  const lines = (c.text ?? '').split('\n')
  let textW = 1
  for (const l of lines) textW = Math.max(textW, ctx.measureText(l || ' ').width)
  const pad = Math.round(size * 0.4)
  const lineH = Math.round(size * 1.22)
  return {
    lines,
    font,
    size,
    lineH,
    blockW: Math.max(2, Math.ceil(textW + pad * 2)),
    blockH: Math.max(2, Math.ceil(lineH * lines.length + pad * 2)),
    anchor: c.align
  }
}

/** Draw one frame: background, active picture clips, then text overlays. */
export function drawFrame(ctx: CanvasRenderingContext2D, s: FrameState): void {
  const { w: W, h: H } = frameOf(s.ratio)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.filter = 'none'
  ctx.fillStyle = s.backgroundColor
  ctx.fillRect(0, 0, W, H)

  const act = s.clips.filter((c) => live(c, s.timeMs))

  if (s.trackFlags.video.visible) {
    for (const c of act) {
      if (c.track !== 'video') continue
      const m = c.mediaId ? s.media.find((x) => x.id === c.mediaId) : undefined
      if (!m) continue
      const el = m.kind === 'photo' ? s.images.get(m.id) : s.videos.get(m.id)
      if (!el) continue
      const { w: sw, h: sh } = sourceDim(m, el)
      const base = fitRect(sw, sh, W, H)
      const r = placedRect(c, base, W, H)
      const cx = r.x + r.w / 2
      const cy = r.y + r.h / 2
      ctx.save()
      ctx.globalAlpha = clipAlpha(c, s.timeMs)
      ctx.filter = cssFilter(combinedFilter(c))
      ctx.translate(cx, cy)
      if (c.rotation) ctx.rotate((c.rotation * Math.PI) / 180)
      try {
        ctx.drawImage(el as CanvasImageSource, -r.w / 2, -r.h / 2, r.w, r.h)
      } catch {
        /* frame not ready */
      }
      ctx.restore()

      const wash = transitionWash(c, s.timeMs)
      if (wash) {
        ctx.save()
        ctx.globalAlpha = wash.alpha
        ctx.fillStyle = wash.color
        ctx.fillRect(r.x, r.y, r.w, r.h)
        ctx.restore()
      }
    }
  }

  if (s.trackFlags.text.visible) {
    for (const c of act) {
      if (c.track !== 'text') continue
      if (!c.text) continue
      const lay = layoutText(ctx, c, W, H)
      const r = placedRect(c, { x: 0, y: 0, w: lay.blockW, h: lay.blockH }, W, H)
      const cx = r.x + r.w / 2
      const cy = r.y + r.h / 2
      ctx.save()
      ctx.globalAlpha = clipAlpha(c, s.timeMs)
      ctx.translate(cx, cy)
      if (c.rotation) ctx.rotate((c.rotation * Math.PI) / 180)
      const left = -r.w / 2
      const top = -r.h / 2
      if (c.bgOpacity > 0) {
        ctx.fillStyle = hexToRgba(c.bgColor, c.bgOpacity)
        ctx.fillRect(left, top, r.w, r.h)
      }
      ctx.font = lay.font
      ctx.textBaseline = 'middle'
      ctx.textAlign = c.align === 'right' ? 'right' : c.align === 'left' ? 'left' : 'center'
      const pad = lay.size * 0.4
      const anchorX = c.align === 'left' ? left + pad : c.align === 'right' ? left + r.w - pad : 0
      const strokeW = c.strokeWidth * (W / 1920)
      const y0 = top - r.h / 2 + r.h / 2 // top of block
      const startY = y0 + pad + lay.size * 0.5
      ctx.lineJoin = 'round'
      for (let i = 0; i < lay.lines.length; i++) {
        const y = startY + i * lay.lineH
        if (strokeW > 0) {
          ctx.lineWidth = strokeW
          ctx.strokeStyle = c.strokeColor
          ctx.strokeText(lay.lines[i], anchorX, y)
        }
        ctx.fillStyle = c.color
        ctx.fillText(lay.lines[i], anchorX, y)
      }
      ctx.restore()
    }
  }

  ctx.restore()
}
