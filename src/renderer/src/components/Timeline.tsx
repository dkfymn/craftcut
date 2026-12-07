import { useEffect, useRef, useState } from 'react'
import {
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Lock,
  LockOpen,
  Magnet,
  Maximize,
  MousePointer2,
  Redo2,
  RotateCw,
  Scissors,
  Trash2,
  Type,
  Undo2,
  Volume2,
  VolumeX,
  Waves,
  ZoomIn,
  ZoomOut,
  ArrowLeftToLine,
  ArrowRightToLine
} from 'lucide-react'
import {
  useStudio,
  durationMs,
  getLaneFlags,
  type Clip,
  type DragAssetPayload,
  type MediaItem
} from '../store'
import { clipEndMs, laneKey, type LaneKind } from '../types'
import { timecode } from '../lib/format'
import { fitRect, snapCandidates, snapMs, trimLeft, trimRight } from '../lib/edit'
import { assignLayer, deriveLanes, maxVisualLayer, minAudioLayer, type LaneDescriptor } from '../lib/layers'
import { importFiles, insertMediaAt } from '../lib/import'
import { textPreset } from '../lib/presets'
import { Tip } from './ui'
import { cn } from '../lib/utils'

interface Props {
  onStatus: (s: string) => void
  onImport: () => void
}

const RULER_H = 28
const GUTTER_W = 52
const SNAP_PX = 8
const PHANTOM_H = 30

type DragMode = 'seek' | 'move' | 'trimL' | 'trimR'

interface DragState {
  mode: DragMode
  id?: string
  grabMs?: number
  orig?: Clip
}

interface Ghost {
  startMs: number
  durationMs: number
  layer: number
  label: string
  kind: LaneKind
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
  const laneFlags = useStudio((s) => s.laneFlags)
  const toggleLaneFlag = useStudio((s) => s.toggleLaneFlag)
  const splitClip = useStudio((s) => s.splitClip)
  const duplicate = useStudio((s) => s.duplicate)
  const removeClip = useStudio((s) => s.removeClip)
  const addTextPreset = useStudio((s) => s.addTextPreset)
  const undo = useStudio((s) => s.undo)
  const redo = useStudio((s) => s.redo)
  const past = useStudio((s) => s.past)
  const future = useStudio((s) => s.future)
  const dragAsset = useStudio((s) => s.dragAsset)
  const setDragAsset = useStudio((s) => s.setDragAsset)

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const rowRefs = useRef(new Map<string, HTMLDivElement>())
  const [viewportW, setViewportW] = useState(800)
  const [guideMs, setGuideMs] = useState<number | null>(null)
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const [osDrag, setOsDrag] = useState(false)
  const [promoteHint, setPromoteHint] = useState<'visual' | 'audio' | null>(null)

  const ppsRef = useRef(pps)
  ppsRef.current = pps
  const snapRef = useRef(snap)
  snapRef.current = snap
  const rippleRef = useRef(autoRipple)
  rippleRef.current = autoRipple
  const drag = useRef<DragState | null>(null)
  const ghostRef = useRef<Ghost | null>(null)
  ghostRef.current = ghost
  const rowsRef = useRef<Array<LaneDescriptor & { height: number; phantom?: boolean }>>([])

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

  const lanes = deriveLanes(clips)
  const hasOverlay = lanes.some((l) => l.kind === 'visual' && !l.isMain)
  const hasAudio = lanes.some((l) => l.kind === 'audio')
  const externalDragging = osDrag || dragAsset !== null
  const showPhantomVisual = externalDragging && !hasOverlay
  const showPhantomAudio = externalDragging && !hasAudio

  const rows: Array<LaneDescriptor & { height: number; phantom?: boolean }> = []
  if (showPhantomVisual) {
    rows.push({
      key: 'phantom:visual',
      kind: 'visual',
      layer: maxVisualLayer(clips) + 1,
      isMain: false,
      height: PHANTOM_H,
      phantom: true
    })
  }
  for (const l of lanes) rows.push({ ...l, height: l.isMain ? 72 : 46 })
  if (showPhantomAudio) {
    rows.push({
      key: 'phantom:audio',
      kind: 'audio',
      layer: minAudioLayer(clips) - 1,
      isMain: false,
      height: PHANTOM_H,
      phantom: true
    })
  }
  rowsRef.current = rows

