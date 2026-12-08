import { useCallback, useEffect, useRef, useState } from 'react'
import TopBar from './components/TopBar'
import AssetBrowser from './components/AssetBrowser'
import Player from './components/Player'
import Inspector from './components/Inspector'
import Timeline from './components/Timeline'
import ExportDialog, { type ExportPhase } from './components/ExportDialog'
import SettingsDialog from './components/SettingsDialog'
import ShortcutsDialog from './components/ShortcutsDialog'
import { useStudio, durationMs } from './store'
import { importPaths } from './lib/import'
import { ratioOf } from './types'
import { timecode } from './lib/format'
import type { AppSettings, FfmpegStatus } from '../../preload/index'
import { cn } from './lib/utils'

const HEADER_H = 48
const FOOTER_H = 24
const MIN_TIMELINE = 240

export default function App(): React.ReactNode {
  const project = useStudio((s) => s.project)
  const past = useStudio((s) => s.past)
  const future = useStudio((s) => s.future)
  const dirty = useStudio((s) => s.dirty)
  const projectPath = useStudio((s) => s.projectPath)
  const newProject = useStudio((s) => s.newProject)
  const load = useStudio((s) => s.load)
  const undo = useStudio((s) => s.undo)
  const redo = useStudio((s) => s.redo)
  const setPlayhead = useStudio((s) => s.setPlayhead)
  const playheadMs = useStudio((s) => s.playheadMs)
  const splitClip = useStudio((s) => s.splitClip)
  const duplicate = useStudio((s) => s.duplicate)
  const removeClip = useStudio((s) => s.removeClip)
  const addTextPreset = useStudio((s) => s.addTextPreset)
  const setProject = useStudio((s) => s.setProject)
  const setZoom = useStudio((s) => s.setZoom)
  const markSaved = useStudio((s) => s.markSaved)
  const copyClip = useStudio((s) => s.copyClip)
  const cutClip = useStudio((s) => s.cutClip)
  const pasteClip = useStudio((s) => s.pasteClip)
  const setRangeIn = useStudio((s) => s.setRangeIn)
  const setRangeOut = useStudio((s) => s.setRangeOut)
  const clearRange = useStudio((s) => s.clearRange)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const [status, setStatus] = useState('Ready')
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [ffmpeg, setFfmpeg] = useState<FfmpegStatus | null>(null)
  const [showExport, setShowExport] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [, setExportPhase] = useState<ExportPhase>('idle')

  // layout sizes
  const [leftW, setLeftW] = useState(280)
  const [rightW, setRightW] = useState(280)
  const [workspacePct, setWorkspacePct] = useState(56)
  const [drag, setDrag] = useState<null | 'left' | 'right' | 'v'>(null)

  const refreshFfmpeg = useCallback(() => {
    void window.craftcut.ffmpegStatus().then(setFfmpeg)
  }, [])

  useEffect(() => {
    void window.craftcut.getSettings().then(setSettings)
    refreshFfmpeg()
  }, [refreshFfmpeg])

  useEffect(() => {
    if (!drag) return
    const onMove = (e: MouseEvent): void => {
      if (drag === 'left') setLeftW(Math.max(220, Math.min(520, e.clientX)))
      else if (drag === 'right') setRightW(Math.max(240, Math.min(560, window.innerWidth - e.clientX)))
      else {
        const content = window.innerHeight - HEADER_H - FOOTER_H
        const px = e.clientY - HEADER_H
        const minPct = (240 / content) * 100
        const maxPct = ((content - MIN_TIMELINE) / content) * 100
        setWorkspacePct(Math.max(minPct, Math.min(maxPct, (px / content) * 100)))
      }
    }
    const onUp = (): void => setDrag(null)
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    document.body.style.cursor = drag === 'v' ? 'row-resize' : 'col-resize'
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.style.cursor = ''
    }
  }, [drag])

  const onSave = useCallback(
    async (saveAs = false) => {
      const res = await window.craftcut.saveProject(useStudio.getState().serialize(), projectPath, saveAs)
      if (res.ok) {
        markSaved(res.path)
        setStatus(`Saved ${res.path}`)
      } else {
        setStatus(`Save failed: ${res.error ?? 'cancelled'}`)
      }
    },
    [projectPath, markSaved]
  )

  const onOpen = useCallback(async () => {
    const res = await window.craftcut.openProject()
    if (!res) {
      setStatus('Open cancelled')
      return
    }
    try {
      if (load(JSON.parse(res.json))) {
        markSaved(res.path)
        setStatus(`Opened ${res.path}`)
      } else {
        setStatus('Unsupported project file')
      }
    } catch (err) {
      setStatus(`Could not open: ${(err as Error).message}`)
    }
  }, [load, markSaved])

  const openImport = useCallback(async () => {
    try {
      const paths = await window.craftcut.pickFiles()
      if (paths.length === 0) {
        setStatus('Import cancelled')
        return
      }
      await importPaths(paths, setStatus)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Import failed')
    }
  }, [])

  const saveRef = useRef(onSave)
  saveRef.current = onSave
  const openRef = useRef(onOpen)
  openRef.current = onOpen
  const importRef = useRef(openImport)
  importRef.current = openImport

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null
      const tag = target?.tagName ?? ''
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable === true
      const meta = e.ctrlKey || e.metaKey
      const s = useStudio.getState()

      if (meta && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void saveRef.current(e.shiftKey)
        return
      }
      if (meta && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        void openRef.current()
        return
      }
      if (meta && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        newProject()
        setStatus('New project')
        return
      }
      if (meta && e.key.toLowerCase() === 'e') {
        e.preventDefault()
        setShowExport(true)
        return
      }
      if (typing) return

      if (meta && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (meta && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
      } else if (meta && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        if (s.selection) splitClip(s.selection, s.playheadMs)
      } else if (meta && e.key.toLowerCase() === 'c') {
        e.preventDefault()
        if (s.selection && copyClip(s.selection)) setStatus('Copied clip')
      } else if (meta && e.key.toLowerCase() === 'x') {
        e.preventDefault()
        if (s.selection && cutClip(s.selection)) setStatus('Cut clip')
      } else if (meta && e.key.toLowerCase() === 'v') {
        e.preventDefault()
        if (pasteClip(s.playheadMs)) setStatus('Pasted clip')
        else setStatus('Clipboard is empty')
      } else if (meta && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        if (s.selection) duplicate(s.selection)
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (s.selection) {
          e.preventDefault()
          removeClip(s.selection)
          setStatus('Clip deleted')
        }
      } else if (e.key === ' ') {
        e.preventDefault()
        setPlaying((v) => !v)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setPlayhead(s.playheadMs - 1000 / s.project.fps)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        setPlayhead(s.playheadMs + 1000 / s.project.fps)
      } else if (e.key === 'Home') {
        e.preventDefault()
        setPlayhead(0)
      } else if (e.key === 'End') {
        e.preventDefault()
        setPlayhead(durationMs(s.clips))
      } else if (e.key.toLowerCase() === 'i' && !meta) {
        e.preventDefault()
        setRangeIn(s.playheadMs)
        setStatus(`In point set at ${timecode(s.playheadMs, s.project.fps)}`)
      } else if (e.key.toLowerCase() === 'o' && !meta) {
        e.preventDefault()
        setRangeOut(s.playheadMs)
        setStatus(`Out point set at ${timecode(s.playheadMs, s.project.fps)}`)
      } else if (e.shiftKey && e.key.toLowerCase() === 'x' && !meta) {
        e.preventDefault()
        clearRange()
        setStatus('Cleared In/Out export range')
      } else if (e.key === '?') {
        e.preventDefault()
        setShowShortcuts((v) => !v)
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault()
        addTextPreset('default')
        setStatus('Text clip added')
      } else if (e.key.toLowerCase() === 'm') {
        setMuted((v) => !v)
      } else if (e.key === '+' || e.key === '=') {
        setZoom(s.zoom * 1.3)
      } else if (e.key === '-') {
        setZoom(s.zoom / 1.3)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo, newProject, setPlayhead, splitClip, duplicate, removeClip, addTextPreset, setZoom, copyClip, cutClip, pasteClip, setRangeIn, setRangeOut, clearRange])

  const r = ratioOf(project.ratio)

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-shell text-mist-100">
      <TopBar
        name={project.name}
        dirty={dirty}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        ffmpeg={ffmpeg}
        onRename={(name) => setProject({ name })}
        onNew={() => {
          newProject()
          setStatus('New project')
        }}
        onOpen={() => void onOpen()}
        onSave={() => void onSave(false)}
        onUndo={undo}
        onRedo={redo}
        onShortcuts={() => setShowShortcuts(true)}
        onSettings={() => {
          void window.craftcut.getSettings().then(setSettings)
          refreshFfmpeg()
          setShowSettings(true)
        }}
        onExport={() => setShowExport(true)}
      />

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0" style={{ height: `${workspacePct}%` }}>
          <div style={{ width: leftW }} className="min-h-0 shrink-0">
            <AssetBrowser onStatus={setStatus} onRequestImport={() => void openImport()} />
          </div>
          <div
            className={cn('cc-split-h', drag === 'left' && 'dragging')}
            onMouseDown={() => setDrag('left')}
          />

          <div className="flex min-w-0 flex-1 flex-col">
            <Player
              playing={playing}
              muted={muted}
              volume={volume}
              onTogglePlay={() => setPlaying((v) => !v)}
              onTime={setPlayhead}
              onEnded={() => setPlaying(false)}
              onVolume={setVolume}
              onToggleMute={() => setMuted((v) => !v)}
              onImport={() => void openImport()}
              canvasRef={canvasRef}
            />
          </div>

          <div
            className={cn('cc-split-h', drag === 'right' && 'dragging')}
            onMouseDown={() => setDrag('right')}
          />
          <div style={{ width: rightW }} className="min-h-0 shrink-0">
            <Inspector onStatus={setStatus} />
          </div>
        </div>

        <div
          className={cn('cc-split-v', drag === 'v' && 'dragging')}
          onMouseDown={() => setDrag('v')}
        />

        <div className="min-h-0 flex-1" style={{ minHeight: MIN_TIMELINE }}>
          <Timeline onStatus={setStatus} onImport={() => void openImport()} playing={playing} onSetPlaying={setPlaying} />
        </div>
      </div>

      <footer className="flex h-6 shrink-0 items-center justify-between border-t border-line bg-panel px-4 text-[12px] text-mist-500">
        <span className="truncate">{status}</span>
        <span className="tnum font-mono flex items-center gap-4">
          <span className="text-mist-300">{timecode(playheadMs, project.fps)}</span>
          <span>
            {r.short} · {r.width}×{r.height}
          </span>
          <span className={ffmpeg?.ok ? 'text-mist-500' : 'text-danger'}>
            {ffmpeg ? (ffmpeg.ok ? `FFmpeg ${ffmpeg.version}` : 'FFmpeg missing') : 'Checking'}
          </span>
        </span>
      </footer>

      {showExport ? (
        <ExportDialog
          muted={muted}
          onClose={() => setShowExport(false)}
          onStatus={setStatus}
          onPhase={setExportPhase}
        />
      ) : null}

      {showSettings && settings ? (
        <SettingsDialog
          value={settings}
          onClose={() => setShowSettings(false)}
          onSave={(next) => {
            void window.craftcut.setSettings(next).then((saved) => {
              setSettings(saved)
              refreshFfmpeg()
            })
            setShowSettings(false)
            setStatus('Settings saved')
          }}
        />
      ) : null}

      {showShortcuts ? <ShortcutsDialog onClose={() => setShowShortcuts(false)} /> : null}
    </div>
  )
}
