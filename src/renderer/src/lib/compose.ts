import type { RatioId } from '../types'
import { ratioOf } from '../types'
import type { Clip } from '../types'
import type { HoverPreview, MediaItem, TrackFlagMap } from '../store'
import { combinedFilter, cssFilter, textPreset } from './presets'
import { sampleClipTransitions, type TransitionSample } from './transitions'
import { clamp } from './format'
import { fitRect, placedRect, type Rect } from './edit'

export interface FrameState {
  ratio: RatioId
  timeMs: number
  clips: Clip[]
  media: MediaItem[]
  videos: Map<string, HTMLVideoElement>
  images: Map<string, HTMLImageElement>
  trackFlags?: TrackFlagMap
  /** Optional per-lane visibility override: laneKey -> visible */
  laneVisible?: (clip: Clip) => boolean
  backgroundColor: string
  backgroundMode?: 'solid' | 'blur'
  /** Bypass color grading & filter presets for CapCut-style Original comparison. */
  compareOriginal?: boolean
  /** Temporary hover preview (filter / transition / text preset) from the library. */
  hover?: HoverPreview | null
}

export function frameOf(ratio: RatioId): { w: number; h: number } {
  const r = ratioOf(ratio)
  return { w: r.width, h: r.height }
}

const live = (c: Clip, t: number): boolean => t >= c.startMs && t < c.startMs + c.durationMs

