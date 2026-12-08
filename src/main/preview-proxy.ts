// ---------------------------------------------------------------------------
// Pure preview-proxy helpers (no Electron imports, unit-tested).
//
// Stock Linux Electron builds ship Chromium without proprietary H.264/HEVC/
// ProRes decoders, which triggers `Unsupported pixel format: -1` in `<video>`.
// Generating a cached VP8+Opus `.webm` proxy with bundled native FFmpeg gives
// smooth 60fps HTML5 preview while final export still reads the untouched
// original source file.
// ---------------------------------------------------------------------------

import crypto from 'crypto'
import path from 'path'

export interface ProxyProbeInfo {
  file: string
  hasVideo: boolean
  videoCodec?: string
  pixFmt?: string
}

const NATIVE_WEB_CODECS = new Set(['vp8', 'vp9', 'av1', 'theora'])
const NATIVE_WEB_EXTS = new Set(['.webm', '.ogv', '.ogg'])
const NATIVE_8BIT_PIX_FMTS = new Set(['yuv420p', 'yuvj420p', 'yuva420p', 'nv12'])

/**
 * Decide whether a video file should be transcoded to a fast `.webm` preview
 * proxy for stock Linux Electron playback.
 */
export function needsPreviewProxy(info: ProxyProbeInfo): boolean {
  if (!info.hasVideo) return false
  const ext = path.extname(info.file).toLowerCase()
  const codec = (info.videoCodec ?? '').toLowerCase().trim()
  const pixFmt = (info.pixFmt ?? '').toLowerCase().trim()

  // Already a native 8-bit WebM/Ogg VP8/VP9/AV1 stream: Chromium plays it directly.
  if (NATIVE_WEB_EXTS.has(ext) && NATIVE_WEB_CODECS.has(codec)) {
    if (!pixFmt || NATIVE_8BIT_PIX_FMTS.has(pixFmt)) return false
  }
  return true
}

/** Stable cache filename key derived from path + file metadata. */
export function proxyCacheKey(file: string, size: number, mtimeMs: number): string {
  return crypto
    .createHash('sha1')
    .update(`${path.resolve(file)}|${size}|${Math.round(mtimeMs)}`)
    .digest('hex')
    .slice(0, 20)
}

/** Fast, low-latency VP8 + Opus WebM proxy args for smooth Electron preview. */
export function buildProxyFfmpegArgs(inputFile: string, outputFile: string, hasAudio: boolean): string[] {
  const args: string[] = [
    '-y',
    '-v',
    'error',
    '-i',
    inputFile,
    '-map',
    '0:v:0'
  ]
  if (hasAudio) {
    args.push('-map', '0:a:0?')
  } else {
    args.push('-an')
  }
  args.push(
    '-vf',
    "scale='min(1280,iw)':-2:flags=fast_bilinear,format=yuv420p",
    '-c:v',
    'libvpx',
    '-deadline',
    'realtime',
    '-cpu-used',
    '8',
    '-crf',
    '30',
    '-b:v',
    '2M',
    '-threads',
    '4'
  )
  if (hasAudio) {
    args.push('-c:a', 'libopus', '-b:a', '128k')
  }
  args.push('-f', 'webm', outputFile)
  return args
}
