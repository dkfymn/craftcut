// ---------------------------------------------------------------------------
// Pure FFmpeg filter-graph builder. No Electron imports, so it can be unit
// tested directly. `src/main/index.ts` imports these.
// ---------------------------------------------------------------------------

export type TransitionType =
  | 'none'
  | 'fade'
  | 'fadeBlack'
  | 'fadeWhite'
  | 'slideLeft'
  | 'slideRight'
  | 'zoomIn'
  | 'zoomOut'

export interface ExportSegment {
  file: string
  layer?: number
  startMs: number
  trimStartMs: number
  trimEndMs: number
  durationMs: number
  volume: number
  speed: number
  isImage: boolean
  muted: boolean
  fadeInMs: number
  fadeOutMs: number
  brightness: number
  contrast: number
  saturation: number
  hue: number
  sepia: number
  opacity: number
  sw: number
  sh: number
  scale: number
  scaleX?: number
  scaleY?: number
  flipH?: boolean
  flipV?: boolean
  x: number
  y: number
  rotation: number
  transitionIn: { type: TransitionType; durationMs: number }
  transitionOut: { type: TransitionType; durationMs: number }
}

export interface ExportOverlay {
  png: string
  layer?: number
  x: number
  y: number
  cx?: number
  cy?: number
  rotation?: number
  startMs: number
  endMs: number
}

export interface ExportPlan {
  output: string
  width: number
  height: number
  fps: number
  durationMs: number
  backgroundColor: string
  video: ExportSegment[]
  audio: ExportSegment[]
  overlays: ExportOverlay[]
  muted: boolean
  crf: number
}

const sec = (ms: number): number => Math.max(0, ms) / 1000
const round2 = (n: number): string => (Math.round(n * 1000) / 1000).toFixed(3)

/** A sepia colour matrix blended toward identity by (1 - strength). */
export function sepiaFilter(strength: number): string {
  const s = Math.max(0, Math.min(1, strength))
  const sepia = [
    [0.393, 0.769, 0.189],
    [0.349, 0.686, 0.168],
    [0.272, 0.534, 0.131]
  ]
  const ident = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1]
  ]
  const m = ident.map((row, r) => row.map((v, c) => v * (1 - s) + sepia[r][c] * s))
  const keys = [
    ['rr', 'rg', 'rb'],
    ['gr', 'gg', 'gb'],
    ['br', 'bg', 'bb']
  ]
  const parts: string[] = []
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) parts.push(`${keys[r][c]}=${round2(m[r][c])}`)
  return `colorchannelmixer=${parts.join(':')}`
}

/** Fit source dims inside the frame, preserving aspect (same rule as the preview). */
export function fitSize(sw: number, sh: number, fw: number, fh: number): { w: number; h: number } {
  if (!sw || !sh) return { w: fw, h: fh }
  const scale = Math.min(fw / sw, fh / sh)
  return { w: sw * scale, h: sh * scale }
}

/** atempo only accepts 0.5–2.0; chain stages to reach the clip's speed. */
export function atempoChain(speed: number): string[] {
  const stages: string[] = []
  let s = Math.max(0.25, Math.min(4, speed))
  while (s > 2.001) {
    stages.push('atempo=2.0')
    s /= 2
  }
  while (s < 0.499) {
    stages.push('atempo=0.5')
    s /= 0.5
  }
  stages.push(`atempo=${round2(s)}`)
  return stages
}

interface CompositorStep {
  kind: 'video' | 'overlay'
  layer: number
  startMs: number
  order: number
  video?: { seg: ExportSegment; inputIdx: number; idx: number }
  overlay?: { ov: ExportOverlay; inputIdx: number; idx: number }
}