  const timeAt = (clientX: number): number => {
    const el = contentRef.current
    if (!el) return 0
    const r = el.getBoundingClientRect()
    return Math.max(0, ((clientX - r.left) / ppsRef.current) * 1000)
  }

  const snapThresholdMs = (): number => (SNAP_PX / ppsRef.current) * 1000
  const applySnap = (valueMs: number, excludeId: string | null): { value: number; guide: number | null } => {
    if (!snapRef.current) return { value: valueMs, guide: null }
    const cands = snapCandidates(useStudio.getState().clips, excludeId, useStudio.getState().playheadMs)
    const v = snapMs(valueMs, cands, snapThresholdMs())
    return { value: v, guide: v !== valueMs ? v : null }
  }

  /** The lane whose row contains this viewport Y. */
  const laneAt = (clientY: number): (LaneDescriptor & { phantom?: boolean }) | null => {
    for (const row of rowsRef.current) {
      const el = rowRefs.current.get(row.key)
      if (!el) continue
      const r = el.getBoundingClientRect()
      if (clientY >= r.top && clientY <= r.bottom) return row
    }
    return null
  }

  const clipAt = (track: LaneKind, layer: number, atMs: number, excludeId?: string): Clip | null => {
    const isVis = track === 'visual'
    return (
      useStudio
        .getState()
        .clips.filter(
          (c) =>
            c.id !== excludeId &&
            (c.track !== 'audio') === isVis &&
            c.layer === layer &&
            atMs >= c.startMs &&
            atMs < clipEndMs(c)
        )
        .sort((a, b) => a.startMs - b.startMs)[0] ?? null
    )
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
      const lane = laneAt(e.clientY)
      const wantKind: LaneKind = d.orig.track === 'audio' ? 'audio' : 'visual'
      const compatible = lane && lane.kind === wantKind ? lane.layer : null

      if (d.mode === 'move') {
        const raw = Math.max(0, t - (d.grabMs ?? 0))
        const s = applySnap(raw, d.id)
        const state = useStudio.getState()
        const target = { ...d.orig, startMs: Math.round(s.value) }
        let preferred = compatible ?? d.orig.layer
        let hint: 'visual' | 'audio' | null = null
        const curRows = rowsRef.current
        const firstRowEl = curRows.length ? rowRefs.current.get(curRows[0].key) : null
        const lastRowEl = curRows.length ? rowRefs.current.get(curRows[curRows.length - 1].key) : null
        if (wantKind === 'visual' && firstRowEl && e.clientY < firstRowEl.getBoundingClientRect().top + 8) {
          preferred = maxVisualLayer(state.clips.filter((c) => c.id !== d.id)) + 1
          hint = 'visual'
        } else if (wantKind === 'audio' && lastRowEl && e.clientY > lastRowEl.getBoundingClientRect().bottom - 8) {
          preferred = minAudioLayer(state.clips.filter((c) => c.id !== d.id)) - 1
          hint = 'audio'
        }
        setPromoteHint(hint)
        const layer = assignLayer(state.clips, target, preferred)
        updateClip(d.id, { startMs: Math.round(s.value), layer }, false)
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
      setGhost(null)
      setPromoteHint(null)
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
    const groups = new Map<string, Clip[]>()
    for (const c of s.clips) {
      const k = laneKey(c.track, c.layer)
      const list = groups.get(k) ?? []
      list.push(c)
      groups.set(k, list)
    }
    for (const list of groups.values()) {
      list.sort((a, b) => a.startMs - b.startMs)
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
    if (clip) {
      const lf = getLaneFlags(useStudio.getState().laneFlags, laneKey(clip.track, clip.layer))
      if (lf.locked) {
        onStatus('Lane is locked')
        return
      }
    }
    drag.current = {
      ...d,
      orig: clip ? { ...clip, transitionIn: { ...clip.transitionIn }, adjust: { ...clip.adjust } } : undefined
    }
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
      <div className="flex h-10 shrink-0 items-center gap-0.5 border-b border-line bg-panel px-2">
        <Tip label="Select tool · V">
          <button className="cc-icon-btn active">
            <MousePointer2 size={15} />
          </button>
        </Tip>
        <ToolButton icon={<Undo2 size={15} />} label="Undo · Ctrl+Z" disabled={past.length === 0} onClick={undo} />
        <ToolButton icon={<Redo2 size={15} />} label="Redo · Ctrl+Shift+Z" disabled={future.length === 0} onClick={redo} />
        <div className="mx-1 h-5 w-px bg-line" />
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
          icon={<ArrowLeftToLine size={15} />}
          label="Trim start to playhead"
          disabled={!selection}
          onClick={() => trimSelectedTo('left')}
        />
        <ToolButton
          icon={<ArrowRightToLine size={15} />}
          label="Trim end to playhead"
          disabled={!selection}
          onClick={() => trimSelectedTo('right')}
        />
        <ToolButton icon={<Trash2 size={15} />} label="Delete clip · Del" disabled={!selection} onClick={() => deleteSelected()} />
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
            addTextPreset('default', playheadMs)
            onStatus('Text clip added')
          }}
        />
        <ToolButton icon={<FlipHorizontal2 size={15} />} label="Mirror selected clip" disabled={!selection} onClick={() => flipSelected()} />
        <ToolButton icon={<RotateCw size={15} />} label="Rotate selected clip 90°" disabled={!selection} onClick={() => rotateSelected()} />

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
          <button className="cc-icon-btn" onClick={() => zoomBy(1 / 1.3)} title="Zoom out">
            <ZoomOut size={15} />
          </button>
          <input
            type="range"
            className="w-[110px]"
            min={8}
            max={400}
            step={1}
            value={Math.round(pps)}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
          <button className="cc-icon-btn" onClick={() => zoomBy(1.3)} title="Zoom in">
            <ZoomIn size={15} />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Compact icon-only lane gutter */}
        <div className="shrink-0 border-r border-line bg-panel" style={{ width: GUTTER_W }}>
          <div className="border-b border-line" style={{ height: RULER_H }} />
          {rows.map((row) => (
            <LaneGutter
              key={row.key}
              lane={row}
              height={row.height}
              flags={getLaneFlags(laneFlags, laneKey(row.kind === 'audio' ? 'audio' : 'video', row.layer))}
              onToggle={(flag) => {
                if (row.phantom) return
                toggleLaneFlag(laneKey(row.kind === 'audio' ? 'audio' : 'video', row.layer), flag)
              }}
            />
          ))}
        </div>

