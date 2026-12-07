import { useEffect, useRef, useState } from 'react'
import {
  Film,
  Image as ImageIcon,
  Layers,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Search,
  Type,
  Upload
} from 'lucide-react'
import { useStudio, durationMs, type DragAssetPayload, type MediaItem, type Clip } from '../store'
import { addMediaToTimeline, importFiles, importPaths } from '../lib/import'
import { durationLabel } from '../lib/format'
import { FILTER_PRESETS, TEXT_PRESETS, TRANSITIONS, combinedFilter, cssFilter, type FilterParams } from '../lib/presets'
import { drawFallbackSample, getPreviewSnapshot, subscribePreviewSnapshot } from '../lib/snapshot'
import { Section, Slider } from './ui'
import { cn } from '../lib/utils'

export type LeftTab = 'media' | 'audio' | 'text' | 'transitions' | 'filters' | 'adjust'

const TABS: Array<{ id: LeftTab; label: string; icon: React.ReactNode }> = [
  { id: 'media', label: 'Media', icon: <Film size={15} /> },
  { id: 'audio', label: 'Audio', icon: <Music size={15} /> },
  { id: 'text', label: 'Text', icon: <Type size={15} /> },
  { id: 'transitions', label: 'Transitions', icon: <Layers size={15} /> },
  { id: 'filters', label: 'Filters', icon: <Sparkles size={15} /> },
  { id: 'adjust', label: 'Adjustment', icon: <SlidersHorizontal size={15} /> }
]

export default function AssetBrowser({
  onStatus,
  onRequestImport
}: {
  onStatus: (s: string) => void
  onRequestImport: () => void
}): React.ReactNode {
  const tab = useStudio((s) => s.leftTab) as LeftTab
  const setLeftTab = useStudio((s) => s.setLeftTab)
  const media = useStudio((s) => s.media)
  const clips = useStudio((s) => s.clips)

  return (
    <aside className="flex h-full min-h-0 flex-col border-r border-line bg-panel">
      <div className="grid shrink-0 grid-cols-6 border-b border-line px-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setLeftTab(t.id)}
            className={cn(
              'relative flex flex-col items-center gap-1 py-2 text-[9.5px] text-mist-500 transition-colors hover:text-mist-100',
              tab === t.id && 'text-accent-2'
            )}
          >
            {t.icon}
            <span className="truncate">{t.label}</span>
            {tab === t.id ? <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent-2" /> : null}
          </button>
        ))}
      </div>

      <div className="cc-scroll min-h-0 flex-1 overflow-y-auto p-2.5">
        {tab === 'media' && <MediaTab media={media} clips={clips} onStatus={onStatus} onRequestImport={onRequestImport} />}
        {tab === 'audio' && <AudioTab media={media} onStatus={onStatus} />}
        {tab === 'text' && <TextTab />}
        {tab === 'transitions' && <TransitionsTab clips={clips} onStatus={onStatus} />}
        {tab === 'filters' && <FiltersTab clips={clips} onStatus={onStatus} />}
        {tab === 'adjust' && <AdjustTab clips={clips} onStatus={onStatus} />}
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-line px-3 py-2 text-[10.5px] text-mist-500">
        <span>
          {media.length} {media.length === 1 ? 'item' : 'items'}
        </span>
        <span>{clips.length} clips · {durationLabel(durationMs(clips))}</span>
      </div>
    </aside>
  )
}

// ---------------------------------------------------------------------------
// Shared drag helper (HTML5 payload + store fallback for Linux Chromium).
// ---------------------------------------------------------------------------
function assetDragProps(payload: DragAssetPayload, label: string): {
  draggable: true
  onDragStart: (e: React.DragEvent) => void
  onDragEnd: () => void
  title: string
} {
  return {
    draggable: true,
    title: label,
    onDragStart: (e: React.DragEvent) => {
      const json = JSON.stringify(payload)
      e.dataTransfer.setData('application/x-craftcut-asset', json)
      e.dataTransfer.setData('text/plain', label)
      e.dataTransfer.effectAllowed = 'copy'
      useStudio.getState().setDragAsset(payload)
    },
    onDragEnd: () => useStudio.getState().setDragAsset(null)
  }
}