export function hexToRgba(hex: string, alpha: number): string {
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

/** Combined in/out transition sample for a clip at absolute time t. */
export function transitionSampleAt(c: Clip, t: number): TransitionSample {
  const local = t - c.startMs
  const tin = c.transitionIn ?? { type: 'none' as const, durationMs: 0 }
  const tout = c.transitionOut ?? { type: 'none' as const, durationMs: 0 }
  return sampleClipTransitions(tin.type, tin.durationMs, tout.type, tout.durationMs, c.durationMs, local)
}

/** Fade + transition opacity for a clip at time t (0..1). */
export function clipAlpha(c: Clip, t: number): number {
  let a = c.opacity
  const local = t - c.startMs
  if (c.fadeInMs > 0) a *= clamp(local / c.fadeInMs, 0, 1)
  if (c.fadeOutMs > 0) a *= clamp((c.durationMs - local) / c.fadeOutMs, 0, 1)
  a *= transitionSampleAt(c, t).alpha
  return clamp(a, 0, 1)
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
    return placedRect(c, { x: 0, y: 0, w: lay.blockW, h: lay.blockH }, frameW, frameH)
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

/** Apply a hover-text-preset on top of a text clip (preview only). */
function withTextPreset(c: Clip, hover?: HoverPreview | null): Clip {
  if (!hover || hover.kind !== 'textPreset') return c
  if (c.track !== 'text') return c
  const p = textPreset(hover.presetId)
  if (!p) return c
  return { ...c, ...(p.patch as Partial<Clip>) }
}

const visualOrder = (a: Clip, b: Clip): number => {
  const la = a.layer ?? 0
  const lb = b.layer ?? 0
  if (la !== lb) return la - lb
  // Text draws above picture inside the same layer.
  if (a.track !== b.track) return a.track === 'text' ? 1 : -1
  return a.startMs - b.startMs
}

/** Draw one frame: background, then visual layers bottom-to-top. */
export function drawFrame(ctx: CanvasRenderingContext2D, s: FrameState): void {
  const { w: W, h: H } = frameOf(s.ratio)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.filter = 'none'
  ctx.fillStyle = s.backgroundColor
  ctx.fillRect(0, 0, W, H)

  const visible = (c: Clip): boolean => {
    if (c.track === 'audio') return false
    if (s.laneVisible && !s.laneVisible(c)) return false
    if (s.trackFlags) {
      if (c.track === 'text' && !s.trackFlags.text.visible) return false
      if (c.track === 'video' && !s.trackFlags.video.visible) return false
    }
    return true
  }

  const act = s.clips.filter((c) => live(c, s.timeMs) && visible(c)).sort(visualOrder)

  // Optional CapCut-style blurred cover backdrop behind mixed aspect ratios (e.g. 16:9 inside 9:16).
  if (s.backgroundMode === 'blur') {
    const bgClip = act.find((c) => c.track === 'video' && c.mediaId)
    if (bgClip) {
      const bgMedia = s.media.find((x) => x.id === bgClip.mediaId)
      const bgEl = bgMedia ? (bgMedia.kind === 'photo' ? s.images.get(bgMedia.id) : s.videos.get(bgMedia.id)) : undefined
      if (bgMedia && bgEl) {
        const { w: bsw, h: bsh } = sourceDim(bgMedia, bgEl)
        const coverScale = Math.max(W / Math.max(1, bsw), H / Math.max(1, bsh)) * 1.12
        const bw = bsw * coverScale
        const bh = bsh * coverScale
        ctx.save()
        ctx.filter = `blur(${Math.max(12, Math.round(W * 0.026))}px) brightness(0.68)`
        try {
          ctx.drawImage(bgEl as CanvasImageSource, (W - bw) / 2, (H - bh) / 2, bw, bh)
        } catch {
          /* frame not ready */
        }
        ctx.restore()
      }
    }
  }

  for (const raw of act) {
    const c = withTextPreset(raw, s.hover)
    if (c.track === 'text') {
      if (!c.text) continue
      const lay = layoutText(ctx, c, W, H)
      const tr = transitionSampleAt(c, s.timeMs)
      const sx = (c.scale || 1) * (c.scaleX ?? 1) * tr.scale
      const sy = (c.scale || 1) * (c.scaleY ?? 1) * tr.scale
      const cx = (c.x / 100) * W + tr.offsetX * W
      const cy = (c.y / 100) * H
      ctx.save()
      ctx.globalAlpha = clipAlpha(c, s.timeMs)
      ctx.translate(cx, cy)
      if (c.rotation) ctx.rotate((c.rotation * Math.PI) / 180)
      ctx.scale((c.flipH ? -1 : 1) * sx, (c.flipV ? -1 : 1) * sy)
      const left = -lay.blockW / 2
      const top = -lay.blockH / 2
      if (c.bgOpacity > 0) {
        ctx.fillStyle = hexToRgba(c.bgColor, c.bgOpacity)
        ctx.fillRect(left, top, lay.blockW, lay.blockH)
      }
      ctx.font = lay.font
      ctx.textBaseline = 'middle'
      ctx.textAlign = c.align === 'right' ? 'right' : c.align === 'left' ? 'left' : 'center'
      const pad = lay.size * 0.4
      const anchorX = c.align === 'left' ? left + pad : c.align === 'right' ? left + lay.blockW - pad : 0
      const strokeW = c.strokeWidth * (W / 1920)
      const startY = top + pad + lay.size * 0.5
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

      const twash = tr.wash
      if (twash && tr.washAlpha > 0.001) {
        ctx.save()
        ctx.globalAlpha = tr.washAlpha
        ctx.fillStyle = twash === 'white' ? '#ffffff' : '#000000'
        const halfW = lay.blockW * sx
        const halfH = lay.blockH * sy
        ctx.fillRect(cx - Math.abs(halfW) / 2, cy - Math.abs(halfH) / 2, Math.abs(halfW), Math.abs(halfH))
        ctx.restore()
      }
      continue
    }

    const m = c.mediaId ? s.media.find((x) => x.id === c.mediaId) : undefined
    if (!m) continue
    const el = m.kind === 'photo' ? s.images.get(m.id) : s.videos.get(m.id)
    if (!el) continue
    const { w: sw, h: sh } = sourceDim(m, el)
    const base = fitRect(sw, sh, W, H)
    const r = placedRect(c, base, W, H)
    const tr = transitionSampleAt(c, s.timeMs)
    const effW = r.w * tr.scale
    const effH = r.h * tr.scale
    const cx = r.x + r.w / 2 + tr.offsetX * W
    const cy = r.y + r.h / 2
    ctx.save()
    ctx.globalAlpha = clipAlpha(c, s.timeMs)
    ctx.filter = s.compareOriginal ? 'none' : cssFilter(combinedFilter(c))
    ctx.translate(cx, cy)
    if (c.rotation) ctx.rotate((c.rotation * Math.PI) / 180)
    ctx.scale(c.flipH ? -1 : 1, c.flipV ? -1 : 1)
    try {
      ctx.drawImage(el as CanvasImageSource, -effW / 2, -effH / 2, effW, effH)
    } catch {
      /* frame not ready */
    }
    ctx.restore()

    const wash = tr.wash
    if (wash && tr.washAlpha > 0.001) {
      ctx.save()
      ctx.globalAlpha = tr.washAlpha
      ctx.fillStyle = wash === 'white' ? '#ffffff' : '#000000'
      ctx.fillRect(r.x + tr.offsetX * W, r.y, r.w, r.h)
      ctx.restore()
    }
  }

  ctx.restore()
}
