import { useEffect, useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Film,
  Grid3x3,
  Loader2,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Type,
  Upload,
  Volume2,
  VolumeX
} from 'lucide-react'
import { useStudio, durationMs, applyHoverPreview, type HoverPreview, type MediaItem } from '../store'
import { ensureProxyForMedia } from '../lib/import'
import { clipBaseRect, drawFrame, frameOf } from '../lib/compose'
import {
  activeAt,
  corners,
  hitTest,
  rotateHandlePos,
  rotatePoint,
  rectCenter,
  type Rect
} from '../lib/edit'
import { buildGuides, snapAngle, snapRect, type GuideLine } from '../lib/guides'
import { publishPreviewFrame } from '../lib/snapshot'
import { laneKey, ratioOf, RATIOS, type RatioId } from '../types'
import { timecode } from '../lib/format'
import { Tip } from './ui'
import { cn } from '../lib/utils'

interface Props {
  playing: boolean
  muted: boolean
  volume: number
  onTogglePlay: () => void
  onTime: (ms: number) => void
  onEnded: () => void
  onVolume: (v: number) => void
  onToggleMute: () => void
  onImport?: () => void
  canvasRef: MutableRefObject<HTMLCanvasElement | null>
}

type Zoom = 'fit' | '0.5' | '1'

const HANDLE_PX = 9
const ROTATE_HANDLE_PX = 11
const GUIDE_THRESHOLD_PX = 8

const rotateOffsetFrame = (W: number): number => Math.round((28 * W) / 1920)

interface DragState {
  mode: 'move' | 'scale' | 'rotate'
  id: string
  startX: number
  startY: number
  ox: number
  oy: number
  oscale: number
  oscaleX: number
  oscaleY: number
  orotation: number
  boxW: number
  boxH: number
  cx: number
  cy: number
  startAngle: number
  startDist: number
  fixedX: number
  fixedY: number
}

