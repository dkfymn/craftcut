import { useEffect, useRef, useState } from 'react'
import {
  Copy,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  Magnet,
  Maximize,
  MousePointer2,
  Plus,
  Scissors,
  Trash2,
  Type,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
  Waves,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import { useStudio, durationMs, type Clip, type MediaItem, type TrackKind } from '../store'
import { clipEndMs } from '../types'
import { timecode } from '../lib/format'
import { fitRect, snapCandidates, snapMs, trimLeft, trimRight } from '../lib/edit'
import { Tip } from './ui'
import { cn } from '../lib/utils'

interface Props {
  onStatus: (s: string) => void
  onImport: () => void
}

interface TrackSpec {
  id: TrackKind
  label: string
  height: number
  accent: string
}

const TRACKS: TrackSpec[] = [
  { id: 'video', label: 'Video / Photo', height: 68, accent: 'var(--color-teal)' },
  { id: 'text', label: 'Text', height: 48, accent: 'var(--color-violet)' },
  { id: 'audio', label: 'Audio', height: 54, accent: 'var(--color-blue)' }
]

const RULER_H = 28
const HEADER_W = 164
const SNAP_PX = 8

type DragMode = 'seek' | 'move' | 'trimL' | 'trimR'
interface DragState {
  mode: DragMode
  id?: string
  track?: TrackKind
  grabMs?: number
  orig?: Clip
}

export default function Timeline({ onStatus, onImport }: Props): React.ReactNode {
  const clips = useStudio((s) => s.clips)
  const media = useStudio((s) => s.media)
  const playheadMs = useStudio((s) => s.playheadMs)
  const selection = useStudio((s) => s.selection)
  const setPlayhead = useStudio((s) => s.setPlayhead)
  const select = useStudio((s) => s.select)
  const updateClip = useStudio((s) => s.updateClip)
  const pushHistory = useStudio((s) => s.pushHistory)
  const pps = useStudio((s) => s.zoom)
  const setZoom = useStudio((s) => s.setZoom)
  const snap = useStudio((s) => s.snap)
  const toggleSnap = useStudio((s) => s.toggleSnap)
  const autoRipple = useStudio((s) => s.autoRipple)
  const toggleRipple = useStudio((s) => s.toggleRipple)
  const trackFlags = useStudio((s) => s.trackFlags)
  const toggleTrackFlag = useStudio((s) => s.toggleTrackFlag)
  const splitClip = useStudio((s) => s.splitClip)
  const duplicate = useStudio((s) => s.duplicate)
  const removeClip = useStudio((s) => s.removeClip)
  const addTextPreset = useStudio((s) => s.addTextPreset)

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const [viewportW, setViewportW] = useState(800)
  const [guideMs, setGuideMs] = useState<number | null>(null)
  const ppsRef = useRef(pps)
  ppsRef.current = pps
  const snapRef = useRef(snap)
  snapRef.current = snap
  const rippleRef = useRef(autoRipple)
  rippleRef.current = autoRipple
  const drag = useRef<DragState | null>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      if (r) setViewportW(r.width)
    })
    ro.observe(el)
    setViewportW(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const totalSec = Math.max(durationMs(clips) / 1000, 4)
  const contentPx = totalSec * pps
  const laneWidth = Math.max(viewportW, contentPx + 400)

  const timeAt = (clientX: number): number => {
    const el = contentRef.current
    if (!el) return 0
    const r = el.getBoundingClientRect()
    return Math.max(0, ((clientX - r.left) / ppsRef.current) * 1000)
  }

  const snapThresholdMs = () => (SNAP_PX / ppsRef.current) * 1000
  const applySnap = (valueMs: number, excludeId: string | null): { value: number; guide: number | null } => {
    if (!snapRef.current) return { value: valueMs, guide: null }
    const cands = snapCandidates(useStudio.getState().clips, excludeId, useStudio.getState().playheadMs)
    const v = snapMs(valueMs, cands, snapThresholdMs())
    return { value: v, guide: v !== valueMs ? v : null }
  }

  useEffect(() => {
    const move = (e: MouseEvent): void => {
      const d = drag.current
      if (!d) return
      const t = timeAt(e.clientX)
      if (d.mode === 'seek') {
        const s = applySnap(t, null)
        setPlayhead(s.value)
        setGuideMs(s.guide)
        return
      }
      if (!d.id || !d.orig) return
      if (d.mode === 'move') {
        const raw = Math.max(0, t - (d.grabMs ?? 0))
        const s = applySnap(raw, d.id)
        updateClip(d.id, { startMs: Math.round(s.value) }, false)
        setGuideMs(s.guide)
      } else if (d.mode === 'trimL') {
        const s = applySnap(t, d.id)
        const next = trimLeft(d.orig, s.value)
        updateClip(d.id, { startMs: next.startMs, durationMs: next.durationMs, trimStartMs: next.trimStartMs }, false)
        setGuideMs(s.guide)
      } else if (d.mode === 'trimR') {
        const s = applySnap(t, d.id)
        const next = trimRight(d.orig, s.value)
        updateClip(d.id, { durationMs: next.durationMs, trimEndMs: next.trimEndMs }, false)
        setGuideMs(s.guide)
      }
    }
    const up = (): void => {
      const d = drag.current
      drag.current = null
      setGuideMs(null)
      if (d && d.mode !== 'seek' && rippleRef.current) rippleAfterMove()
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    return () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
  }, [])

  function rippleAfterMove(): void {
    const s = useStudio.getState()
    const byTrack: Record<string, Clip[]> = { video: [], text: [], audio: [] }
    for (const c of s.clips) byTrack[c.track].push(c)
    for (const track of ['video', 'text', 'audio'] as TrackKind[]) {
      const list = byTrack[track].sort((a, b) => a.startMs - b.startMs)
      let cursor = 0
      for (const c of list) {
        if (c.startMs < cursor) {
          updateClip(c.id, { startMs: cursor }, false)
          cursor += c.durationMs
        } else {
          cursor = clipEndMs(c)
        }
      }
    }
  }

  const beginDrag = (d: DragState): void => {
    const clip = d.id ? useStudio.getState().clips.find((c) => c.id === d.id) : null
    if (clip && trackFlags[clip.track].locked) {
      onStatus('Track is locked')
      return
    }
    drag.current = { ...d, orig: clip ? { ...clip, transitionIn: { ...clip.transitionIn }, adjust: { ...clip.adjust } } : undefined }
    if (d.mode !== 'seek') {
      pushHistory()
      if (d.id) select(d.id)
    }
  }

  const zoomBy = (factor: number): void => setZoom(pps * factor)
  const fitToView = (): void => {
    const dur = Math.max(durationMs(clips) / 1000, 1)
    setZoom(Math.max(8, Math.min(400, (viewportW - 40) / dur)))
  }

  const stepSec = pps >= 140 ? 1 : pps >= 70 ? 2 : pps >= 34 ? 5 : pps >= 16 ? 10 : 30
  const tickCount = Math.ceil(laneWidth / (stepSec * pps))

  const playheadX = (playheadMs / 1000) * pps

  return (
    <div className="flex h-full min-h-0 flex-col bg-shell">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line bg-panel px-2">
        <Tip label="Select tool · V">
          <button className="cc-icon-btn active">
            <MousePointer2 size={15} />
          </button>
        </Tip>
        <ToolButton
          icon={<Scissors size={15} />}
          label="Split at playhead · Ctrl+B"
          disabled={!selection}
          onClick={() => {
            if (selection) {
              splitClip(selection, playheadMs)
              onStatus(`Split at ${timecode(playheadMs)}`)
            }
          }}
        />
        <ToolButton
          icon={<Trash2 size={15} />}
          label="Delete clip · Del"
          disabled={!selection}
          onClick={() => deleteSelected()}
        />
        <ToolButton
          icon={<Copy size={15} />}
          label="Duplicate clip · Ctrl+D"
          disabled={!selection}
          onClick={() => {
            if (selection) {
              duplicate(selection)
              onStatus('Clip duplicated')
            }
          }}
        />
        <div className="mx-1 h-5 w-px bg-line" />
        <ToolButton
          icon={<Type size={15} />}
          label="Add text · T"
          onClick={() => {
            addTextPreset('default')
            onStatus('Text clip added')
          }}
        />
        <ToolButton icon={<Upload size={15} />} label="Import media" onClick={onImport} />

        <div className="ml-auto flex items-center gap-1">
          <Tip label="Snap / Magnet">
            <button className={cn('cc-icon-btn', snap && 'active')} onClick={toggleSnap}>
              <Magnet size={15} />
            </button>
          </Tip>
          <Tip label="Auto-ripple after moves">
            <button className={cn('cc-icon-btn', autoRipple && 'active')} onClick={toggleRipple}>
              <Waves size={15} />
            </button>
          </Tip>
          <Tip label="Fit timeline to view">
            <button className="cc-icon-btn" onClick={fitToView}>
              <Maximize size={15} />
            </button>
          </Tip>
          <div className="mx-1 h-5 w-px bg-line" />
          <button className="cc-icon-btn" onClick={() => zoomBy(1 / 1.3)}>
            <ZoomOut size={15} />
          </button>
          <input
            type="range"
            className="w-[120px]"
            min={8}
            max={400}
            step={1}
            value={Math.round(pps)}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
          <button className="cc-icon-btn" onClick={() => zoomBy(1.3)}>
            <ZoomIn size={15} />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="shrink-0 border-r border-line bg-panel" style={{ width: HEADER_W }}>
          <div className="border-b border-line" style={{ height: RULER_H }} />
          {TRACKS.map((t) => (
            <TrackHeader key={t.id} track={t} />
          ))}
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden">
          <div ref={contentRef} style={{ width: laneWidth }} className="relative">
            <div
              className="relative border-b border-line bg-panel"
              style={{ height: RULER_H, cursor: 'ew-resize' }}
              onMouseDown={(e) => {
                if (e.button !== 0) return
                beginDrag({ mode: 'seek' })
                setPlayhead(timeAt(e.clientX))
              }}
            >
              {Array.from({ length: tickCount }).map((_, i) => {
                const sec = i * stepSec
                return (
                  <div
                    key={i}
                    className="absolute top-0 h-full border-l border-line"
                    style={{ left: sec * pps }}
                  >
                    <span className="tnum absolute left-1 top-0.5 text-[9px] text-mist-500">{sec}s</span>
                  </div>
                )
              })}
            </div>

            {TRACKS.map((t) => (
              <div
                key={t.id}
                className="relative border-b border-line bg-panel/40"
                style={{ height: t.height }}
                onMouseDown={(e) => {
                  if (e.button !== 0) return
                  select(null)
                  beginDrag({ mode: 'seek' })
                  setPlayhead(timeAt(e.clientX))
                }}
              >
                {clips
                  .filter((c) => c.track === t.id)
                  .map((c) => (
                    <ClipBlock
                      key={c.id}
                      clip={c}
                      pps={pps}
                      media={media}
                      selected={selection === c.id}
                      dim={!trackFlags[t.id].visible}
                      onBodyDown={(e) => {
                        e.stopPropagation()
                        beginDrag({ mode: 'move', id: c.id, track: c.track, grabMs: timeAt(e.clientX) - c.startMs })
                      }}
                      onTrimDown={(side, e) => {
                        e.stopPropagation()
                        beginDrag({ mode: side, id: c.id, track: c.track })
                      }}
                    />
                  ))}
              </div>
            ))}

            {guideMs != null ? (
              <div className="pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-accent-2/80" style={{ left: (guideMs / 1000) * pps }} />
            ) : null}

            <div className="pointer-events-none absolute top-0 bottom-0 z-20" style={{ left: playheadX }}>
              <div className="absolute -left-[3px] top-0 h-3 w-3 rotate-45 rounded-[2px] bg-accent-2 shadow" />
              <div className="absolute left-0 top-0 h-full w-[2px] bg-accent-2" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )

  function deleteSelected(): void {
    const id = useStudio.getState().selection
    if (!id) return
    const clip = useStudio.getState().clips.find((c) => c.id === id)
    if (!clip) return
    if (autoRipple) {
      pushHistory()
      removeClip(id)
      const gap = clip.durationMs
      for (const c of useStudio.getState().clips) {
        if (c.track === clip.track && c.startMs >= clip.startMs) {
          updateClip(c.id, { startMs: Math.max(0, c.startMs - gap) }, false)
        }
      }
    } else {
      removeClip(id)
    }
    onStatus('Clip deleted')
  }
}

function ToolButton({
  icon,
  label,
  onClick,
  disabled
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  disabled?: boolean
}): React.ReactNode {
  return (
    <Tip label={label}>
      <button className="cc-icon-btn" onClick={onClick} disabled={disabled}>
        {icon}
      </button>
    </Tip>
  )
}

function TrackHeader({ track }: { track: TrackSpec }): React.ReactNode {
  const flags = useStudio((s) => s.trackFlags[track.id])
  const toggle = useStudio((s) => s.toggleTrackFlag)
  const addTextPreset = useStudio((s) => s.addTextPreset)
  return (
    <div
      className="flex flex-col justify-center gap-1 border-b border-line px-2"
      style={{ height: track.height, borderLeft: `3px solid ${track.accent}` }}
    >
      <span className="text-[11px] font-medium text-mist-100">{track.label}</span>
      <div className="flex items-center gap-1">
        {track.id !== 'audio' ? (
          <Tip label={flags.visible ? 'Hide' : 'Show'}>
            <button className={cn('cc-icon-btn h-6 w-6', !flags.visible && 'active')} onClick={() => toggle(track.id, 'visible')}>
              {flags.visible ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
          </Tip>
        ) : null}
        {track.id !== 'text' ? (
          <Tip label={flags.muted ? 'Unmute' : 'Mute'}>
            <button className={cn('cc-icon-btn h-6 w-6', flags.muted && 'active')} onClick={() => toggle(track.id, 'muted')}>
              {flags.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            </button>
          </Tip>
        ) : (
          <Tip label="Add text clip">
            <button className="cc-icon-btn h-6 w-6" onClick={() => addTextPreset('default')}>
              <Plus size={13} />
            </button>
          </Tip>
        )}
        <Tip label={flags.locked ? 'Unlock' : 'Lock'}>
          <button className={cn('cc-icon-btn h-6 w-6', flags.locked && 'active')} onClick={() => toggle(track.id, 'locked')}>
            {flags.locked ? <Lock size={13} /> : <LockOpen size={13} />}
          </button>
        </Tip>
      </div>
    </div>
  )
}

function ClipBlock({
  clip,
  pps,
  media,
  selected,
  dim,
  onBodyDown,
  onTrimDown
}: {
  clip: Clip
  pps: number
  media: MediaItem[]
  selected: boolean
  dim: boolean
  onBodyDown: (e: React.MouseEvent) => void
  onTrimDown: (side: 'trimL' | 'trimR', e: React.MouseEvent) => void
}): React.ReactNode {
  const left = (clip.startMs / 1000) * pps
  const w = Math.max(10, (clip.durationMs / 1000) * pps)
  const item = clip.mediaId ? media.find((m) => m.id === clip.mediaId) ?? null : null
  const tone =
    clip.track === 'video'
      ? 'border-teal/60 bg-teal/20'
      : clip.track === 'text'
        ? 'border-violet/70 bg-violet/25'
        : 'border-blue/60 bg-blue/20'

  return (
    <div
      className={cn(
        'group absolute top-1 bottom-1 overflow-hidden rounded-md border select-none',
        tone,
        selected ? 'ring-2 ring-accent-2' : '',
        dim ? 'opacity-40' : ''
      )}
      style={{ left, width: w }}
      title={`${clip.name} · ${timecode(clip.startMs)} +${(clip.durationMs / 1000).toFixed(2)}s`}
      onMouseDown={onBodyDown}
    >
      {clip.track === 'video' ? <Filmstrip item={item} /> : null}
      {clip.track === 'audio' ? <Waveform item={item} color="#93c5fd" /> : null}

      {clip.track === 'audio' && clip.fadeInMs > 0 ? (
        <div className="pointer-events-none absolute left-0 top-0 h-full w-2 bg-gradient-to-r from-black/70 to-transparent" />
      ) : null}
      {clip.track === 'audio' && clip.fadeOutMs > 0 ? (
        <div className="pointer-events-none absolute right-0 top-0 h-full w-2 bg-gradient-to-l from-black/70 to-transparent" />
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1 px-1.5 pb-0.5">
        <span className="truncate text-[10px] font-medium text-mist-100 drop-shadow">
          {clip.track === 'text' ? clip.text.split('\n')[0] || 'Text' : clip.name}
        </span>
        <span className="tnum ml-auto shrink-0 rounded bg-black/60 px-1 text-[9px] text-mist-100">
          {(clip.durationMs / 1000).toFixed(1)}s
        </span>
      </div>

      {clip.muted && clip.track !== 'text' ? (
        <VolumeX size={11} className="absolute right-1 top-1 text-danger" />
      ) : null}

      <div
        className="absolute left-0 top-0 h-full w-1.5 cursor-col-resize bg-white/0 hover:bg-accent-2/70"
        onMouseDown={(e) => onTrimDown('trimL', e)}
      />
      <div
        className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize bg-white/0 hover:bg-accent-2/70"
        onMouseDown={(e) => onTrimDown('trimR', e)}
      />
    </div>
  )
}

function Filmstrip({ item }: { item: MediaItem | null }): React.ReactNode {
  const strip = item?.strip?.length ? item.strip : item?.thumb ? [item.thumb] : []
  if (strip.length === 0) return null
  return (
    <div
      className="pointer-events-none absolute inset-0 opacity-70"
      style={{
        backgroundImage: strip.map((s) => `url("${s}")`).join(','),
        backgroundSize: `${100 / strip.length}% 100%`,
        backgroundRepeat: 'repeat-x'
      }}
    />
  )
}

function Waveform({ item, color }: { item: MediaItem | null; color: string }): React.ReactNode {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const peaks = item?.peaks
  const wrapRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const cv = ref.current
    const wrap = wrapRef.current
    if (!cv || !wrap) return
    const draw = (): void => {
      const rect = wrap.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      cv.width = Math.max(1, Math.floor(rect.width * dpr))
      cv.height = Math.max(1, Math.floor(rect.height * dpr))
      const ctx = cv.getContext('2d')
      if (!ctx) return
      ctx.scale(dpr, dpr)
      ctx.clearRect(0, 0, rect.width, rect.height)
      ctx.fillStyle = color
      const data = peaks && peaks.length ? peaks : null
      const n = Math.max(1, Math.floor(rect.width / 2))
      const mid = rect.height / 2
      for (let i = 0; i < n; i++) {
        const v = data ? data[Math.floor((i / n) * data.length)] : 0.1
        const h = Math.max(1, v * rect.height * 0.86)
        ctx.fillRect(i * 2, mid - h / 2, 1.4, h)
      }
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [peaks, color])
  return (
    <div ref={wrapRef} className="pointer-events-none absolute inset-0">
      <canvas ref={ref} className="h-full w-full" />
    </div>
  )
}