        <div
          ref={scrollRef}
          data-dropzone="timeline"
          className={cn(
            'relative min-h-0 flex-1 overflow-auto transition-shadow',
            (osDrag || dragAsset !== null) && 'shadow-[inset_0_0_0_2px_rgba(34,211,238,0.55)]'
          )}
          onDragOver={(e) => {
            if (!hasFiles(e) && !hasAsset(e) && !dragAsset) return
            e.preventDefault()
            e.dataTransfer.dropEffect = 'copy'
            const t = Math.round(timeAt(e.clientX))
            const lane = laneAt(e.clientY)
            const payload = readAsset(e) ?? dragAsset
            if (payload) {
              const mediaItem = payload.kind === 'media' ? media.find((m) => m.id === payload.mediaId) : undefined
              const naturalKind: LaneKind = mediaItem?.kind === 'audio' ? 'audio' : 'visual'
              const targetKind: LaneKind = lane ? lane.kind : naturalKind
              const layer = lane ? lane.layer : targetKind === 'audio' ? -1 : payload.kind === 'text' ? 1 : 0
              const dur =
                payload.kind === 'media'
                  ? Math.max(1000, Math.round(((mediaItem?.duration ?? 3) * 1000)))
                  : 3000
              setGhost({
                startMs: t,
                durationMs: dur,
                layer,
                kind: targetKind,
                label: payload.kind === 'media' ? (mediaItem?.name ?? 'Media') : payload.kind === 'text' ? 'Text' : payload.kind === 'transition' ? 'Transition' : 'Filter'
              })
            } else if (hasFiles(e)) {
              setOsDrag(true)
              const targetKind: LaneKind = lane ? lane.kind : 'visual'
              const layer = lane ? lane.layer : 0
              setGhost({
                startMs: t,
                durationMs: 4000,
                layer,
                kind: targetKind,
                label: 'Drop to import'
              })
            }
          }}
          onDragEnter={(e) => {
            if (hasFiles(e)) {
              e.preventDefault()
              setOsDrag(true)
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setOsDrag(false)
              setGhost(null)
            }
          }}
          onDrop={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setOsDrag(false)
            setGhost(null)
            const t = Math.round(timeAt(e.clientX))
            const lane = laneAt(e.clientY)

            if (hasFiles(e)) {
              const files = Array.from(e.dataTransfer.files)
              void importFiles(files, onStatus, {
                startMs: t,
                layer: lane ? lane.layer : undefined
              })
              return
            }

            const payload = readAsset(e) ?? useStudio.getState().dragAsset
            setDragAsset(null)
            if (!payload) return
            const mediaItem = payload.kind === 'media' ? media.find((m) => m.id === payload.mediaId) : undefined
            const naturalLayer = mediaItem?.kind === 'audio' ? -1 : 0
            const targetLayer = lane ? lane.layer : naturalLayer
            if (payload.kind === 'media') {
              insertMediaAt(payload.mediaId, onStatus, { startMs: t, layer: targetLayer })
            } else if (payload.kind === 'text') {
              addTextPreset(payload.presetId, t, Math.max(1, targetLayer))
            } else if (payload.kind === 'transition') {
              const hit = clipAt('visual', targetLayer, t) ?? clipAt('visual', 0, t)
              if (hit) {
                useStudio.getState().applyTransition(hit.id, payload.transition)
                onStatus('Transition applied')
              } else {
                onStatus('Drop a transition onto a clip')
              }
            } else if (payload.kind === 'filter') {
              const hit = clipAt('visual', targetLayer, t) ?? clipAt('visual', 0, t)
              if (hit) {
                useStudio.getState().applyFilter(hit.id, payload.preset)
                onStatus('Filter applied')
              } else {
                onStatus('Drop a filter onto a clip')
              }
            }
          }}
        >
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
                  <div key={i} className="absolute top-0 h-full border-l border-line" style={{ left: sec * pps }}>
                    <span className="tnum absolute left-1 top-0.5 text-[9px] text-mist-500">{sec}s</span>
                  </div>
                )
              })}
            </div>

            {rows.map((row) => (
              <div
                key={row.key}
                ref={(el) => {
                  if (el) rowRefs.current.set(row.key, el)
                  else rowRefs.current.delete(row.key)
                }}
                data-lane={row.key}
                className={cn(
                  'relative border-b border-line bg-panel/40',
                  row.isMain && 'bg-panel/60',
                  row.phantom && 'border-dashed border-accent/40 bg-accent/5'
                )}
                style={{ height: row.height }}
                onMouseDown={(e) => {
                  if (e.button !== 0) return
                  select(null)
                  beginDrag({ mode: 'seek' })
                  setPlayhead(timeAt(e.clientX))
                }}
              >
                {row.phantom ? (
                  <div className="pointer-events-none flex h-full items-center gap-1.5 px-2 text-[10px] uppercase tracking-wide text-accent-2/70">
                    <span className="rounded border border-dashed border-accent/50 px-1.5 py-0.5">
                      {row.kind === 'visual' ? 'Overlay layer' : 'Audio layer'}
                    </span>
                  </div>
                ) : null}
                {clips
                  .filter(
                    (c) =>
                      (row.kind === 'audio' ? c.track === 'audio' : c.track !== 'audio') && c.layer === row.layer
                  )
                  .map((c) => (
                    <ClipBlock
                      key={c.id}
                      clip={c}
                      pps={pps}
                      media={media}
                      selected={selection === c.id}
                      dim={!getLaneFlags(laneFlags, laneKey(c.track, c.layer)).visible}
                      onBodyDown={(e) => {
                        e.stopPropagation()
                        beginDrag({ mode: 'move', id: c.id, grabMs: timeAt(e.clientX) - c.startMs })
                      }}
                      onTrimDown={(side, e) => {
                        e.stopPropagation()
                        beginDrag({ mode: side, id: c.id })
                      }}
                    />
                  ))}
              </div>
            ))}

            {promoteHint === 'visual' ? (
              <div
                className="pointer-events-none absolute left-2 z-20 rounded border border-dashed border-accent-2 bg-accent/20 px-2 py-0.5 text-[10px] font-medium text-accent-2"
                style={{ top: RULER_H + 2 }}
              >
                New overlay layer
              </div>
            ) : null}
            {promoteHint === 'audio' ? (
              <div
                className="pointer-events-none absolute bottom-1 left-2 z-20 rounded border border-dashed border-accent-2 bg-accent/20 px-2 py-0.5 text-[10px] font-medium text-accent-2"
              >
                New audio layer
              </div>
            ) : null}

            {ghost ? (
              <div
                className="pointer-events-none absolute z-10 rounded-md border-2 border-accent-2 bg-accent/25"
                style={{
                  left: (ghost.startMs / 1000) * pps,
                  width: Math.max(12, (ghost.durationMs / 1000) * pps),
                  top: rowTop(rows, ghost.kind, ghost.layer) + 2,
                  height: rowHeight(rows, ghost.kind, ghost.layer) - 4
                }}
              >
                <span className="absolute left-1.5 top-1 text-[10px] font-medium text-accent-2">{ghost.label}</span>
              </div>
            ) : null}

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

  function trimSelectedTo(side: 'left' | 'right'): void {
    const id = useStudio.getState().selection
    if (!id) return
    const clip = useStudio.getState().clips.find((c) => c.id === id)
    if (!clip) return
    if (playheadMs <= clip.startMs || playheadMs >= clipEndMs(clip)) {
      onStatus('Move the playhead inside the clip first')
      return
    }
    pushHistory()
    if (side === 'left') {
      const next = trimLeft(clip, playheadMs)
      updateClip(clip.id, { startMs: next.startMs, durationMs: next.durationMs, trimStartMs: next.trimStartMs }, false)
    } else {
      const next = trimRight(clip, playheadMs)
      updateClip(clip.id, { durationMs: next.durationMs, trimEndMs: next.trimEndMs }, false)
    }
    onStatus(side === 'left' ? 'Trimmed start to playhead' : 'Trimmed end to playhead')
  }

  function flipSelected(): void {
    const id = useStudio.getState().selection
    if (!id) return
    const clip = useStudio.getState().clips.find((c) => c.id === id)
    if (!clip) return
    updateClip(id, { flipH: !clip.flipH })
    onStatus(clip.flipH ? 'Mirror off' : 'Mirrored horizontally')
  }

  function rotateSelected(): void {
    const id = useStudio.getState().selection
    if (!id) return
    const clip = useStudio.getState().clips.find((c) => c.id === id)
    if (!clip) return
    let next = clip.rotation + 90
    if (next > 180) next -= 360
    updateClip(id, { rotation: next })
    onStatus(`Rotated to ${next}°`)
  }

  function deleteSelected(): void {
    const id = useStudio.getState().selection
    if (!id) return
    const clip = useStudio.getState().clips.find((c) => c.id === id)
    if (!clip) return
    if (autoRipple) {
      pushHistory()
      removeClip(id)
      for (const c of useStudio.getState().clips) {
        if (laneKey(c.track, c.layer) === laneKey(clip.track, clip.layer) && c.startMs >= clip.startMs) {
          updateClip(c.id, { startMs: Math.max(0, c.startMs - clip.durationMs) }, false)
        }
      }
    } else {
      removeClip(id)
    }
    onStatus('Clip deleted')
  }
}