function MediaTab({
  media,
  clips,
  onStatus,
  onRequestImport
}: {
  media: MediaItem[]
  clips: Clip[]
  onStatus: (s: string) => void
  onRequestImport: () => void
}): React.ReactNode {
  const [filter, setFilter] = useState<'all' | 'video' | 'photo' | 'audio'>('all')
  const [query, setQuery] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const shown = media.filter(
    (m) => (filter === 'all' || m.kind === filter) && m.name.toLowerCase().includes(query.trim().toLowerCase())
  )

  return (
    <div className="space-y-2.5">
      <label className="relative block">
        <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-mist-500" />
        <input
          className="cc-field pl-7 text-[11.5px]"
          placeholder="Search media"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>

      <div className="flex flex-wrap gap-1">
        {(['all', 'video', 'photo', 'audio'] as const).map((f) => (
          <button key={f} className={cn('cc-pill', filter === f && 'active')} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : f === 'video' ? 'Video' : f === 'photo' ? 'Photo' : 'Audio'}
          </button>
        ))}
      </div>

      <button className="cc-btn w-full justify-center" onClick={onRequestImport}>
        <Upload size={14} />
        Import
      </button>

      <div
        data-dropzone="media"
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setDragOver(false)
          void importFiles(Array.from(e.dataTransfer.files ?? []), onStatus)
        }}
        className={cn(
          'grid place-items-center rounded-lg border border-dashed px-3 py-4 text-center text-[11px] transition-all',
          dragOver
            ? 'border-accent-2 bg-accent/10 text-accent-2 shadow-[0_0_18px_rgba(34,211,238,0.35)]'
            : 'border-line text-mist-500'
        )}
      >
        {dragOver ? 'Release to import' : 'Drop video, photo or audio here'}
      </div>

      {shown.length === 0 ? (
        <p className="px-1 text-[11px] text-mist-500">
          {media.length === 0 ? 'No media yet. Import or drop files above.' : 'No matches.'}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {shown.map((m) => (
            <MediaCard key={m.id} item={m} used={clips.some((c) => c.mediaId === m.id)} onStatus={onStatus} />
          ))}
        </div>
      )}
    </div>
  )
}

