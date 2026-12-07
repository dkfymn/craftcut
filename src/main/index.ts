import { app, BrowserWindow, ipcMain, dialog, protocol, net, Menu, shell } from 'electron'
import { execFile, spawn, ChildProcessWithoutNullStreams } from 'child_process'
import { Readable } from 'stream'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { pathToFileURL } from 'url'
import ffmpegStaticPath from 'ffmpeg-static'
import ffprobeStaticPath from 'ffprobe-static'
import { buildFfmpegArgs, type ExportPlan } from './ffmpeg-args'

// ---------------------------------------------------------------------------
// argv
// ---------------------------------------------------------------------------
function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name)
  if (i === -1) return undefined
  const v = process.argv[i + 1]
  return v && !v.startsWith('--') ? v : undefined
}
const SHOT_FILE = argValue('--screenshot')
const IS_DEV = !!process.env.ELECTRON_RENDERER_URL
const ROOT = path.join(__dirname, '../..')

if (SHOT_FILE) app.disableHardwareAcceleration()
if (process.getuid && process.getuid() === 0) app.commandLine.appendSwitch('no-sandbox')

protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true } }
])

// ---------------------------------------------------------------------------
// settings
// ---------------------------------------------------------------------------
export interface AppSettings {
  ffmpegMode: 'bundled' | 'system'
  systemFfmpegPath: string
  systemFfprobePath: string
}

const SETTINGS_DEFAULTS: AppSettings = {
  ffmpegMode: 'bundled',
  systemFfmpegPath: '/usr/bin/ffmpeg',
  systemFfprobePath: '/usr/bin/ffprobe'
}

let cachedSettings: AppSettings | null = null

function settingsFile(): string {
  return path.join(app.getPath('userData'), 'settings.json')
}

function readSettings(): AppSettings {
  if (cachedSettings) return cachedSettings
  try {
    cachedSettings = {
      ...SETTINGS_DEFAULTS,
      ...(JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) as Partial<AppSettings>)
    }
  } catch {
    cachedSettings = { ...SETTINGS_DEFAULTS }
  }
  return cachedSettings
}

function writeSettings(next: AppSettings): AppSettings {
  cachedSettings = { ...SETTINGS_DEFAULTS, ...next }
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true })
    fs.writeFileSync(settingsFile(), JSON.stringify(cachedSettings, null, 2), 'utf8')
  } catch {
    /* settings are a convenience: a read-only profile keeps the in-memory copy */
  }
  return cachedSettings
}

// ---------------------------------------------------------------------------
// ffmpeg / ffprobe resolution
// ---------------------------------------------------------------------------
function bundledTool(tool: 'ffmpeg' | 'ffprobe'): string {
  const name = process.platform === 'win32' ? `${tool}.exe` : tool
  const candidates: string[] = []
  if (process.resourcesPath) candidates.push(path.join(process.resourcesPath, tool, name))
  if (ffmpegStaticPath && tool === 'ffmpeg') candidates.push(String(ffmpegStaticPath))
  if (tool === 'ffprobe') {
    const p = typeof ffprobeStaticPath === 'string' ? ffprobeStaticPath : (ffprobeStaticPath as { path?: string })?.path
    if (p) candidates.push(p)
  }
  candidates.push(path.join(ROOT, 'node_modules', `${tool}-static`, ...(tool === 'ffmpeg' ? ['ffmpeg'] : ['bin', 'linux', 'x64', 'ffprobe'])))
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c
    } catch {
      /* unreadable path: try the next */
    }
  }
  return tool
}

function systemTool(tool: 'ffmpeg' | 'ffprobe'): string {
  const settings = readSettings()
  return tool === 'ffmpeg' ? settings.systemFfmpegPath : settings.systemFfprobePath
}

function resolveToolChain(tool: 'ffmpeg' | 'ffprobe'): string[] {
  const settings = readSettings()
  const order = settings.ffmpegMode === 'system' ? ['system', 'bundled', 'path'] : ['bundled', 'system', 'path']
  return order.map((kind) => (kind === 'system' ? systemTool(tool) : kind === 'bundled' ? bundledTool(tool) : tool))
}

