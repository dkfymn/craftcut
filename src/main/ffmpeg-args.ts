// ---------------------------------------------------------------------------
// Pure FFmpeg filter-graph builder. No Electron imports, so it can be unit
// tested directly. `src/main/index.ts` imports these.
// ---------------------------------------------------------------------------

export type TransitionKind = 'none' | 'crossfade' | 'fadeBlack' | 'fadeWhite'

export interface ExportSegment {
  file: string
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
  x: number
  y: number
  rotation: number
  transitionIn: { kind: TransitionKind; durationMs: number }
}

export interface ExportOverlay {
  png: string
  x: number
  y: number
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

  let current = 'base'
  plan.video.forEach((seg, i) => {
    const idx = videoInputs[i]
    const dur = Math.max(0.04, sec(seg.durationMs))
    const fit = fitSize(seg.sw, seg.sh, W, H)
    const dw = Math.max(2, Math.round(fit.w * (seg.scale || 1)))
    const dh = Math.max(2, Math.round(fit.h * (seg.scale || 1)))
    const posX = Math.round((seg.x / 100) * W - dw / 2)
    const posY = Math.round((seg.y / 100) * H - dh / 2)

    const chain: string[] = []
    if (!seg.isImage) chain.push(`setpts=(PTS-STARTPTS)/${round2(Math.max(0.25, Math.min(4, seg.speed || 1)))}`)
    chain.push(`scale=${dw}:${dh}`, 'setsar=1')
    chain.push(
      `eq=brightness=${round2(seg.brightness)}:contrast=${round2(1 + seg.contrast)}:saturation=${round2(seg.saturation)}`
    )
    if (seg.hue) chain.push(`hue=h=${round2(seg.hue)}`)
    if (seg.sepia > 0.001) chain.push(sepiaFilter(seg.sepia))
    chain.push('format=rgba')
    if (seg.opacity < 0.999) chain.push(`colorchannelmixer=aa=${round2(Math.max(0, seg.opacity))}`)
    if (seg.fadeInMs > 0) chain.push(`fade=t=in:st=0:d=${round2(sec(seg.fadeInMs))}:alpha=1`)
    if (seg.fadeOutMs > 0)
      chain.push(`fade=t=out:st=${round2(Math.max(0, dur - sec(seg.fadeOutMs)))}:d=${round2(sec(seg.fadeOutMs))}:alpha=1`)
    if (seg.transitionIn.kind === 'crossfade' && seg.transitionIn.durationMs > 0) {
      chain.push(`fade=t=in:st=0:d=${round2(sec(seg.transitionIn.durationMs))}:alpha=1`)
    }
    chain.push(`setpts=PTS+${round2(sec(seg.startMs))}/TB`)

    filters.push(`[${idx}:v]${chain.join(',')}[v${i}]`)
    filters.push(`[${current}][v${i}]overlay=x=${posX}:y=${posY}:eof_action=pass:repeatlast=0:format=auto[o${i}]`)
    current = `o${i}`
  })

  // Fade-to-black/white transitions as colour washes.
  plan.video.forEach((seg, i) => {
    if (seg.transitionIn.kind !== 'fadeBlack' && seg.transitionIn.kind !== 'fadeWhite') return
    if (seg.transitionIn.durationMs <= 0) return
    const color = seg.transitionIn.kind === 'fadeWhite' ? 'white' : 'black'
    const d = sec(seg.transitionIn.durationMs)
    const start = sec(seg.startMs)
    filters.push(
      `color=c=${color}:s=${W}x${H}:d=${round2(d)},format=rgba,fade=t=out:st=0:d=${round2(d)}:alpha=1[wash${i}]`
    )
    filters.push(
      `[${current}][wash${i}]overlay=x=0:y=0:eof_action=pass:repeatlast=0:enable='between(t,${round2(start)},${round2(start + d)})'[ow${i}]`
    )
    current = `ow${i}`
  })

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

  plan.overlays.forEach((ov, i) => {
    const idx = overlayInputs[i]
    const label = `ov${i}`
    filters.push(`[${idx}:v]setpts=PTS-STARTPTS+${round2(sec(ov.startMs))}/TB[${label}]`)
    const out = `ob${i}`
    filters.push(
      `[${current}][${label}]overlay=x=${Math.round(ov.x)}:y=${Math.round(ov.y)}:eof_action=pass:repeatlast=0:enable='between(t,${round2(sec(ov.startMs))},${round2(sec(ov.endMs))})'[${out}]`
    )
    current = out
  })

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