function MediaCard({ item, used, onStatus }: { item: MediaItem; used: boolean; onStatus: (s: string) => void }): React.ReactNode {
  const KindIcon = item.kind === 'video' ? Film : item.kind === 'audio' ? Music : ImageIcon
  return (
    <div
      {...assetDragProps({ kind: 'media', mediaId: item.id }, `Drag ${item.name} to the timeline`)}
      className="group relative overflow-hidden rounded-lg border border-line bg-elev"
    >
      <div className="relative aspect-video w-full bg-shell">
        {item.thumb ? (
          <img src={item.thumb} alt="" className="h-full w-full object-cover" draggable={false} />
        ) : (
          <div className="grid h-full w-full place-items-center text-mist-500">
            <KindIcon size={20} />
          </div>
        )}
        <span className="tnum absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[9.5px] text-mist-100">
          {item.kind === 'photo' ? 'IMG' : durationLabel(item.duration * 1000)}
        </span>
        {used ? (
          <span className="absolute left-1 top-1 rounded bg-accent/85 px-1 text-[8.5px] font-semibold uppercase tracking-wide text-[#04222b]">
            Added
          </span>
        ) : null}
        <button
          className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-md bg-accent text-[#04222b] opacity-0 transition group-hover:opacity-100"
          title="Add to timeline"
          onClick={() => addMediaToTimeline(item.id, onStatus)}
        >
          <Plus size={14} />
        </button>
      </div>
      <div className="truncate px-1.5 py-1 text-[11px] text-mist-100" title={item.name}>
        {item.name}
      </div>
    </div>
  )
}

function AudioTab({ media, onStatus }: { media: MediaItem[]; onStatus: (s: string) => void }): React.ReactNode {
  const audio = media.filter((m) => m.kind === 'audio' || (m.kind === 'video' && m.hasAudio))
  if (audio.length === 0) {
    return <p className="text-[11px] text-mist-500">No audio yet. Import music or a video with sound.</p>
  }
  return (
    <div className="space-y-2">
      {audio.map((m) => (
        <AuditionRow key={m.id} item={m} onStatus={onStatus} />
      ))}
    </div>
  )
}

function AuditionRow({ item }: { item: MediaItem; onStatus: (s: string) => void }): React.ReactNode {
  const ref = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const src = window.craftcut.fileUrl(item.file)
  return (
    <div
      {...assetDragProps({ kind: 'media', mediaId: item.id }, 'Drag audio to an audio lane')}
      className="flex items-center gap-2 rounded-lg border border-line bg-elev px-2 py-2"
    >
      <button
        className="cc-icon-btn"
        onClick={() => {
          const el = ref.current
          if (!el) return
          if (playing) el.pause()
          else void el.play().catch(() => undefined)
        }}
      >
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[11.5px] text-mist-100">{item.name}</div>
        <div className="tnum text-[10px] text-mist-500">{durationLabel(item.duration * 1000)}</div>
      </div>
      <button className="cc-icon-btn" title="Add to audio lane" onClick={() => addMediaToTimeline(item.id, () => undefined)}>
        <Plus size={15} />
      </button>
      <audio ref={ref} src={src} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
    </div>
  )
}

function TextTab(): React.ReactNode {
  const addTextPreset = useStudio((s) => s.addTextPreset)
  const setHover = useStudio((s) => s.setHoverPreview)
  return (
    <div className="space-y-2">
      {TEXT_PRESETS.map((p) => (
        <button
          key={p.id}
          {...assetDragProps({ kind: 'text', presetId: p.id }, 'Drag text preset to the timeline')}
          onMouseEnter={() => setHover({ kind: 'textPreset', presetId: p.id })}
          onMouseLeave={() => setHover(null)}
          onClick={() => addTextPreset(p.id)}
          className="w-full overflow-hidden rounded-lg border border-line bg-elev text-left transition-colors hover:border-violet/60"
        >
          <div className="relative flex h-[52px] items-center justify-center overflow-hidden bg-[#0d1016] px-2">
            <div
              className="max-w-full truncate"
              style={{
                fontFamily: p.patch.fontFamily,
                fontWeight: p.patch.bold ? 700 : 500,
                fontStyle: p.patch.italic ? 'italic' : 'normal',
                fontSize: p.id === 'bold-title' ? 17 : 13,
                color: p.patch.color ?? '#fff',
                textShadow: p.patch.strokeWidth ? '0 1px 2px rgba(0,0,0,0.9)' : undefined,
                textAlign: (p.patch.align as 'left' | 'center' | 'right') ?? 'left',
                background: p.patch.bgOpacity ? `${p.patch.bgColor}e0` : undefined,
                padding: p.patch.bgOpacity ? '2px 6px' : undefined,
                borderRadius: 4
              }}
            >
              {(p.patch.text ?? '').split('\n')[0]}
            </div>
          </div>
          <div className="flex items-center justify-between px-2.5 py-1.5">
            <span className="text-[11.5px] text-mist-100">{p.label}</span>
            <span className="text-[9.5px] text-mist-500">{p.hint}</span>
          </div>
        </button>
      ))}
    </div>
  )
}

function useSelectedClip(): Clip | null {
  const clips = useStudio((s) => s.clips)
  const selection = useStudio((s) => s.selection)
  return clips.find((c) => c.id === selection) ?? null
}

function TransitionsTab({ clips, onStatus }: { clips: Clip[]; onStatus: (s: string) => void }): React.ReactNode {
  const clip = useSelectedClip()
  const setHover = useStudio((s) => s.setHoverPreview)
  const apply = useStudio((s) => s.applyTransition)
  const target = clip && clip.track === 'video' ? clip : null
  void clips
  return (
    <div className="space-y-2">
      <p className="text-[11px] text-mist-500">
        {target ? <>Transition into <span className="text-mist-100">{target.name}</span></> : 'Select a clip to apply. Hover to preview.'}
      </p>
      <div className="grid grid-cols-2 gap-2">
        {TRANSITIONS.map((t) => (
          <button
            key={t.id}
            {...assetDragProps({ kind: 'transition', transition: t.id }, 'Drag transition onto a clip')}
            onMouseEnter={() => {
              if (!target) return
              setHover({ kind: 'transition', clipId: target.id, transition: t.id })
            }}
            onMouseLeave={() => setHover(null)}
            onClick={() => {
              if (!target) return
              apply(target.id, t.id)
              onStatus(`Transition ${t.label}`)
            }}
            className={cn(
              'group overflow-hidden rounded-lg border text-left transition-colors',
              target?.transitionIn.kind === t.id ? 'border-accent bg-accent/10' : 'border-line bg-elev hover:border-accent/50'
            )}
          >
            <div className="relative h-[54px] overflow-hidden">
              <PreviewThumb className="absolute inset-0" />
              <div
                className={cn(
                  'absolute inset-0',
                  t.id === 'crossfade' && 'bg-gradient-to-r from-transparent to-black/50',
                  t.id === 'fadeBlack' && 'bg-black/55',
                  t.id === 'fadeWhite' && 'bg-white/55',
                  'opacity-0 transition-opacity duration-300 group-hover:opacity-100'
                )}
              />
              <span className="absolute bottom-1 left-1.5 rounded bg-black/60 px-1 text-[9px] text-mist-100">{t.hint}</span>
            </div>
            <div className="px-2 py-1 text-[11px] text-mist-100">{t.label}</div>
          </button>
        ))}
      </div>
    </div>
  )
}

function FiltersTab({ clips, onStatus }: { clips: Clip[]; onStatus: (s: string) => void }): React.ReactNode {
  const clip = useSelectedClip()
  const setHover = useStudio((s) => s.setHoverPreview)
  const apply = useStudio((s) => s.applyFilter)
  const target = clip && clip.track === 'video' ? clip : null
  void clips
  return (
    <div className="space-y-2">
      {!target ? <p className="text-[11px] text-mist-500">Select a clip to apply. Hover to preview.</p> : null}
      <div className="grid grid-cols-2 gap-2">
        {FILTER_PRESETS.map((f) => (
          <button
            key={f.id}
            {...assetDragProps({ kind: 'filter', preset: f.id }, 'Drag filter onto a clip')}
            onMouseEnter={() => {
              if (!target) return
              setHover({ kind: 'filter', clipId: target.id, preset: f.id })
            }}
            onMouseLeave={() => setHover(null)}
            onClick={() => {
              if (!target) return
              apply(target.id, f.id)
              onStatus(`Filter ${f.label}`)
            }}
            className={cn(
              'overflow-hidden rounded-lg border text-left transition-colors',
              target?.adjust.filterPreset === f.id ? 'border-accent bg-accent/10' : 'border-line bg-elev hover:border-accent/50'
            )}
          >
            <div className="relative h-[54px] overflow-hidden">
              <PreviewThumb className="absolute inset-0" filter={{ brightness: f.params.brightness, contrast: f.params.contrast, saturation: f.params.saturation, hue: f.params.hue, sepia: f.params.sepia }} />
            </div>
            <div className="px-2 py-1 text-[11px] text-mist-100">{f.label}</div>
          </button>
        ))}
      </div>
    </div>
  )
}

function AdjustTab({ clips, onStatus }: { clips: Clip[]; onStatus: (s: string) => void }): React.ReactNode {
  const clip = useSelectedClip()
  const updateClip = useStudio((s) => s.updateClip)
  const setHover = useStudio((s) => s.setHoverPreview)
  void clips
  if (!clip) {
    return <p className="text-[11px] text-mist-500">Select a clip to adjust brightness, contrast, temperature and colour.</p>
  }
  const patchAdjust = (key: 'brightness' | 'contrast' | 'saturation' | 'temperature', v: number): void => {
    updateClip(clip.id, { adjust: { ...clip.adjust, [key]: v } }, false)
    setHover({ kind: 'filter', clipId: clip.id, preset: clip.adjust.filterPreset })
  }
  return (
    <div className="space-y-3" onMouseLeave={() => setHover(null)}>
      <div className="relative h-[64px] overflow-hidden rounded-lg border border-line">
        <PreviewThumb className="absolute inset-0" filter={combinedFilter(clip)} />
      </div>
      <Slider label="Brightness" value={clip.adjust.brightness} min={-1} max={1} onChange={(v) => patchAdjust('brightness', v)} />
      <Slider label="Contrast" value={clip.adjust.contrast} min={-1} max={1} onChange={(v) => patchAdjust('contrast', v)} />
      <Slider label="Saturation" value={clip.adjust.saturation} min={0} max={3} format={(v) => v.toFixed(2)} onChange={(v) => patchAdjust('saturation', v)} />
      <Slider label="Temperature" value={clip.adjust.temperature} min={-1} max={1} format={(v) => v.toFixed(2)} onChange={(v) => patchAdjust('temperature', v)} />
      <Slider label="Opacity" value={clip.opacity} min={0} max={1} onChange={(v) => updateClip(clip.id, { opacity: v }, false)} />
      <button
        className="cc-btn w-full justify-center"
        onClick={() => {
          updateClip(clip.id, {
            adjust: { brightness: 0, contrast: 0, saturation: 1, temperature: 0, filterPreset: 'none' },
            opacity: 1
          })
          onStatus('Adjustments reset')
        }}
      >
        <RotateCcw size={13} />
        Reset
      </button>
    </div>
  )
}

/** Live thumbnail of the current player frame (falls back to a sample render). */
function PreviewThumb({ className, filter }: { className?: string; filter?: FilterParams }): React.ReactNode {
  const ref = useRef<HTMLCanvasElement | null>(null)

  const draw = (): void => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    const rect = cv.getBoundingClientRect()
    const w = Math.max(1, Math.floor(rect.width * dpr))
    const h = Math.max(1, Math.floor(rect.height * dpr))
    if (cv.width !== w || cv.height !== h) {
      cv.width = w
      cv.height = h
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, w, h)
    ctx.filter = filter ? cssFilter(filter) : 'none'
    const snap = getPreviewSnapshot().canvas
    if (snap) ctx.drawImage(snap, 0, 0, w, h)
    else drawFallbackSample(ctx, w, h)
    ctx.filter = 'none'
  }

  useEffect(() => {
    draw()
    const unsub = subscribePreviewSnapshot(draw)
    const ro = new ResizeObserver(draw)
    if (ref.current) ro.observe(ref.current)
    return () => {
      unsub()
      ro.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter?.brightness, filter?.contrast, filter?.saturation, filter?.hue, filter?.sepia])

  return <canvas ref={ref} className={cn('h-full w-full object-cover', className)} />
}

/** Re-export so App can trigger the native import dialog from the toolbar too. */
export async function runImport(onStatus: (s: string) => void): Promise<void> {
  const paths = await window.craftcut.pickFiles()
  if (paths.length === 0) {
    onStatus('Import cancelled')
    return
  }
  await importPaths(paths, onStatus)
}

export { Section }