function hasFiles(e: React.DragEvent): boolean {
  return Array.from(e.dataTransfer.types).includes('Files')
}

function hasAsset(e: React.DragEvent): boolean {
  return Array.from(e.dataTransfer.types).includes('application/x-craftcut-asset')
}

function readAsset(e: React.DragEvent): DragAssetPayload | null {
  try {
    const raw = e.dataTransfer.getData('application/x-craftcut-asset')
    return raw ? (JSON.parse(raw) as DragAssetPayload) : null
  } catch {
    return null
  }
}

function rowTop(rows: Array<LaneDescriptor & { height: number }>, kind: LaneKind, layer: number): number {
  let top = RULER_H
  for (const r of rows) {
    if (r.kind === kind && r.layer === layer) return top
    top += r.height
  }
  return top
}

function rowHeight(rows: Array<LaneDescriptor & { height: number }>, kind: LaneKind, layer: number): number {
  const r = rows.find((x) => x.kind === kind && x.layer === layer)
  return r?.height ?? 40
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

function LaneGutter({
  lane,
  height,
  flags,
  onToggle
}: {
  lane: LaneDescriptor & { phantom?: boolean }
  height: number
  flags: { visible: boolean; muted: boolean; locked: boolean }
  onToggle: (flag: 'visible' | 'muted' | 'locked') => void
}): React.ReactNode {
  const audio = lane.kind === 'audio'
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-0.5 border-b border-line',
        lane.phantom && 'opacity-40'
      )}
      style={{ height }}
      title={audio ? `Audio layer ${lane.layer}` : lane.isMain ? 'Main track' : `Overlay layer ${lane.layer}`}
    >
      {!lane.phantom ? (
        <>
          {audio ? (
            <Tip label={flags.muted ? 'Unmute lane' : 'Mute lane'}>
              <button
                className={cn('cc-icon-btn h-[18px] w-[22px]', flags.muted && 'active')}
                onClick={() => onToggle('muted')}
              >
                {flags.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
              </button>
            </Tip>
          ) : (
            <Tip label={flags.visible ? 'Hide lane' : 'Show lane'}>
              <button
                className={cn('cc-icon-btn h-[18px] w-[22px]', !flags.visible && 'active')}
                onClick={() => onToggle('visible')}
              >
                {flags.visible ? <Eye size={12} /> : <EyeOff size={12} />}
              </button>
            </Tip>
          )}
          <Tip label={flags.locked ? 'Unlock lane' : 'Lock lane'}>
            <button
              className={cn('cc-icon-btn h-[18px] w-[22px]', flags.locked && 'active')}
              onClick={() => onToggle('locked')}
            >
              {flags.locked ? <Lock size={12} /> : <LockOpen size={12} />}
            </button>
          </Tip>
        </>
      ) : null}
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
    clip.track === 'audio'
      ? 'border-blue/60 bg-blue/20'
      : clip.track === 'text'
        ? 'border-violet/70 bg-violet/25'
        : 'border-teal/60 bg-teal/20'

  return (
    <div
      className={cn(
        'group absolute top-1 bottom-1 overflow-hidden rounded-md border select-none',
        tone,
        selected ? 'ring-2 ring-accent-2' : '',
        dim ? 'opacity-40' : ''
      )}
      style={{ left, width: w }}
      title={`${clip.name} · layer ${clip.layer} · ${timecode(clip.startMs)} +${(clip.durationMs / 1000).toFixed(2)}s`}
      onMouseDown={onBodyDown}
    >
      {clip.track === 'video' || clip.kind === 'photo' ? <Filmstrip item={item} /> : null}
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
      {clip.flipH ? <span className="absolute left-1 top-1 text-[9px] text-mist-100/80">⇄</span> : null}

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

/** Re-export so old imports keep working while the panel moves to the new UI. */
export { fitRect, textPreset }
