import { useEffect, useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX
} from 'lucide-react'
import { useStudio, durationMs, type MediaItem } from '../store'
import { clipBaseRect, drawFrame, frameOf } from '../lib/compose'
import { activeAt, hitTest, corners, type Rect } from '../lib/edit'
import { ratioOf, RATIOS, type RatioId } from '../types'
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
  canvasRef: MutableRefObject<HTMLCanvasElement | null>
}

type Zoom = 'fit' | '0.5' | '1'

const HANDLE_PX = 9

export default function Player({
  playing,
  muted,
  volume,
  onTogglePlay,
  onTime,
  onEnded,
  onVolume,
  onToggleMute,
  canvasRef
}: Props): React.ReactNode {
  const mediaItems = useStudio((s) => s.media)
  const clips = useStudio((s) => s.clips)
  const ratio = useStudio((s) => s.project.ratio)
  const fps = useStudio((s) => s.project.fps)
  const backgroundColor = useStudio((s) => s.project.backgroundColor)
  const trackFlags = useStudio((s) => s.trackFlags)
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
  const measure = useRef<CanvasRenderingContext2D | null>(null)
  const playheadRef = useRef(playheadMs)
  playheadRef.current = playheadMs
  const cb = useRef({ onTime, onEnded })
  cb.current = { onTime, onEnded }
  const clock = useRef({ base: playheadMs, at: performance.now(), running: playing })

  const [zoom, setZoom] = useState<Zoom>('fit')
  const [wrapSize, setWrapSize] = useState({ w: 0, h: 0 })
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<null | {
    mode: 'move' | 'scale'
    id: string
    startX: number
    startY: number
    ox: number
    oy: number
    oscale: number
    cx: number
    cy: number
    startDist: number
  }>(null)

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
      } else if (!vids.has(m.id)) {
        const v = document.createElement('video')
        v.preload = 'auto'
        v.playsInline = true
        v.src = window.craftcut.fileUrl(m.file)
        v.load()
        vids.set(m.id, v)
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
    measure.current = cv.getContext('2d')
  }, [W, H, canvasRef])

  // paused: park video elements on the playhead
  useEffect(() => {
    if (playing) return
    const act = activeAt(clips, playheadMs)
    for (const c of act) {
      if (c.track !== 'video') continue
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

  // render loop
  useEffect(() => {
    let raf = 0
    const tick = (): void => {
      const c = clock.current
      const t = c.running ? c.base + (performance.now() - c.at) : playheadRef.current

      // drive elements
      const wanted = new Set<string>()
      const masterVol = muted ? 0 : volume
      for (const [id, v] of videos.current) {
        const media = mediaItems.find((m) => m.id === id)
        if (!media) continue
        const act = activeAt(clips, t).filter((x) => x.mediaId === id)
        const clip = act[0]
        if (clip) {
          wanted.add(id)
          const trackMuted = clip.track === 'audio' ? trackFlags.audio.muted : trackFlags.video.muted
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
        } else {
          if (!v.paused) v.pause()
        }
      }
      void wanted

      const cv = canvasRef.current
      const ctx = cv?.getContext('2d')
      if (ctx) {
        drawFrame(ctx, {
          ratio,
          timeMs: t,
          clips,
          media: mediaItems,
          videos: videos.current,
          images: images.current,
          trackFlags,
          backgroundColor
        })
        drawSelection(ctx, clips, selection, mediaItems, videos.current, images.current, W, H, t)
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
  }, [clips, mediaItems, ratio, total, canvasRef, selection, trackFlags, backgroundColor, muted, volume])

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

  const handleAt = (pt: { x: number; y: number }, box: Rect, rotation: number, screenScale: number): boolean => {
    const rad = (HANDLE_PX * screenScale)
    for (const c of corners(box, rotation)) {
      if (Math.abs(c.x - pt.x) <= rad && Math.abs(c.y - pt.y) <= rad) return true
    }
    return false
  }

  const onPointerDown = (e: React.PointerEvent): void => {
    if (playing) onTogglePlay()
    const pt = framePoint(e.clientX, e.clientY)
    const cv = canvasRef.current
    if (!pt || !cv) return
    const rect = cv.getBoundingClientRect()
    const screenScale = W / (rect.width || W)
    const ctx = measure.current

    const act = activeAt(clips, playheadRef.current)
    const selected = clips.find((c) => c.id === selection)

    // grab a handle of the current selection?
    if (selected && act.some((c) => c.id === selected.id)) {
      const box = clipBaseRect(selected, mediaItems, videos.current, images.current, ctx, W, H)
      if (box && handleAt(pt, box, selected.rotation, screenScale)) {
        const cen = { x: box.x + box.w / 2, y: box.y + box.h / 2 }
        dragRef.current = {
          mode: 'scale',
          id: selected.id,
          startX: pt.x,
          startY: pt.y,
          ox: selected.x,
          oy: selected.y,
          oscale: selected.scale,
          cx: cen.x,
          cy: cen.y,
          startDist: Math.hypot(pt.x - cen.x, pt.y - cen.y) || 1
        }
        cv.setPointerCapture(e.pointerId)
        pushHistory()
        return
      }
    }

    // hit-test clips, text on top
    const ordered = [...act].sort((a, b) => (a.track === 'text' ? -1 : 0) - (b.track === 'text' ? -1 : 0))
    for (const c of ordered) {
      if (c.track !== 'video' && c.track !== 'text') continue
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
          cx: 0,
          cy: 0,
          startDist: 1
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
    if (d.mode === 'move') {
      const nx = Math.max(-50, Math.min(150, d.ox + ((pt.x - d.startX) / W) * 100))
      const ny = Math.max(-50, Math.min(150, d.oy + ((pt.y - d.startY) / H) * 100))
      updateClip(d.id, { x: Math.round(nx * 10) / 10, y: Math.round(ny * 10) / 10 }, false)
    } else {
      const dist = Math.hypot(pt.x - d.cx, pt.y - d.cy) || 1
      const factor = dist / d.startDist
      const s = Math.max(0.05, Math.min(20, d.oscale * factor))
      updateClip(d.id, { scale: Math.round(s * 1000) / 1000 }, false)
    }
  }

  const onPointerUp = (e: React.PointerEvent): void => {
    dragRef.current = null
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  const emptyActive = activeAt(clips, playheadMs).filter((c) => c.track === 'video' || c.track === 'text').length === 0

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

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={wrapRef} className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#0D0F13] p-4">
        <div className="relative shadow-[0_8px_40px_rgba(0,0,0,0.55)]" style={{ lineHeight: 0 }}>
          <canvas
            ref={canvasRef}
            className="block cursor-crosshair rounded-[3px] border border-[rgba(255,255,255,0.18)] shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
            style={canvasStyle}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          />
          {emptyActive ? (
            <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-[2px] leading-normal">
              <div className="max-w-[70%] text-center leading-normal">
                <div className="text-[13px] font-medium text-mist-300">Nothing at the playhead</div>
                <div className="mt-1.5 text-[11px] text-mist-500">
                  {r.short} · {r.width}×{r.height} · {fps} fps
                </div>
                {total === 0 ? (
                  <div className="mt-2 text-[11px] text-mist-500">Import media or drop a clip on the timeline to begin.</div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex h-[42px] shrink-0 items-center gap-2 border-t border-line bg-panel px-3">
        <span className="tnum w-[132px] text-[11px] text-mist-300">
          {timecode(playheadMs, fps)} / {timecode(total, fps)}
        </span>
        <span className="mx-auto flex items-center gap-1">
          <Tip label="Jump to start">
            <button className="cc-icon-btn" onClick={() => setPlayhead(0)}>
              <SkipBack size={16} />
            </button>
          </Tip>
          <Tip label="Previous frame · ←">
            <button className="cc-icon-btn" onClick={() => setPlayhead(playheadMs - 1000 / fps)}>
              <ChevronLeft size={17} />
            </button>
          </Tip>
          <Tip label="Play / Pause · Space">
            <button
              className="mx-1 grid h-8 w-8 place-items-center rounded-full bg-accent text-[#04222b] hover:bg-accent-2"
              onClick={onTogglePlay}
            >
              {playing ? <Pause size={16} /> : <Play size={16} className="ml-0.5" />}
            </button>
          </Tip>
          <Tip label="Next frame · →">
            <button className="cc-icon-btn" onClick={() => setPlayhead(playheadMs + 1000 / fps)}>
              <ChevronRight size={17} />
            </button>
          </Tip>
          <Tip label="Jump to end">
            <button className="cc-icon-btn" onClick={() => setPlayhead(total)}>
              <SkipForward size={16} />
            </button>
          </Tip>
        </span>

        <div className="flex w-[300px] items-center justify-end gap-2">
          <select
            className="cc-field w-[70px] py-1 text-[11px]"
            value={ratio}
            onChange={(e) => setProject({ ratio: e.target.value as RatioId })}
          >
            {RATIOS.map((ro) => (
              <option key={ro.id} value={ro.id}>
                {ro.short}
              </option>
            ))}
          </select>
          <select
            className="cc-field w-[78px] py-1 text-[11px]"
            value={zoom}
            onChange={(e) => setZoom(e.target.value as Zoom)}
          >
            <option value="fit">Fit</option>
            <option value="0.5">50%</option>
            <option value="1">100%</option>
          </select>
          <Tip label="Mute · M">
            <button className={cn('cc-icon-btn', muted && 'active')} onClick={onToggleMute}>
              {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
          </Tip>
          <input
            type="range"
            className="w-[76px]"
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

function drawSelection(
  ctx: CanvasRenderingContext2D,
  clips: ReturnType<typeof useStudio.getState>['clips'],
  selection: string | null,
  media: MediaItem[],
  videos: Map<string, HTMLVideoElement>,
  images: Map<string, HTMLImageElement>,
  W: number,
  H: number,
  t: number
): void {
  if (!selection) return
  const c = clips.find((x) => x.id === selection)
  if (!c) return
  if (t < c.startMs || t >= c.startMs + c.durationMs) return
  if (c.track === 'video' && !clips.some((x) => x.id === c.id)) return
  const box = clipBaseRect(c, media, videos, images, ctx, W, H)
  if (!box) return
  const cs = corners(box, c.rotation)
  ctx.save()
  ctx.lineWidth = Math.max(1.5, W / 960)
  ctx.strokeStyle = '#22D3EE'
  ctx.beginPath()
  ctx.moveTo(cs[0].x, cs[0].y)
  for (let i = 1; i < cs.length; i++) ctx.lineTo(cs[i].x, cs[i].y)
  ctx.closePath()
  ctx.stroke()
  const hs = Math.max(4, W / 240)
  ctx.fillStyle = '#22D3EE'
  for (const corner of cs) ctx.fillRect(corner.x - hs, corner.y - hs, hs * 2, hs * 2)
  ctx.restore()
}
