// End-to-end check: build a plan, run the real buildFfmpegArgs through bundled
// ffmpeg, then probe the result. Mirrors what the app does at export time.
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildFfmpegArgs } from './.tmp/logic.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const tmp = path.join(here, '.tmp', 'e2e')
rmSync(tmp, { recursive: true, force: true })
mkdirSync(tmp, { recursive: true })

const FFMPEG = path.join(root, 'node_modules/ffmpeg-static/ffmpeg')
const FFPROBE = path.join(root, 'node_modules/ffprobe-static/bin/linux/x64/ffprobe')
const run = (bin, args) => spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

// --- synthetic sources -----------------------------------------------------
const a = path.join(tmp, 'a.mp4')
const b = path.join(tmp, 'b.mp4')
const ov = path.join(tmp, 'ov.png')
if (run(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', a]).status !== 0)
  throw new Error('failed to make clip A')
if (run(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', b]).status !== 0)
  throw new Error('failed to make clip B')
if (run(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=cyan@0.8:s=300x120:d=1', '-frames:v', '1', ov]).status !== 0)
  throw new Error('failed to make overlay')

const seg = (o) => ({
  file: a,
  startMs: 0,
  trimStartMs: 0,
  trimEndMs: 2000,
  durationMs: 2000,
  volume: 1,
  speed: 1,
  isImage: false,
  muted: false,
  fadeInMs: 0,
  fadeOutMs: 0,
  brightness: 0,
  contrast: 0,
  saturation: 1,
  hue: 0,
  sepia: 0,
  opacity: 1,
  sw: 1280,
  sh: 720,
  scale: 1,
  x: 50,
  y: 50,
  rotation: 0,
  transitionIn: { kind: 'none', durationMs: 500 },
  ...o
})

const plan = {
  output: path.join(tmp, 'out.mp4'),
  width: 1920,
  height: 1080,
  fps: 30,
  durationMs: 4000,
  backgroundColor: '#000000',
  video: [
    seg({}),
    seg({ file: b, startMs: 2000, sw: 720, sh: 1280, transitionIn: { kind: 'fadeBlack', durationMs: 500 } })
  ],
  audio: [seg({ volume: 0.8, fadeInMs: 300, fadeOutMs: 300 })],
  overlays: [{ png: '', x: 200, y: 200, startMs: 500, endMs: 1500 }],
  muted: false,
  crf: 20
}

const args = buildFfmpegArgs(plan, [ov])
writeFileSync(path.join(tmp, 'args.json'), JSON.stringify(args, null, 2))
const enc = run(FFMPEG, args)
if (enc.status !== 0) {
  process.stderr.write(enc.stderr)
  throw new Error('ffmpeg export failed')
}
if (!existsSync(plan.output)) throw new Error('no output produced')

const probe = JSON.parse(
  run(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', plan.output]).stdout
)
const v = probe.streams.find((s) => s.codec_type === 'video')
const au = probe.streams.find((s) => s.codec_type === 'audio')
const dur = parseFloat(probe.format.duration)

const checks = [
  ['video codec h264', v && v.codec_name === 'h264'],
  ['audio codec aac', au && au.codec_name === 'aac'],
  ['resolution 1920x1080', v && v.width === 1920 && v.height === 1080],
  ['duration ~4s', Math.abs(dur - 4) < 0.25],
  ['has audio track', !!au]
]
let ok = true
for (const [name, pass] of checks) {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`)
  if (!pass) ok = false
}
console.log(`\noutput: ${plan.output} (${dur.toFixed(2)}s, ${v?.codec_name}/${au?.codec_name})`)
process.exit(ok ? 0 : 1)
