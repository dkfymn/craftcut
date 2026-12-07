// End-to-end test of the real buildFfmpegArgs() from src/main/index.ts.
// Extracts the function source, strips types with esbuild, runs it against
// synthetic media with the bundled ffmpeg, then probes the result.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const tmp = path.join(here, '.tmp')
mkdirSync(tmp, { recursive: true })

// --- 1. extract the function ------------------------------------------------
const src = readFileSync(path.join(root, 'src/main/index.ts'), 'utf8')
const marker = 'function buildFfmpegArgs('
const at = src.indexOf(marker)
if (at < 0) throw new Error('buildFfmpegArgs not found')
let i = src.indexOf('{', at)
let depth = 0
let end = -1
for (let p = i; p < src.length; p++) {
  const c = src[p]
  if (c === '{') depth++
  else if (c === '}') {
    depth--
    if (depth === 0) {
      end = p + 1
      break
    }
  }
}
const snippet = src.slice(at, end)
console.log('extracted', snippet.split('\n').length, 'lines')

// --- 2. strip types ---------------------------------------------------------
const esbuild = await import('esbuild')
const out = await esbuild.transform(snippet, { loader: 'ts', format: 'cjs' })
const mod = { exports: {} }
new Function('exports', 'module', 'require', out.code + '\nmodule.exports.buildFfmpegArgs = buildFfmpegArgs;')(
  mod.exports,
  mod,
  () => {
    throw new Error('snippet must not require anything')
  }
)
const buildFfmpegArgs = mod.exports.buildFfmpegArgs
if (typeof buildFfmpegArgs !== 'function') throw new Error('extraction failed')

// --- 3. tools ---------------------------------------------------------------
const ffmpeg = (await import('ffmpeg-static')).default
const ffprobe = (await import('ffprobe-static')).default.path
console.log('ffmpeg ', ffmpeg)
console.log('ffprobe', ffprobe)

const run = (bin, args) => spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 64 << 20 })
const runBuf = (bin, args) => spawnSync(bin, args, { maxBuffer: 64 << 20 })

// --- 4. synthetic media -----------------------------------------------------
const clipA = path.join(tmp, 'clipA.mp4')
const clipB = path.join(tmp, 'clipB.mp4')
const photo = path.join(tmp, 'photo.png')
const ovPng = path.join(tmp, 'overlay.png')
const dest = path.join(tmp, 'out.mp4')

const steps = [
  [ffmpeg, ['-y', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-shortest', clipA]],
  [ffmpeg, ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=480x854:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-shortest', clipB]],
  [ffmpeg, ['-y', '-f', 'lavfi', '-i', 'testsrc=size=800x600:duration=1', '-frames:v', '1', photo]],
  [ffmpeg, ['-y', '-f', 'lavfi', '-i', 'color=c=red@0.6:s=200x60:d=1', '-vf', 'format=rgba', '-frames:v', '1', ovPng]]
]
for (const [bin, args] of steps) {
  const r = run(bin, args)
  if (r.status !== 0) {
    console.log('MEDIA BUILD FAILED', args[args.length - 1])
    console.log(r.stderr.slice(-1500))
    process.exit(1)
  }
}
console.log('media built')

// --- 5. the plan ------------------------------------------------------------
const DUR = 8
const plan = {
  output: dest,
  width: 1920,
  height: 1080,
  fps: 30,
  duration: DUR,
  video: [
    { file: clipA, in: 0, out: 3, start: 0, volume: 1, isImage: false },
    { file: photo, in: 0, out: 2, start: 3, volume: 1, isImage: true },
    { file: clipB, in: 0.5, out: 2.5, start: 4.5, volume: 1, isImage: false }
  ],
  audio: [
    { file: clipA, in: 0, out: 3, start: 0, volume: 0.8, isImage: false },
    { file: clipB, in: 0, out: 2, start: 4.5, volume: 1.2, isImage: false }
  ],
  overlays: [{ png: readFileSync(ovPng).toString('base64'), x: 100, y: 80, start: 1, end: 4 }],
  muted: false
}

const overlayFiles = [path.join(tmp, 'ov0.png')]
writeFileSync(overlayFiles[0], Buffer.from(plan.overlays[0].png, 'base64'))

const args = buildFfmpegArgs(plan, overlayFiles)
writeFileSync(path.join(tmp, 'args.txt'), args.map((a) => (a === ffmpeg ? a : a)).join('\n'))
console.log('\n--- filter_complex ---')
console.log(args[args.indexOf('-filter_complex') + 1])

// --- 6. run -----------------------------------------------------------------
if (existsSync(dest)) rmSync(dest)
const t0 = Date.now()
const r = run(ffmpeg, args)
const secs = ((Date.now() - t0) / 1000).toFixed(1)
console.log('\nffmpeg exit', r.status, 'in', secs, 's')
if (r.status !== 0) {
  console.log('--- stderr tail ---')
  console.log(r.stderr.slice(-3000))
  process.exit(1)
}

// --- 7. probe ---------------------------------------------------------------
const pr = run(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', dest])
if (pr.status !== 0) {
  console.log('probe failed', pr.stderr)
  process.exit(1)
}
const info = JSON.parse(pr.stdout)
console.log('\n--- output ---')
console.log('size  ', info.format.size, 'bytes')
console.log('dur   ', info.format.duration, 's (want', DUR + ')')
console.log('fmt   ', info.format.format_name)
for (const s of info.streams) {
  if (s.codec_type === 'video')
    console.log('video ', s.codec_name, s.width + 'x' + s.height, s.r_frame_rate, s.nb_frames + 'f', s.pix_fmt)
  else console.log('audio ', s.codec_name, s.sample_rate + 'Hz', s.channels + 'ch')
}

// frame content sanity: grab 3 frames and report their mean colour
const probeFrame = (t) => {
  const f = path.join(tmp, `f-${t}.png`)
  run(ffmpeg, ['-y', '-ss', String(t), '-i', dest, '-frames:v', '1', f])
  if (!existsSync(f)) return null
  const g = run(ffmpeg, ['-i', f, '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  return g.stdout ? null : null
}
void probeFrame

// mean luma of one frame at time t (0 = black, 255 = white).
// want: >0 at 0.5 / 3.5 / 5 / 6 (clips cover 0-3, 3-5, 4.5-6.5); ~0 at 7.5 (after the last clip)
console.log('\n--- luma per sample time ---')
for (const t of [0.5, 2.9, 3.5, 5, 6, 6.4, 7.5]) {
  const g = runBuf(ffmpeg, ['-hide_banner', '-ss', String(t), '-i', dest, '-frames:v', '1', '-vf', 'format=gray,scale=1:1', '-f', 'rawvideo', '-'])
  const v = g.stdout && g.stdout.length >= 1 ? g.stdout[0] : -1
  console.log(`  t=${t}s luma=${v}`)
}

// audio loudness per window, to prove the mix landed
console.log('\n--- audio (volumedetect, mean_volume dB) ---')
for (const [a, b] of [[0, 3], [4.5, 6.5], [6.5, 8]]) {
  const g = run(ffmpeg, ['-hide_banner', '-ss', String(a), '-t', String(b - a), '-i', dest, '-af', 'volumedetect', '-vn', '-f', 'null', '-'])
  const m = /mean_volume:\s*(-?[\d.]+) dB/.exec(g.stderr || '')
  console.log(`  ${a}-${b}s mean=${m ? m[1] : 'n/a'} dB`)
}
console.log('\nDONE')