export function buildFfmpegArgs(plan: ExportPlan, overlayFiles: string[]): string[] {
  const W = Math.max(2, Math.round(plan.width))
  const H = Math.max(2, Math.round(plan.height))
  const FPS = plan.fps || 30
  const DUR_S = Math.max(0.04, plan.durationMs / 1000)
  const bg =
    plan.backgroundColor && /^#?[0-9a-fA-F]{3,8}$/.test(plan.backgroundColor)
      ? plan.backgroundColor.replace('#', '')
      : '000000'

  const args: string[] = ['-y', '-hide_banner', '-progress', 'pipe:1', '-nostats']
  const filters: string[] = []
  let inputIndex = 0

  const videoInputs: number[] = []
  for (const seg of plan.video) {
    const dur = Math.max(0.04, sec(seg.durationMs))
    if (seg.isImage) {
      args.push('-loop', '1', '-t', round2(dur), '-i', seg.file)
    } else {
      args.push(
        '-ss',
        round2(sec(seg.trimStartMs)),
        '-t',
        round2(Math.max(0.04, sec(seg.trimEndMs - seg.trimStartMs))),
        '-i',
        seg.file
      )
    }
    videoInputs.push(inputIndex++)
  }

  const audioInputs: number[] = []
  for (const seg of plan.audio) {
    args.push(
      '-ss',
      round2(sec(seg.trimStartMs)),
      '-t',
      round2(Math.max(0.04, sec(seg.trimEndMs - seg.trimStartMs))),
      '-i',
      seg.file
    )
    audioInputs.push(inputIndex++)
  }

  const overlayInputs: number[] = []
  for (const file of overlayFiles) {
    args.push('-loop', '1', '-i', file)
    overlayInputs.push(inputIndex++)
  }

  filters.push(`color=c=${bg}:s=${W}x${H}:r=${FPS}:d=${round2(DUR_S)},format=yuv420p[base]`)

  // Merge visual media segments and text overlays into a single layer-sorted
  // overlay chain so higher layers always composite above lower ones.
  const steps: CompositorStep[] = []
  plan.video.forEach((seg, i) => {
    steps.push({
      kind: 'video',
      layer: seg.layer ?? 0,
      startMs: seg.startMs,
      order: i,
      video: { seg, inputIdx: videoInputs[i], idx: i }
    })
  })
  plan.overlays.forEach((ov, i) => {
    steps.push({
      kind: 'overlay',
      layer: ov.layer ?? 1,
      startMs: ov.startMs,
      order: plan.video.length + i,
      overlay: { ov, inputIdx: overlayInputs[i], idx: i }
    })
  })
  steps.sort((a, b) => {
    if (a.layer !== b.layer) return a.layer - b.layer
    if (a.kind !== b.kind) return a.kind === 'video' ? -1 : 1
    if (a.startMs !== b.startMs) return a.startMs - b.startMs
    return a.order - b.order
  })

  let current = 'base'
  for (const step of steps) {
    if (step.kind === 'video' && step.video) {
      const { seg, inputIdx, idx } = step.video
      const dur = Math.max(0.04, sec(seg.durationMs))
      const start = sec(seg.startMs ?? 0)
      const fit = fitSize(seg.sw, seg.sh, W, H)
      const dw = Math.max(2, Math.round(fit.w * (seg.scale || 1) * (seg.scaleX ?? 1)))
      const dh = Math.max(2, Math.round(fit.h * (seg.scale || 1) * (seg.scaleY ?? 1)))
      const cx = Math.round((seg.x / 100) * W)
      const cy = Math.round((seg.y / 100) * H)
      const posX = Math.round(cx - dw / 2)
      const posY = Math.round(cy - dh / 2)

      const tin = seg.transitionIn ?? { type: 'none' as TransitionType, durationMs: 0 }
      const tout = seg.transitionOut ?? { type: 'none' as TransitionType, durationMs: 0 }
      const half = Math.max(0.04, dur / 2)
      const inD = tin.type === 'none' ? 0 : Math.min(half, Math.max(0, sec(tin.durationMs)))
      const outD = tout.type === 'none' ? 0 : Math.min(half, Math.max(0, sec(tout.durationMs)))

      // Zoom multiplier over timeline time `t` (1 = untouched).
      const zoomTerms: string[] = []
      if (tin.type === 'zoomIn' && inD > 0) {
        zoomTerms.push(`(0.6+0.4*min(max((t-${round2(start)})/${round2(inD)},0),1))`)
      }
      if (tin.type === 'zoomOut' && inD > 0) {
        zoomTerms.push(`(1.4-0.4*min(max((t-${round2(start)})/${round2(inD)},0),1))`)
      }
      if (tout.type === 'zoomIn' && outD > 0) {
        zoomTerms.push(`(1+0.4*(1-min(max((t-${round2(start + dur - outD)})/${round2(outD)},0),1)))`)
      }
      if (tout.type === 'zoomOut' && outD > 0) {
        zoomTerms.push(`(1-0.4*(1-min(max((t-${round2(start + dur - outD)})/${round2(outD)},0),1)))`)
      }
      const zf = zoomTerms.length ? zoomTerms.join('*') : null
      // The scale filter is fragile when upscaling above the base size through
      // the overlay stage, so pre-expand the base by 1.4 and divide the factor
      // through it: the evaluated scale factor then stays <= 1.
      const ZOOM_BASE = 1.4
      const dwBase = Math.round(dw * ZOOM_BASE)
      const dhBase = Math.round(dh * ZOOM_BASE)

      const chain: string[] = []
      if (!seg.isImage) chain.push(`setpts=(PTS-STARTPTS)/${round2(Math.max(0.25, Math.min(4, seg.speed || 1)))}`)
      // Colour work runs at the source resolution, *before* the (possibly
      // frame-varying) scale: `eq` after a dynamic `scale` can crash the
      // overlay stage.
      chain.push(
        `eq=brightness=${round2(seg.brightness)}:contrast=${round2(1 + seg.contrast)}:saturation=${round2(seg.saturation)}`
      )
      if (seg.hue) chain.push(`hue=h=${round2(seg.hue)}`)
      if (seg.sepia > 0.001) chain.push(sepiaFilter(seg.sepia))
      if (zf) {
        chain.push(
          `scale=w='trunc(${dwBase}*(${zf})/${ZOOM_BASE}/2)*2':h='trunc(${dhBase}*(${zf})/${ZOOM_BASE}/2)*2':eval=frame`
        )
      } else {
        chain.push(`scale=${dw}:${dh}`)
      }
      chain.push('setsar=1')
      if (seg.flipH) chain.push('hflip')
      if (seg.flipV) chain.push('vflip')
      chain.push('format=rgba')
      if (Math.abs(seg.rotation || 0) > 0.05) {
        const rad = ((seg.rotation * Math.PI) / 180).toFixed(5)
        chain.push(`rotate=${rad}:c=none:ow='rotw(${rad})':oh='roth(${rad})'`)
      }
      if (seg.opacity < 0.999) chain.push(`colorchannelmixer=aa=${round2(Math.max(0, seg.opacity))}`)
      if (seg.fadeInMs > 0) chain.push(`fade=t=in:st=0:d=${round2(sec(seg.fadeInMs))}:alpha=1`)
      if (seg.fadeOutMs > 0)
        chain.push(`fade=t=out:st=${round2(Math.max(0, dur - sec(seg.fadeOutMs)))}:d=${round2(sec(seg.fadeOutMs))}:alpha=1`)
      if (tin.type === 'fade' && inD > 0) chain.push(`fade=t=in:st=0:d=${round2(inD)}:alpha=1`)
      if (tout.type === 'fade' && outD > 0)
        chain.push(`fade=t=out:st=${round2(Math.max(0, dur - outD))}:d=${round2(outD)}:alpha=1`)
      chain.push(`setpts=PTS+${round2(start)}/TB`)

      filters.push(`[${inputIdx}:v]${chain.join(',')}[v${idx}]`)

      // Slide offsets are applied on the overlay stage, at timeline time t.
      const inP = inD > 0 ? `min(max((t-${round2(start)})/${round2(inD)},0),1)` : '1'
      const outP = outD > 0 ? `min(max((t-${round2(start + dur - outD)})/${round2(outD)},0),1)` : '1'
      const slideTerms: string[] = []
      if (tin.type === 'slideLeft' && inD > 0) slideTerms.push(`+(1-${inP})*${W}`)
      if (tin.type === 'slideRight' && inD > 0) slideTerms.push(`-(1-${inP})*${W}`)
      if (tout.type === 'slideLeft' && outD > 0) slideTerms.push(`-(1-${outP})*${W}`)
      if (tout.type === 'slideRight' && outD > 0) slideTerms.push(`+(1-${outP})*${W}`)
      const slideExpr = slideTerms.join('')
      const dynamic = Math.abs(seg.rotation || 0) > 0.05 || zf !== null || slideTerms.length > 0
      const ox = dynamic ? `'${cx}-overlay_w/2${slideExpr}'` : `${posX}`
      const oy = dynamic ? `'${cy}-overlay_h/2'` : `${posY}`
      filters.push(`[${current}][v${idx}]overlay=x=${ox}:y=${oy}:eof_action=pass:repeatlast=0:format=auto[o${idx}]`)
      current = `o${idx}`

      // fadeBlack / fadeWhite washes, one per active edge.
      let washStage = 0
      const addWash = (color: string, d: number, from: number, mode: 'in' | 'out'): void => {
        const n = washStage++
        const label = `wash${idx}_${n}`
        const out = `ow${idx}_${n}`
        const fade = mode === 'in' ? `fade=t=out:st=0:d=${round2(d)}:alpha=1` : `fade=t=in:st=0:d=${round2(d)}:alpha=1`
        filters.push(`color=c=${color}:s=${W}x${H}:d=${round2(d)},format=rgba,${fade}[${label}]`)
        filters.push(
          `[${current}][${label}]overlay=x=0:y=0:eof_action=pass:repeatlast=0:enable='between(t,${round2(from)},${round2(from + d)})'[${out}]`
        )
        current = out
      }
      if ((tin.type === 'fadeBlack' || tin.type === 'fadeWhite') && inD > 0) {
        addWash(tin.type === 'fadeWhite' ? 'white' : 'black', inD, start, 'in')
      }
      if ((tout.type === 'fadeBlack' || tout.type === 'fadeWhite') && outD > 0) {
        addWash(tout.type === 'fadeWhite' ? 'white' : 'black', outD, start + dur - outD, 'out')
      }
    } else if (step.kind === 'overlay' && step.overlay) {
      const { ov, inputIdx, idx } = step.overlay
      const label = `ov${idx}`
      const rot = ov.rotation ?? 0
      const chain = ['format=rgba']
      if (Math.abs(rot) > 0.05) {
        const rad = ((rot * Math.PI) / 180).toFixed(5)
        chain.push(`rotate=${rad}:c=none:ow='rotw(${rad})':oh='roth(${rad})'`)
      }
      chain.push(`setpts=PTS-STARTPTS+${round2(sec(ov.startMs))}/TB`)
      filters.push(`[${inputIdx}:v]${chain.join(',')}[${label}]`)
      const out = `ob${idx}`
      const ox = Math.abs(rot) > 0.05 && ov.cx != null ? `${Math.round(ov.cx)}-overlay_w/2` : `${Math.round(ov.x)}`
      const oy = Math.abs(rot) > 0.05 && ov.cy != null ? `${Math.round(ov.cy)}-overlay_h/2` : `${Math.round(ov.y)}`
      filters.push(
        `[${current}][${label}]overlay=x=${ox}:y=${oy}:eof_action=pass:repeatlast=0:enable='between(t,${round2(sec(ov.startMs))},${round2(sec(ov.endMs))})'[${out}]`
      )
      current = out
    }
  }

  let audioOut: string | null = null
  const audioLabels: string[] = []
  let audioStage = 0
  plan.audio.forEach((seg, i) => {
    const idx = audioInputs[i]
    const dur = Math.max(0.04, sec(seg.durationMs))
    const vol = Math.max(0, Math.min(4, seg.volume ?? 1))
    if (seg.muted || vol <= 0.0001) return
    const label = `a${audioStage++}`
    const chain: string[] = []
    if (!seg.isImage) {
      for (const st of atempoChain(seg.speed || 1)) chain.push(st)
    }
    chain.push('asetpts=PTS-STARTPTS', 'aresample=48000', 'aformat=sample_fmts=fltp:channel_layouts=stereo')
    chain.push(`volume=${round2(vol)}`)
    if (seg.fadeInMs > 0) chain.push(`afade=t=in:st=0:d=${round2(sec(seg.fadeInMs))}`)
    if (seg.fadeOutMs > 0)
      chain.push(`afade=t=out:st=${round2(Math.max(0, dur - sec(seg.fadeOutMs)))}:d=${round2(sec(seg.fadeOutMs))}`)
    const delay = Math.round(seg.startMs)
    chain.push(`adelay=${delay}|${delay}`)
    filters.push(`[${idx}:a]${chain.join(',')}[${label}]`)
    audioLabels.push(label)
  })

  if (audioLabels.length === 1) {
    audioOut = audioLabels[0]
  } else if (audioLabels.length > 1) {
    filters.push(
      `${audioLabels.map((l) => `[${l}]`).join('')}amix=inputs=${audioLabels.length}:duration=longest:dropout_transition=0:normalize=0[amixed]`
    )
    audioOut = 'amixed'
  }

  if (audioOut) {
    filters.push(`[${audioOut}]apad,atrim=duration=${round2(DUR_S)}[aout]`)
    audioOut = 'aout'
  }

  filters.push(`[${current}]format=yuv420p[vout]`)

  args.push('-filter_complex', filters.join(';'))
  args.push('-map', '[vout]')
  if (audioOut) args.push('-map', `[${audioOut}]`)
  args.push('-r', String(FPS), '-t', round2(DUR_S))
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(Math.round(plan.crf || 20)), '-pix_fmt', 'yuv420p')
  if (audioOut) args.push('-c:a', 'aac', '-b:a', '192k', '-ar', '48000')
  args.push('-movflags', '+faststart', plan.output)
  return args
}
