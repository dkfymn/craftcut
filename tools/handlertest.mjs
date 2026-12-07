// Exercises the REAL export:start / export:cancel handler bodies from src/main/index.ts.
// The handler text is cut out of the source verbatim, types stripped with esbuild, and run
// with local stand-ins for ipcMain, win, resolveToolChain, runCapture and buildFfmpegArgs.
// Proves: progress ratios stay in 0..1 and end at 1, cancel stops ffmpeg and removes the file.
import { readFileSync, existsSync, statSync, mkdtempSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const work = path.join(here, '.tmp')
fs.mkdirSync(work, { recursive: true })

const src = readFileSync(path.join(root, 'src/main/index.ts'), 'utf8')

// --- cut out the two handlers, verbatim -------------------------------------
const from = src.indexOf("ipcMain.handle('export:start'")
const to = src.indexOf("function buildFfmpegArgs(")
if (from < 0 || to < 0) throw new Error('handlers not found')
const handlerText = src.slice(from, to)
console.log('handler text', handlerText.split('\n').length, 'lines')

// buildFfmpegArgs definition, extracted the same way as tools/exporttest.mjs
const fnAt = src.indexOf('function buildFfmpegArgs(')
let i = src.indexOf('{', fnAt)
let depth = 0
let fnEnd = -1
for (let p = i; p < src.length; p++) {
  const c = src[p]
  if (c === '{') depth++
  else if (c === '}') {
    depth--
    if (depth === 0) {
      fnEnd = p + 1
      break
    }
  }
}
const fnText = src.slice(fnAt, fnEnd)

const esbuild = await import('esbuild')
const strip = async (t) => (await esbuild.transform(t, { loader: 'ts', format: 'cjs' })).code
const body = await strip(handlerText + '\n' + fnText + '\nreturn { handlers, buildFfmpegArgs };')

const ffmpeg = (await import('ffmpeg-static')).default
const ffprobe = (await import('ffprobe-static')).default.path

const runCapture = (cmd, args, timeout) =>
  new Promise((resolve, reject) => {
    const p = spawnSync(cmd, args, { encoding: 'utf8', timeout })
    if (p.status === 0) resolve(p.stdout)
    else reject(new Error(`exit ${p.status}`))
  })

function loadHandlers() {
  const handlers = {}
  const jobs = new Map()
  const ipcMain = { handle: (ch, fn) => { handlers[ch] = fn } }
  const win = { got: [], webContents: { send: (ch, payload) => win.got.push(payload) } }
  const api = new Function('ipcMain', 'win', 'fs', 'os', 'path', 'spawn', 'resolveToolChain', 'runCapture', 'handlers', 'jobs',
    body)(ipcMain, win, fs, os, path, spawn, () => [ffmpeg], runCapture, handlers, jobs)
  if (!api || typeof api.buildFfmpegArgs !== 'function') throw new Error('handler rewrite failed')
  return { handlers, win, jobs }
}

// --- synthetic media --------------------------------------------------------
const clipA = path.join(work, 'h-clipA.mp4')
const overlayPng = path.join(work, 'h-ov.png')
if (!existsSync(clipA)) {
  spawnSync(ffmpeg, ['-y', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=10',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=10',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clipA])
}
if (!existsSync(overlayPng)) {
  spawnSync(ffmpeg, ['-y', '-f', 'lavfi', '-i', 'color=c=red@0.6:s=200x60,format=rgba',
    '-frames:v', '1', overlayPng])
}

const plan = (output, duration) => ({
  output, width: 1280, height: 720, fps: 30, duration,
  video: [{ file: clipA, start: 0, in: 0, out: duration, volume: 1, isImage: false }],
  audio: [{ file: clipA, start: 0, in: 0, out: duration, volume: 1, isImage: false }],
  overlays: [{ png: 'data:image/png;base64,' + fs.readFileSync(overlayPng).toString('base64'), x: 40, y: 30, start: 1, end: 3 }],
  muted: false
})

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// --- test 1: a full run, watching progress ---------------------------------
{
  const { handlers, win } = loadHandlers()
  const out = path.join(work, 'h-done.mp4')
  fs.rmSync(out, { force: true })
  const r = await handlers['export:start']({}, plan(out, 9))
  console.log('\nrun  ok =', r.ok, ' id =', r.id)
  let last = -1
  for (let k = 0; k < 600; k++) {
    const st = win.got[win.got.length - 1]
    if (st && (st.status === 'done' || st.status === 'error' || st.status === 'cancelled')) break
    await wait(100)
  }
  const ratios = win.got.map((g) => g.ratio)
  const statuses = [...new Set(win.got.map((g) => g.status))]
  const inRange = ratios.every((v) => v >= 0 && v <= 1)
  const increasing = ratios.every((v, idx) => idx === 0 || v >= ratios[idx - 1] - 1e-9)
  const final = win.got[win.got.length - 1]
  console.log('events', win.got.length, ' statuses', statuses.join(','))
  console.log('ratios in 0..1 =', inRange, ' monotonic =', increasing, ' first', ratios[0], ' max', Math.max(...ratios))
  console.log('final', final.status, 'ratio', final.ratio, 'message', String(final.message).slice(0, 60))
  const grew = existsSync(out) ? statSync(out).size : -1
  console.log('output bytes', grew)
}

// --- test 2: cancel mid-encode ---------------------------------------------
{
  const { handlers, win } = loadHandlers()
  const out = path.join(work, 'h-cancelled.mp4')
  fs.rmSync(out, { force: true })
  const r = await handlers['export:start']({}, plan(out, 40))
  await wait(500)
  const seenMid = win.got.length
  const ok = handlers['export:cancel']({}, r.id)
  for (let k = 0; k < 200; k++) {
    const st = win.got[win.got.length - 1]
    if (st && (st.status === 'cancelled' || st.status === 'error' || st.status === 'done')) break
    await wait(100)
  }
  const final = win.got[win.got.length - 1]
  console.log('\ncancel returned', ok, ' progress events before cancel', seenMid)
  console.log('final status', final.status, 'ratio', final.ratio, 'message', final.message)
  console.log('partial output still on disk =', existsSync(out))
  const again = handlers['export:cancel']({}, r.id)
  console.log('cancel of a finished job asks again ->', again)
  const unknown = handlers['export:cancel']({}, 'job-nope')
  console.log('cancel of an unknown job ->', unknown)
}

console.log('\nDONE')