// ---------------------------------------------------------------------------
// media:// protocol  (range-capable, so <video> can seek)
// ---------------------------------------------------------------------------
function decodeMediaUrl(url: string): string {
  const raw = url.slice('media://'.length)
  const slash = raw.indexOf('/')
  const encoded = slash === -1 ? raw : raw.slice(slash + 1)
  return decodeURIComponent(encoded)
}

function registerMediaProtocol(): void {
  protocol.handle('media', async (request) => {
    const file = decodeMediaUrl(request.url)
    let stat: fs.Stats
    try {
      stat = await fs.promises.stat(file)
    } catch {
      return new Response('not found', { status: 404 })
    }
    if (!stat.isFile()) return new Response('not a file', { status: 404 })

    const type = mimeFor(file)
    const range = request.headers.get('Range')
    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range)
      const start = m && m[1] ? parseInt(m[1], 10) : 0
      const end = m && m[2] ? parseInt(m[2], 10) : stat.size - 1
      const safeEnd = Math.min(end, stat.size - 1)
      if (start > safeEnd) {
        return new Response('range not satisfiable', { status: 416, headers: { 'Content-Range': `bytes */${stat.size}` } })
      }
      const stream = Readable.toWeb(fs.createReadStream(file, { start, end: safeEnd })) as ReadableStream
      return new Response(stream, {
        status: 206,
        headers: {
          'Content-Type': type,
          'Content-Length': String(safeEnd - start + 1),
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${safeEnd}/${stat.size}`
        }
      })
    }

    const stream = Readable.toWeb(fs.createReadStream(file)) as ReadableStream
    return new Response(stream, {
      status: 200,
      headers: { 'Content-Type': type, 'Content-Length': String(stat.size), 'Accept-Ranges': 'bytes' }
    })
  })
}

function mimeFor(file: string): string {
  switch (path.extname(file).toLowerCase()) {
    case '.mp4':
    case '.m4v':
      return 'video/mp4'
    case '.mov':
      return 'video/quicktime'
    case '.webm':
      return 'video/webm'
    case '.mkv':
      return 'video/x-matroska'
    case '.ogv':
      return 'video/ogg'
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.gif':
      return 'image/gif'
    case '.webp':
      return 'image/webp'
    case '.bmp':
      return 'image/bmp'
    case '.mp3':
      return 'audio/mpeg'
    case '.wav':
      return 'audio/wav'
    case '.aac':
      return 'audio/aac'
    case '.ogg':
    case '.oga':
      return 'audio/ogg'
    case '.flac':
      return 'audio/flac'
    default:
      return 'application/octet-stream'
  }
}

// ---------------------------------------------------------------------------
// window
// ---------------------------------------------------------------------------
let win: BrowserWindow | null = null

interface SavedWindowState {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

function windowStateFile(): string {
  return path.join(app.getPath('userData'), 'window-state.json')
}

function readWindowState(): SavedWindowState | null {
  try {
    const raw = JSON.parse(fs.readFileSync(windowStateFile(), 'utf8')) as Partial<SavedWindowState>
    if (!raw || typeof raw.width !== 'number' || typeof raw.height !== 'number') return null
    return {
      x: typeof raw.x === 'number' ? raw.x : undefined,
      y: typeof raw.y === 'number' ? raw.y : undefined,
      width: Math.max(1100, Math.round(raw.width)),
      height: Math.max(700, Math.round(raw.height)),
      maximized: !!raw.maximized
    }
  } catch {
    return null
  }
}

function writeWindowState(w: BrowserWindow): void {
  try {
    // getNormalBounds() ignores the maximised/fullscreen state, so we always
    // remember the size a user would call "restored".
    const b = w.getNormalBounds()
    const state: SavedWindowState = {
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      maximized: w.isMaximized()
    }
    fs.mkdirSync(path.dirname(windowStateFile()), { recursive: true })
    fs.writeFileSync(windowStateFile(), JSON.stringify(state, null, 2), 'utf8')
  } catch {
    /* window state is a nicety */
  }
}

function createWindow(): BrowserWindow {
  const shot = !!SHOT_FILE
  const saved = shot ? null : readWindowState()
  const w = new BrowserWindow({
    width: saved?.width ?? 1600,
    height: saved?.height ?? 980,
    ...(saved?.x !== undefined && saved?.y !== undefined ? { x: saved.x, y: saved.y } : {}),
    minWidth: 1100,
    minHeight: 700,
    resizable: true,
    maximizable: true,
    fullscreenable: false,
    kiosk: false,
    alwaysOnTop: false,
    backgroundColor: '#0B0D10',
    show: false,
    title: 'CraftCut',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      webSecurity: true
    }
  })

  w.webContents.setBackgroundThrottling(false)
  Menu.setApplicationMenu(null)

  // Restore the maximised state exactly once, after the frame is ready.
  w.once('ready-to-show', () => {
    if (shot) {
      w.showInactive()
      return
    }
    if (saved?.maximized) w.maximize()
    w.show()
    w.focus()
  })

  if (SHOT_FILE) {
    w.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const image = await w.webContents.capturePage()
          fs.mkdirSync(path.dirname(path.resolve(SHOT_FILE)), { recursive: true })
          fs.writeFileSync(path.resolve(SHOT_FILE), image.toPNG())
        } catch (err) {
          process.stderr.write(`screenshot failed: ${String(err)}\n`)
        } finally {
          app.quit()
        }
      }, 2200)
    })
    setTimeout(() => app.quit(), 25000).unref()
  }

  // Persist bounds on real user actions only: never touch the window from
  // blur/focus/resize, which is what made Cinnamon `Ctrl+Alt+Down` (workspace
  // switch) hide the window and leave it unrecoverable.
  let saveTimer: NodeJS.Timeout | null = null
  const scheduleSave = (): void => {
    if (shot) return
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      if (w.isDestroyed()) return
      writeWindowState(w)
    }, 400)
  }
  w.on('resize', scheduleSave)
  w.on('move', scheduleSave)
  w.on('maximize', scheduleSave)
  w.on('unmaximize', scheduleSave)
  w.on('close', () => {
    if (saveTimer) clearTimeout(saveTimer)
    if (!w.isDestroyed()) writeWindowState(w)
  })

  if (IS_DEV) {
    w.loadURL(process.env.ELECTRON_RENDERER_URL as string)
  } else {
    w.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return w
}

app.whenReady().then(() => {
  registerMediaProtocol()
  win = createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) win = createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// ---------------------------------------------------------------------------
// project / files
// ---------------------------------------------------------------------------
ipcMain.handle('project:save', async (_e, json: string, existingPath: string | null, saveAs = false) => {
  let target = saveAs ? null : existingPath
  if (!target) {
    const r = await dialog.showSaveDialog(win!, {
      title: 'Save CraftCut project',
      defaultPath: existingPath ?? path.join(app.getPath('documents'), 'project.craftcut.json'),
      filters: [{ name: 'CraftCut project', extensions: ['json'] }]
    })
    if (r.canceled || !r.filePath) return { ok: false as const }
    target = r.filePath
  }
  try {
    await fs.promises.writeFile(target, json, 'utf8')
    return { ok: true as const, path: target }
  } catch (err) {
    return { ok: false as const, error: String(err) }
  }
})

ipcMain.handle('project:open', async () => {
  const r = await dialog.showOpenDialog(win!, {
    title: 'Open CraftCut project',
    properties: ['openFile'],
    filters: [{ name: 'CraftCut project', extensions: ['json'] }]
  })
  if (r.canceled || !r.filePaths[0]) return null
  try {
    return { path: r.filePaths[0], json: await fs.promises.readFile(r.filePaths[0], 'utf8') }
  } catch {
    return null
  }
})

ipcMain.handle('media:pickFiles', async () => {
  const r = await dialog.showOpenDialog(win!, {
    title: 'Import media',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Media', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v', 'ogv', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'mp3', 'wav', 'aac', 'ogg', 'flac'] },
      { name: 'All files', extensions: ['*'] }
    ]
  })
  return r.canceled ? [] : r.filePaths
})

ipcMain.handle('media:pickOutput', async (_e, suggested: string) => {
  const r = await dialog.showSaveDialog(win!, {
    title: 'Export MP4',
    defaultPath: suggested,
    filters: [{ name: 'MP4 video', extensions: ['mp4'] }]
  })
  return r.canceled ? null : r.filePath
})

ipcMain.handle('shell:openPath', async (_e, target: string) => {
  try {
    const stat = await fs.promises.stat(target)
    if (stat.isDirectory()) {
      await shell.openPath(target)
    } else {
      shell.showItemInFolder(target)
    }
    return true
  } catch {
    return false
  }
})

// ---------------------------------------------------------------------------
// probe + thumbnails + waveform
// ---------------------------------------------------------------------------
export interface ProbeResult {
  ok: boolean
  error?: string
  duration: number
  width: number
  height: number
  hasVideo: boolean
  hasAudio: boolean
}

function runCapture(cmd: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 32 * 1024 * 1024, timeout: timeoutMs }, (err, stdout) => {
      if (err) reject(err)
      else resolve(stdout)
    })
  })
}

function runCaptureBuffer(cmd: string, args: string[], timeoutMs: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { encoding: 'buffer', maxBuffer: 128 * 1024 * 1024, timeout: timeoutMs }, (err, stdout) => {
      if (err) reject(err)
      else resolve(stdout as unknown as Buffer)
    })
  })
}

ipcMain.handle('media:probe', async (_e, file: string): Promise<ProbeResult> => {
  const failure: ProbeResult = { ok: false, duration: 0, width: 0, height: 0, hasVideo: false, hasAudio: false }
  let lastError = 'ffprobe unavailable'
  for (const cmd of resolveToolChain('ffprobe')) {
    try {
      const out = await runCapture(cmd, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], 20000)
      const data = JSON.parse(out)
      const streams: Array<Record<string, unknown>> = data.streams ?? []
      const v = streams.find((s) => s.codec_type === 'video')
      const a = streams.find((s) => s.codec_type === 'audio')
      const dur = parseFloat(String(data.format?.duration ?? v?.duration ?? a?.duration ?? '0')) || 0
      return {
        ok: true,
        duration: dur,
        width: Number(v?.width ?? 0) || 0,
        height: Number(v?.height ?? 0) || 0,
        hasVideo: !!v,
        hasAudio: !!a
      }
    } catch (err) {
      lastError = String(err)
    }
  }
  return { ...failure, error: lastError }
})

const thumbDir = (): string => path.join(app.getPath('userData'), 'thumbs')

ipcMain.handle('media:thumbnail', async (_e, file: string, at: number): Promise<string | null> => {
  const out = path.join(thumbDir(), `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`)
  for (const cmd of resolveToolChain('ffmpeg')) {
    try {
      fs.mkdirSync(thumbDir(), { recursive: true })
      await runCapture(
        cmd,
        ['-y', '-v', 'error', '-ss', String(Math.max(0, at)), '-i', file, '-frames:v', '1', '-vf', 'scale=160:90:force_original_aspect_ratio=decrease,pad=160:90:(ow-iw)/2:(oh-ih)/2:color=#12151c', '-q:v', '4', out],
        20000
      )
      if (fs.existsSync(out)) return pathToFileURL(out).toString()
    } catch {
      /* try the next candidate */
    }
  }
  return null
})

ipcMain.handle('media:waveform', async (_e, file: string, buckets: number): Promise<number[]> => {
  const count = Math.max(8, Math.min(2048, Math.round(buckets)))
  for (const cmd of resolveToolChain('ffmpeg')) {
    try {
      const buf = await runCaptureBuffer(
        cmd,
        ['-v', 'error', '-i', file, '-ac', '1', '-ar', '8000', '-t', '600', '-f', 's16le', '-'],
        30000
      )
      if (!buf.length) continue
      const samples = Math.floor(buf.length / 2)
      const step = Math.max(1, Math.floor(samples / count))
      const peaks: number[] = []
      for (let b = 0; b < count; b++) {
        let peak = 0
        const from = b * step
        const to = Math.min(samples, from + step)
        for (let i = from; i < to; i++) {
          const v = Math.abs(buf.readInt16LE(i * 2)) / 32768
          if (v > peak) peak = v
        }
        peaks.push(Math.round(peak * 1000) / 1000)
      }
      return peaks
    } catch {
      /* try the next candidate */
    }
  }
  return []
})

// ---------------------------------------------------------------------------
// settings ipc
// ---------------------------------------------------------------------------
ipcMain.handle('settings:get', () => readSettings())
ipcMain.handle('settings:set', (_e, next: AppSettings) => writeSettings(next))

ipcMain.handle('ffmpeg:status', async () => {
  const settings = readSettings()
  let lastError = 'ffmpeg not found'
  for (const cmd of resolveToolChain('ffmpeg')) {
    try {
      const out = await runCapture(cmd, ['-version'], 8000)
      const version = /ffmpeg version (\S+)/.exec(out)?.[1] ?? 'unknown'
      return { ok: true, mode: settings.ffmpegMode, path: cmd, version }
    } catch (err) {
      lastError = String(err)
    }
  }
  return { ok: false, mode: settings.ffmpegMode, path: '', version: '', error: lastError }
})

// ---------------------------------------------------------------------------
// export
// ---------------------------------------------------------------------------
interface Job {
  proc: ChildProcessWithoutNullStreams | null
  cancelled: boolean
}

const jobs = new Map<string, Job>()

ipcMain.handle('export:start', async (_e, plan: ExportPlan) => {
  const id = `job-${Date.now().toString(36)}`
  const job: Job = { proc: null, cancelled: false }
  jobs.set(id, job)

  const durationS = Math.max(0.04, plan.durationMs / 1000)
  const emit = (ratio: number, status: string, message?: string): void => {
    win?.webContents.send('export:progress', { id, ratio: Math.max(0, Math.min(1, ratio)), status, message })
  }

  let ffmpegCandidate = ''
  for (const cmd of resolveToolChain('ffmpeg')) {
    try {
      await runCapture(cmd, ['-version'], 8000)
      ffmpegCandidate = cmd
      break
    } catch {
      /* next */
    }
  }
  if (!ffmpegCandidate) {
    jobs.delete(id)
    emit(0, 'error', 'ffmpeg not found')
    return { ok: false, error: 'ffmpeg not found' }
  }

  const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'craftcut-export-'))
  const overlayFiles: string[] = []
  try {
    for (let i = 0; i < plan.overlays.length; i++) {
      const p = path.join(tmp, `overlay-${i}.png`)
      await fs.promises.writeFile(p, Buffer.from(plan.overlays[i].png.replace(/^data:image\/png;base64,/, ''), 'base64'))
      overlayFiles.push(p)
    }
  } catch (err) {
    jobs.delete(id)
    emit(0, 'error', String(err))
    return { ok: false, error: String(err) }
  }

  const args = buildFfmpegArgs(plan, overlayFiles)
  fs.writeFileSync(path.join(tmp, 'args.json'), JSON.stringify(args, null, 2))

  const proc = spawn(ffmpegCandidate, args, { stdio: ['ignore', 'pipe', 'pipe'] }) as unknown as ChildProcessWithoutNullStreams
  job.proc = proc
  emit(0, 'running')

  let stderr = ''
  let pending = ''
  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', (chunk: string) => {
    pending += chunk
    const lines = pending.split('\n')
    pending = lines.pop() ?? ''
    for (const line of lines) {
      const [key, value] = line.split('=')
      if (key === 'out_time_us' || key === 'out_time_ms') {
        const us = Number(value)
        if (Number.isFinite(us)) emit(us / 1e6 / durationS, 'running')
      }
    }
  })
  proc.stderr.setEncoding('utf8')
  proc.stderr.on('data', (chunk: string) => {
    stderr = (stderr + chunk).slice(-8000)
  })

  proc.on('error', (err) => {
    jobs.delete(id)
    emit(0, 'error', String(err))
  })

  proc.on('close', (code) => {
    jobs.delete(id)
    fs.promises.rm(tmp, { recursive: true, force: true }).catch(() => undefined)
    if (job.cancelled) {
      emit(0, 'cancelled', 'Export cancelled')
      void fs.promises.rm(plan.output, { force: true }).catch(() => undefined)
      return
    }
    if (code === 0) emit(1, 'done', plan.output)
    else emit(0, 'error', stderr.split('\n').filter(Boolean).slice(-4).join('\n') || `ffmpeg exited ${code}`)
  })

  return { ok: true, id }
})

ipcMain.handle('export:cancel', (_e, id: string) => {
  const job = jobs.get(id)
  if (!job || !job.proc) return false
  job.cancelled = true
  try {
    job.proc.kill('SIGKILL')
  } catch {
    return false
  }
  return true
})

process.on('unhandledRejection', (reason) => {
  process.stderr.write(`unhandled rejection: ${String(reason)}\n`)
})