export default function Player({
  playing,
  muted,
  volume,
  onTogglePlay,
  onTime,
  onEnded,
  onVolume,
  onToggleMute,
  onImport,
  canvasRef
}: Props): React.ReactNode {
  const mediaItems = useStudio((s) => s.media)
  const clips = useStudio((s) => s.clips)
  const ratio = useStudio((s) => s.project.ratio)
  const fps = useStudio((s) => s.project.fps)
  const backgroundColor = useStudio((s) => s.project.backgroundColor)
  const backgroundMode = useStudio((s) => s.project.backgroundMode ?? 'solid')
  const trackFlags = useStudio((s) => s.trackFlags)
  const laneFlags = useStudio((s) => s.laneFlags)
  const hover = useStudio((s) => s.hoverPreview)
  const gridMode = useStudio((s) => s.gridMode)
  const cycleGridMode = useStudio((s) => s.cycleGridMode)
  const compareOriginal = useStudio((s) => s.compareOriginal)
  const toggleCompareOriginal = useStudio((s) => s.toggleCompareOriginal)
  const addTextPreset = useStudio((s) => s.addTextPreset)
  const uniformScale = useStudio((s) => s.uniformScale)
  const playheadMs = useStudio((s) => s.playheadMs)
  const selection = useStudio((s) => s.selection)
  const setPlayhead = useStudio((s) => s.setPlayhead)
  const setProject = useStudio((s) => s.setProject)
  const updateClip = useStudio((s) => s.updateClip)
  const pushHistory = useStudio((s) => s.pushHistory)

  const { w: W, h: H } = frameOf(ratio)
  const total = durationMs(clips)

  const videos = useRef(new Map<string, HTMLVideoElement>())
  const images = useRef(new Map<string, HTMLImageElement>())
  const playheadRef = useRef(playheadMs)
  playheadRef.current = playheadMs
  const cb = useRef({ onTime, onEnded })
  cb.current = { onTime, onEnded }
  const clock = useRef({ base: playheadMs, at: performance.now(), running: playing })
  const uniformRef = useRef(uniformScale)
  uniformRef.current = uniformScale
  const altRef = useRef(false)

  const [zoom, setZoom] = useState<Zoom>('fit')
  const [wrapSize, setWrapSize] = useState({ w: 0, h: 0 })
  const [guides, setGuides] = useState<GuideLine[]>([])
  const [pill, setPill] = useState<string | null>(null)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<DragState | null>(null)

  // Track the Alt key so dragging can temporarily bypass magnetic snapping.
  useEffect(() => {
    const down = (e: KeyboardEvent): void => {
      if (e.key === 'Alt') altRef.current = true
    }
    const up = (e: KeyboardEvent): void => {
      if (e.key === 'Alt') altRef.current = false
    }
    const blur = (): void => {
      altRef.current = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  // create / destroy media elements
  useEffect(() => {
    const vids = videos.current
    const imgs = images.current
    const keep = new Set(mediaItems.map((m) => m.id))
    for (const [id, v] of vids) {
      if (!keep.has(id)) {
        v.pause()
        v.removeAttribute('src')
        v.load()
        vids.delete(id)
      }
    }
    for (const [id, im] of imgs) {
      if (!keep.has(id)) {
        im.src = ''
        imgs.delete(id)
      }
    }
    for (const m of mediaItems) {
      if (m.kind === 'photo') {
        if (!imgs.has(m.id)) {
          const im = new Image()
          im.src = window.craftcut.fileUrl(m.file)
          imgs.set(m.id, im)
        }
      } else {
        const effectiveFile = m.previewFile || m.file
        const existing = vids.get(m.id)
        if (!existing) {
          const v = document.createElement('video')
          v.preload = 'auto'
          v.playsInline = true
          v.dataset.srcFile = effectiveFile
          v.onerror = () => {
            // Stock Linux Electron lacks proprietary H.264/HEVC decoders
            // (`Unsupported pixel format: -1`). Automatically generate a fast
            // `.webm` preview proxy and hot-swap once ready.
            const cur = useStudio.getState().media.find((x) => x.id === m.id)
            if (cur && cur.kind === 'video' && !cur.previewFile && cur.proxyStatus !== 'generating' && cur.proxyStatus !== 'failed') {
              void ensureProxyForMedia(cur.id)
            }
          }
          // Skip probing raw source if a proxy is already actively transcoding,
          // so Chromium doesn't spam `Unsupported pixel format: -1` while waiting.
          if (!(m.kind === 'video' && m.proxyStatus === 'generating' && !m.previewFile)) {
            v.src = window.craftcut.fileUrl(effectiveFile)
            v.load()
          }
          vids.set(m.id, v)
        } else if (existing.dataset.srcFile !== effectiveFile && !(m.kind === 'video' && m.proxyStatus === 'generating' && !m.previewFile)) {
          const prevTime = Number.isFinite(existing.currentTime) ? existing.currentTime : 0
          existing.pause()
          existing.dataset.srcFile = effectiveFile
          existing.src = window.craftcut.fileUrl(effectiveFile)
          existing.onloadedmetadata = () => {
            try {
              if (prevTime > 0 && Number.isFinite(existing.duration)) {
                existing.currentTime = Math.min(prevTime, Math.max(0, existing.duration - 0.05))
              }
            } catch {
              /* ignore */
            }
          }
          existing.load()
        }
      }
    }
  }, [mediaItems])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      if (r) setWrapSize({ w: r.width, h: r.height })
    })
    ro.observe(el)
    setWrapSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  // clock reset on play state change
  useEffect(() => {
    clock.current = { base: playheadRef.current, at: performance.now(), running: playing }
  }, [playing])

  useEffect(() => {
    const cv = canvasRef.current
    if (!cv) return
    if (cv.width !== W) cv.width = W
    if (cv.height !== H) cv.height = H
  }, [W, H, canvasRef])

  // paused: park video elements on the playhead
  useEffect(() => {
    if (playing) return
    const act = activeAt(clips, playheadMs)
    for (const c of act) {
      if (c.track === 'text') continue
      const v = videos.current.get(c.mediaId ?? '')
      if (!v) continue
      const want = (c.trimStartMs + (playheadMs - c.startMs) * c.speed) / 1000
      if (Number.isFinite(want) && Math.abs(v.currentTime - want) > 0.1) {
        try {
          v.currentTime = want
        } catch {
          /* not seekable yet */
        }
      }
    }
  }, [playheadMs, playing, clips])

  const laneVisible = (c: { track: string; layer: number }): boolean => {
    const k = laneKey(c.track as 'video' | 'text' | 'audio', c.layer)
    const f = laneFlags[k]
    return f ? f.visible : true
  }

  // render loop
  useEffect(() => {
    let raf = 0
    let frameCount = 0
    const tick = (): void => {
      const c = clock.current
      const t = c.running ? c.base + (performance.now() - c.at) : playheadRef.current

      // drive elements
      const masterVol = muted ? 0 : volume
      for (const [id, v] of videos.current) {
        const media = mediaItems.find((m) => m.id === id)
        if (!media) continue
        const act = activeAt(clips, t).filter((x) => x.mediaId === id)
        const clip = act[0]
        if (clip) {
          const lf = laneFlags[laneKey(clip.track as 'video' | 'audio', clip.layer)]
          const trackMuted = lf ? lf.muted : clip.track === 'audio' ? trackFlags.audio.muted : trackFlags.video.muted
          const target = clip.muted || trackMuted ? 0 : Math.max(0, Math.min(1, clip.volume * masterVol))
          if (Math.abs(v.volume - target) > 0.01) v.volume = target
          if (c.running) {
            const want = (clip.trimStartMs + (t - clip.startMs) * clip.speed) / 1000
            if (Math.abs(v.currentTime - want) > 0.25) {
              try {
                v.currentTime = want
              } catch {
                /* ignore */
              }
            }
            if (v.paused) void v.play().catch(() => undefined)
          } else if (!v.paused) {
            v.pause()
          }
        } else if (!v.paused) {
          v.pause()
        }
      }

      const cv = canvasRef.current
      const ctx = cv?.getContext('2d')
      if (ctx && cv) {
        drawFrame(ctx, {
          ratio,
          timeMs: t,
          clips: applyHoverPreview(clips, hover),
          media: mediaItems,
          videos: videos.current,
          images: images.current,
          trackFlags,
          laneVisible,
          backgroundColor,
          backgroundMode,
          compareOriginal,
          hover
        })
        drawSelection(ctx, clips, selection, mediaItems, videos.current, images.current, W, H, t, hover)

        frameCount += 1
        if (frameCount % 8 === 0) publishPreviewFrame(cv)
      }

      if (c.running) {
        if (total > 0 && t >= total) {
          clock.current = { base: total, at: performance.now(), running: false }
          cb.current.onTime(total)
          cb.current.onEnded()
        } else {
          cb.current.onTime(t)
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [clips, mediaItems, ratio, total, canvasRef, selection, trackFlags, laneFlags, backgroundColor, backgroundMode, compareOriginal, muted, volume, hover])

  useEffect(() => {
    const vids = videos.current
    return () => {
      for (const v of vids.values()) v.pause()
    }
  }, [])

  // --- direct manipulation -------------------------------------------------
  const framePoint = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const cv = canvasRef.current
    if (!cv) return null
    const r = cv.getBoundingClientRect()
    if (!r.width || !r.height) return null
    return { x: ((clientX - r.left) / r.width) * W, y: ((clientY - r.top) / r.height) * H }
  }

  const ctxOf = (): CanvasRenderingContext2D | null => canvasRef.current?.getContext('2d') ?? null

  const onPointerDown = (e: React.PointerEvent): void => {
    if (playing) onTogglePlay()
    const pt = framePoint(e.clientX, e.clientY)
    const cv = canvasRef.current
    if (!pt || !cv) return
    const rect = cv.getBoundingClientRect()
    const screenScale = W / (rect.width || W)
    const ctx = ctxOf()

    const act = activeAt(clips, playheadMs).filter((c) => c.track !== 'audio')
    const selected = clips.find((c) => c.id === selection)

    if (selected && act.some((c) => c.id === selected.id) && selected.track !== 'audio') {
      const box = clipBaseRect(selected, mediaItems, videos.current, images.current, ctx, W, H)
      if (box) {
        const cen = rectCenter(box)

        // rotate handle?
        const rh = rotateHandlePos(box, selected.rotation, rotateOffsetFrame(W))
        if (Math.hypot(rh.x - pt.x, rh.y - pt.y) <= ROTATE_HANDLE_PX * screenScale * 1.4) {
          dragRef.current = {
            mode: 'rotate',
            id: selected.id,
            startX: pt.x,
            startY: pt.y,
            ox: selected.x,
            oy: selected.y,
            oscale: selected.scale,
            oscaleX: selected.scaleX ?? 1,
            oscaleY: selected.scaleY ?? 1,
            orotation: selected.rotation,
            boxW: box.w,
            boxH: box.h,
            cx: cen.x,
            cy: cen.y,
            startAngle: (Math.atan2(pt.y - cen.y, pt.x - cen.x) * 180) / Math.PI,
            startDist: Math.hypot(pt.x - cen.x, pt.y - cen.y) || 1,
            fixedX: 0,
            fixedY: 0
          }
          cv.setPointerCapture(e.pointerId)
          pushHistory()
          return
        }

        // corner resize handles?
        const rad = HANDLE_PX * screenScale
        const cs = corners(box, selected.rotation)
        for (let i = 0; i < cs.length; i++) {
          if (Math.abs(cs[i].x - pt.x) <= rad && Math.abs(cs[i].y - pt.y) <= rad) {
            const opposite = cs[(i + 2) % 4]
            dragRef.current = {
              mode: 'scale',
              id: selected.id,
              startX: pt.x,
              startY: pt.y,
              ox: selected.x,
              oy: selected.y,
              oscale: selected.scale,
              oscaleX: selected.scaleX ?? 1,
              oscaleY: selected.scaleY ?? 1,
              orotation: selected.rotation,
              boxW: box.w,
              boxH: box.h,
              cx: cen.x,
              cy: cen.y,
              startAngle: 0,
              startDist: Math.hypot(pt.x - cen.x, pt.y - cen.y) || 1,
              fixedX: opposite.x,
              fixedY: opposite.y
            }
            cv.setPointerCapture(e.pointerId)
            pushHistory()
            return
          }
        }
      }
    }

    // hit-test clips, topmost layer first
    const ordered = [...act].sort((a, b) => {
      const la = a.layer ?? 0
      const lb = b.layer ?? 0
      if (la !== lb) return lb - la
      if (a.track !== b.track) return a.track === 'text' ? -1 : 1
      return b.startMs - a.startMs
    })
    for (const c of ordered) {
      if (c.track !== 'video' && c.track !== 'text') continue
      if (!laneVisible(c)) continue
      const box = clipBaseRect(c, mediaItems, videos.current, images.current, ctx, W, H)
      if (box && hitTest(box, c.rotation, pt.x, pt.y)) {
        useStudio.getState().select(c.id)
        dragRef.current = {
          mode: 'move',
          id: c.id,
          startX: pt.x,
          startY: pt.y,
          ox: c.x,
          oy: c.y,
          oscale: c.scale,
          oscaleX: c.scaleX ?? 1,
          oscaleY: c.scaleY ?? 1,
          orotation: c.rotation,
          boxW: box.w,
          boxH: box.h,
          cx: rectCenter(box).x,
          cy: rectCenter(box).y,
          startAngle: 0,
          startDist: 1,
          fixedX: 0,
          fixedY: 0
        }
        cv.setPointerCapture(e.pointerId)
        pushHistory()
        return
      }
    }
    useStudio.getState().select(null)
  }

  const onPointerMove = (e: React.PointerEvent): void => {
    const d = dragRef.current
    if (!d) return
    const pt = framePoint(e.clientX, e.clientY)
    if (!pt) return
    const ctx = ctxOf()
    const clip = clips.find((c) => c.id === d.id)
    if (!clip) return

    if (d.mode === 'move') {
      let nx = Math.max(-50, Math.min(150, d.ox + ((pt.x - d.startX) / W) * 100))
      let ny = Math.max(-50, Math.min(150, d.oy + ((pt.y - d.startY) / H) * 100))

      const moving: Rect = {
        x: (nx / 100) * W - d.boxW / 2,
        y: (ny / 100) * H - d.boxH / 2,
        w: d.boxW,
        h: d.boxH
      }

      const altHeld = e.altKey || altRef.current
      if (!altHeld) {
        const others = activeAt(clips, playheadMs)
          .filter((c) => c.id !== d.id && c.track !== 'audio' && laneVisible(c))
          .map((c) => clipBaseRect(c, mediaItems, videos.current, images.current, ctx, W, H))
          .filter((r): r is Rect => !!r)
        const allGuides = buildGuides(W, H, others)
        const snapped = snapRect(moving, allGuides, GUIDE_THRESHOLD_PX * (W / (canvasRef.current?.getBoundingClientRect().width || W)))
        if (snapped.dx || snapped.dy) {
          nx += (snapped.dx / W) * 100
          ny += (snapped.dy / H) * 100
        }
        setGuides(snapped.hits)
        setPill(`X: ${Math.round(nx)}  Y: ${Math.round(ny)}`)
      } else {
        setGuides([])
        setPill(`X: ${Math.round(nx)}  Y: ${Math.round(ny)}`)
      }

      updateClip(d.id, { x: Math.round(nx * 10) / 10, y: Math.round(ny * 10) / 10 }, false)
      return
    }

    if (d.mode === 'rotate') {
      const ang = (Math.atan2(pt.y - d.cy, pt.x - d.cx) * 180) / Math.PI
      let next = d.orotation + (ang - d.startAngle)
      const snapped = (e.altKey || altRef.current) ? { angle: next, snapped: false } : snapAngle(next, 4)
      next = Math.max(-180, Math.min(180, snapped.angle))
      setPill(`${Math.round(next)}°`)
      updateClip(d.id, { rotation: Math.round(next * 10) / 10 }, false)
      return
    }

    // scale: grow from the fixed opposite corner along local axes
    const cen = { x: d.cx, y: d.cy }
    const localFixed = rotatePoint(d.fixedX, d.fixedY, cen.x, cen.y, -d.orotation)
    const localPt = rotatePoint(pt.x, pt.y, cen.x, cen.y, -d.orotation)
    const newW = Math.max(8, Math.abs(localPt.x - localFixed.x))
    const newH = Math.max(8, Math.abs(localPt.y - localFixed.y))
    const uniform = uniformRef.current || e.shiftKey
    const baseW = d.boxW / Math.max(0.0001, d.oscale * d.oscaleX)
    const baseH = d.boxH / Math.max(0.0001, d.oscale * d.oscaleY)

    let scale: number
    let scaleX: number
    let scaleY: number
    if (uniform) {
      const factor = Math.max(newW / d.boxW, newH / d.boxH)
      scale = Math.max(0.05, Math.min(20, d.oscale * factor))
      scaleX = d.oscaleX
      scaleY = d.oscaleY
    } else {
      scaleX = Math.max(0.1, Math.min(10, newW / Math.max(1, baseW * d.oscale)))
      scaleY = Math.max(0.1, Math.min(10, newH / Math.max(1, baseH * d.oscale)))
      scale = d.oscale
    }

    // Keep the fixed corner pinned: recompute the centre from the new size.
    const nw = baseW * scale * scaleX
    const nh = baseH * scale * scaleY
    const localCentre = {
      x: localFixed.x + (localFixed.x < cen.x ? nw / 2 : -nw / 2),
      y: localFixed.y + (localFixed.y < cen.y ? nh / 2 : -nh / 2)
    }
    const worldCentre = rotatePoint(localCentre.x, localCentre.y, cen.x, cen.y, d.orotation)
    const nx = (worldCentre.x / W) * 100
    const ny = (worldCentre.y / H) * 100

    setPill(`${Math.round(scale * scaleX * 100)}%`)
    updateClip(
      d.id,
      {
        scale,
        scaleX,
        scaleY,
        x: Math.round(nx * 10) / 10,
        y: Math.round(ny * 10) / 10
      },
      false
    )
  }

  const onPointerUp = (e: React.PointerEvent): void => {
    dragRef.current = null
    setGuides([])
    setPill(null)
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  const aspect = W / H
  const canvasStyle: React.CSSProperties = (() => {
    if (zoom === 'fit') {
      const availW = Math.max(80, wrapSize.w)
      const availH = Math.max(80, wrapSize.h)
      let dw = availW
      let dh = dw / aspect
      if (dh > availH) {
        dh = availH
        dw = dh * aspect
      }
      return { width: `${Math.round(dw)}px`, height: `${Math.round(dh)}px` }
    }
    const dw = W * (zoom === '0.5' ? 0.5 : 1)
    return { width: `${Math.round(dw)}px`, height: `${Math.round(dw / aspect)}px` }
  })()

  const r = ratioOf(ratio)
  const activeVisuals = activeAt(clips, playheadMs).filter((c) => c.track !== 'audio')
  const optimizingActive = activeVisuals.some((c) => {
    const m = c.mediaId ? mediaItems.find((x) => x.id === c.mediaId) : undefined
    return m?.proxyStatus === 'generating'
  })

  return (
    <div className="flex h-full min-h-0 flex-col bg-shell">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-line bg-panel/90 px-3 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <span className="cc-label">Player</span>
          {compareOriginal ? (
            <span className="rounded-full border border-warn/40 bg-warn/15 px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-warn">
              Original
            </span>
          ) : null}
          {optimizingActive ? (
            <span className="flex items-center gap-1 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[10px] text-accent-2">
              <Loader2 size={10} className="animate-spin" />
              Optimizing preview…
            </span>
          ) : null}
        </div>
        <span className="tnum flex items-center gap-2 text-[10.5px] text-mist-300">
          <span className="rounded-md bg-elev/80 px-2 py-0.5 text-mist-300">
            {r.short} · {r.width}×{r.height} · {fps}fps
          </span>
          <span className="rounded-md border border-line bg-elev/70 px-1.5 py-0.5 text-[9.5px] uppercase tracking-wide text-mist-300">
            {gridMode === 'off' ? 'No grid' : gridMode === 'thirds' ? 'Thirds' : 'Safe area'}
          </span>
        </span>
      </div>

      <div ref={wrapRef} className="cc-stage relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-5">
        <div className="relative shadow-[0_18px_50px_rgba(0,0,0,0.72),0_0_0_1px_rgba(255,255,255,0.06)]" style={{ lineHeight: 0 }}>
          <canvas
            ref={canvasRef}
            className="block cursor-crosshair rounded-[4px] border border-[rgba(255,255,255,0.15)] bg-black"
            style={canvasStyle}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          />
          <GridOverlay mode={gridMode} />
          {guides.length > 0 ? <GuideOverlay guides={guides} W={W} H={H} /> : null}
          {pill ? (
            <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-accent/50 bg-shell/90 px-3 py-1 text-[11px] font-medium text-accent-2 shadow-xl backdrop-blur-md">
              {pill}
            </div>
          ) : null}
          {optimizingActive ? (
            <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/55 backdrop-blur-[2px]">
              <div className="flex items-center gap-2.5 rounded-xl border border-accent/30 bg-panel/95 px-4 py-2.5 text-[12px] text-mist-100 shadow-2xl">
                <Loader2 size={16} className="animate-spin text-accent-2" />
                <span>Preparing smooth Linux preview proxy…</span>
              </div>
            </div>
          ) : null}
          {activeVisuals.length === 0 ? (
            <div className="absolute inset-0 grid place-items-center rounded-[4px] leading-normal">
              <div className="flex max-w-[300px] flex-col items-center rounded-2xl border border-white/10 bg-panel/75 px-6 py-5 text-center shadow-2xl backdrop-blur-md">
                <div className="mb-2.5 grid h-11 w-11 place-items-center rounded-xl border border-accent/25 bg-accent/10 text-accent-2">
                  <Film size={20} />
                </div>
                <div className="text-[13px] font-semibold text-mist-100">
                  {total === 0 ? 'Start your edit' : 'Nothing at the playhead'}
                </div>
                <div className="tnum mt-1 text-[11px] text-mist-500">
                  {r.short} · {r.width}×{r.height} · {fps} fps
                </div>
                {total === 0 ? (
                  <div className="mt-3.5 flex items-center gap-2">
                    {onImport ? (
                      <button className="cc-btn cc-btn-primary px-3 py-1.5 text-[11.5px]" onClick={onImport}>
                        <Upload size={13} />
                        Import Media
                      </button>
                    ) : null}
                    <button
                      className="cc-btn px-3 py-1.5 text-[11.5px]"
                      onClick={() => addTextPreset('heading')}
                    >
                      <Type size={13} />
                      Add Title
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex h-[44px] shrink-0 items-center gap-2 border-t border-line bg-panel/95 px-3">
        <span className="tnum flex w-[150px] items-center gap-1 text-[11.5px]">
          <span className="font-semibold text-accent-2">{timecode(playheadMs, fps)}</span>
          <span className="text-mist-500">/</span>
          <span className="text-mist-300">{timecode(total, fps)}</span>
        </span>
        <span className="mx-auto flex items-center gap-1 rounded-full border border-line bg-shell/70 px-1.5 py-0.5">
          <Tip label="Jump to start · Home">
            <button className="cc-icon-btn h-7 w-7 rounded-full" onClick={() => setPlayhead(0)}>
              <SkipBack size={14} />
            </button>
          </Tip>
          <Tip label="Previous frame · ←">
            <button className="cc-icon-btn h-7 w-7 rounded-full" onClick={() => setPlayhead(playheadMs - 1000 / fps)}>
              <ChevronLeft size={16} />
            </button>
          </Tip>
          <Tip label="Play / Pause · Space">
            <button
              className="mx-0.5 grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-gradient-to-br from-accent-2 to-accent text-[#031c24] shadow-[0_0_16px_rgba(0,200,215,0.35)] transition-transform hover:scale-105 active:scale-95"
              onClick={onTogglePlay}
            >
              {playing ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
            </button>
          </Tip>
          <Tip label="Next frame · →">
            <button className="cc-icon-btn h-7 w-7 rounded-full" onClick={() => setPlayhead(playheadMs + 1000 / fps)}>
              <ChevronRight size={16} />
            </button>
          </Tip>
          <Tip label="Jump to end · End">
            <button className="cc-icon-btn h-7 w-7 rounded-full" onClick={() => setPlayhead(total)}>
              <SkipForward size={14} />
            </button>
          </Tip>
        </span>

        <div className="flex items-center justify-end gap-1.5">
          <Tip label="Compare original (bypass filters)">
            <button
              className={cn('cc-icon-btn', compareOriginal && 'active')}
              onClick={toggleCompareOriginal}
            >
              <Columns2 size={15} />
            </button>
          </Tip>
          <select
            className="cc-field w-[64px] py-1 text-[11px]"
            value={ratio}
            onChange={(e) => setProject({ ratio: e.target.value as RatioId })}
            title="Aspect ratio"
          >
            {RATIOS.map((ro) => (
              <option key={ro.id} value={ro.id}>
                {ro.short}
              </option>
            ))}
          </select>
          <Tip label="Grid: Off / Thirds / Safe area">
            <button className={cn('cc-icon-btn', gridMode !== 'off' && 'active')} onClick={cycleGridMode}>
              <Grid3x3 size={15} />
            </button>
          </Tip>
          <select
            className="cc-field w-[64px] py-1 text-[11px]"
            value={zoom}
            onChange={(e) => setZoom(e.target.value as Zoom)}
            title="Preview zoom"
          >
            <option value="fit">Fit</option>
            <option value="0.5">50%</option>
            <option value="1">100%</option>
          </select>
          <Tip label="Mute · M">
            <button className={cn('cc-icon-btn', muted && 'active')} onClick={onToggleMute}>
              {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>
          </Tip>
          <input
            type="range"
            className="w-[58px]"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => onVolume(Number(e.target.value))}
          />
          <Tip label="Fullscreen preview">
            <button
              className="cc-icon-btn"
              onClick={() => {
                const el = wrapRef.current?.parentElement
                if (!el) return
                if (document.fullscreenElement) void document.exitFullscreen()
                else void el.requestFullscreen?.()
              }}
            >
              <Maximize2 size={15} />
            </button>
          </Tip>
        </div>
      </div>
    </div>
  )
}

function GridOverlay({ mode }: { mode: 'off' | 'thirds' | 'safe' }): React.ReactNode {
  if (mode === 'off') return null
  if (mode === 'thirds') {
    return (
      <div className="pointer-events-none absolute inset-0">
        {[1, 2].map((i) => (
          <div key={`v${i}`} className="absolute top-0 bottom-0 w-px bg-white/25" style={{ left: `${(i / 3) * 100}%` }} />
        ))}
        {[1, 2].map((i) => (
          <div key={`h${i}`} className="absolute left-0 right-0 h-px bg-white/25" style={{ top: `${(i / 3) * 100}%` }} />
        ))}
      </div>
    )
  }
  return (
    <div className="pointer-events-none absolute inset-0">
      <div className="absolute inset-[5%] border border-dashed border-white/30" />
      <div className="absolute inset-[10%] border border-white/20" />
    </div>
  )
}

function GuideOverlay({ guides, W, H }: { guides: GuideLine[]; W: number; H: number }): React.ReactNode {
  return (
    <div className="pointer-events-none absolute inset-0">
      {guides.map((g, i) => {
        const isCenter = g.kind === 'center'
        const color = isCenter ? 'bg-[#22D3EE]' : g.kind === 'layer' ? 'bg-[#E879F9]' : 'bg-[#22D3EE]/70'
        if (g.axis === 'x') {
          return (
            <div
              key={`g${i}`}
              className={cn('absolute top-0 bottom-0', color)}
              style={{ left: `${(g.pos / W) * 100}%`, width: 1 }}
            />
          )
        }
        return (
          <div
            key={`g${i}`}
            className={cn('absolute left-0 right-0', color)}
            style={{ top: `${(g.pos / H) * 100}%`, height: 1 }}
          />
        )
      })}
    </div>
  )
}

function drawSelection(
  ctx: CanvasRenderingContext2D,
  clips: ReturnType<typeof useStudio.getState>['clips'],
  selection: string | null,
  media: MediaItem[],
  videos: Map<string, HTMLVideoElement>,
  images: Map<string, HTMLImageElement>,
  W: number,
  H: number,
  t: number,
  _hover: HoverPreview | null
): void {
  if (!selection) return
  const c = clips.find((x) => x.id === selection)
  if (!c || c.track === 'audio') return
  if (t < c.startMs || t >= c.startMs + c.durationMs) return
  const box = clipBaseRect(c, media, videos, images, ctx, W, H)
  if (!box) return
  const cs = corners(box, c.rotation)
  ctx.save()
  ctx.lineWidth = Math.max(1.5, W / 900)
  ctx.strokeStyle = '#22D3EE'
  ctx.beginPath()
  ctx.moveTo(cs[0].x, cs[0].y)
  for (let i = 1; i < cs.length; i++) ctx.lineTo(cs[i].x, cs[i].y)
  ctx.closePath()
  ctx.stroke()

  // White corner handles
  const hs = Math.max(4, W / 230)
  ctx.fillStyle = '#FFFFFF'
  ctx.strokeStyle = '#0B0D10'
  ctx.lineWidth = Math.max(1, W / 1400)
  for (const corner of cs) {
    ctx.beginPath()
    ctx.rect(corner.x - hs, corner.y - hs, hs * 2, hs * 2)
    ctx.fill()
    ctx.stroke()
  }

  // Circular rotate handle below the box
  const cen = rectCenter(box)
  const edgeMid = rotatePoint(cen.x, box.y + box.h, cen.x, cen.y, c.rotation)
  const rh = rotateHandlePos(box, c.rotation, rotateOffsetFrame(W))
  ctx.strokeStyle = '#22D3EE'
  ctx.lineWidth = Math.max(1.2, W / 1200)
  ctx.beginPath()
  ctx.moveTo(edgeMid.x, edgeMid.y)
  ctx.lineTo(rh.x, rh.y)
  ctx.stroke()
  ctx.fillStyle = '#22D3EE'
  ctx.beginPath()
  ctx.arc(rh.x, rh.y, hs * 1.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#04222B'
  ctx.beginPath()
  ctx.arc(rh.x, rh.y, hs * 0.6, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}
