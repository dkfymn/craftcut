import { useEffect, useRef, useState } from 'react'
import {
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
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
import {
  FILTER_PRESETS,
  TEXT_PRESETS,
  TRANSITIONS,
  combinedFilter,
  cssFilter,
  type FilterParams
} from '../lib/presets'
import { clampTransitionMs, TRANSITION_MAX_MS, TRANSITION_MIN_MS } from '../lib/transitions'
import type { TransitionType } from '../types'
import { drawFallbackSample, getPreviewSnapshot, subscribePreviewSnapshot } from '../lib/snapshot'
import { Slider } from './ui'
import { cn } from '../lib/utils'

export type LeftTab = 'media' | 'audio' | 'text' | 'transitions' | 'filters' | 'adjust'

const TABS: Array<{ id: LeftTab; label: string; icon: React.ReactNode }> = [
  { id: 'media', label: 'Media', icon: <Film size={16} strokeWidth={1.5} /> },
  { id: 'audio', label: 'Audio', icon: <Music size={16} strokeWidth={1.5} /> },
  { id: 'text', label: 'Text', icon: <Type size={16} strokeWidth={1.5} /> },
  { id: 'transitions', label: 'Transitions', icon: <Layers size={16} strokeWidth={1.5} /> },
  { id: 'filters', label: 'Filters', icon: <Sparkles size={16} strokeWidth={1.5} /> },
  { id: 'adjust', label: 'Adjust', icon: <SlidersHorizontal size={16} strokeWidth={1.5} /> }
]

function Rail({
  items,
  value,
  onChange
}: {
  items: Array<{ id: string; label: string }>
  value: string
  onChange: (id: string) => void
}): React.ReactNode {
  return (
    <div className="flex w-20 shrink-0 flex-col gap-1 border-r border-line bg-shell p-2">
      {items.map((it) => (
        <button
          key={it.id}
          onClick={() => onChange(it.id)}
          className={cn(
            'flex h-8 items-center rounded-lg px-2 text-left text-[12px] font-medium transition-colors',
            value === it.id ? 'bg-hover text-mist-100' : 'text-mist-500 hover:bg-elev hover:text-mist-100'
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  )
}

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
      <div className="grid h-12 shrink-0 grid-cols-6 border-b border-line px-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setLeftTab(t.id)}
            className={cn(
              'relative flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-mist-500 transition-colors hover:text-mist-100',
              tab === t.id && 'text-mist-100'
            )}
          >
            {t.icon}
            <span className="truncate">{t.label}</span>
            {tab === t.id ? <span className="absolute inset-x-2 -bottom-px h-0.5 bg-accent" /> : null}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1">
        {tab === 'media' && <MediaTab media={media} clips={clips} onStatus={onStatus} onRequestImport={onRequestImport} />}
        {tab === 'audio' && <AudioTab media={media} onStatus={onStatus} />}
        {tab === 'text' && <TextTab />}
        {tab === 'transitions' && <TransitionsTab clips={clips} onStatus={onStatus} />}
        {tab === 'filters' && <FiltersTab clips={clips} onStatus={onStatus} />}
        {tab === 'adjust' && <AdjustTab clips={clips} onStatus={onStatus} />}
      </div>

      <div className="tnum font-mono flex h-8 shrink-0 items-center justify-between border-t border-line px-3 text-[11px] text-mist-500">
        <span>
          {media.length} {media.length === 1 ? 'item' : 'items'}
        </span>
        <span>
          {clips.length} clips · {durationLabel(durationMs(clips))}
        </span>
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
    <>
      <Rail
        items={[
          { id: 'import', label: 'Import' },
          { id: 'all', label: 'All' },
          { id: 'video', label: 'Video' },
          { id: 'photo', label: 'Photo' },
          { id: 'audio', label: 'Audio' }
        ]}
        value={filter}
        onChange={(id) => {
          if (id === 'import') onRequestImport()
          else setFilter(id as typeof filter)
        }}
      />
      <div className="cc-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <label className="relative block">
          <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mist-500" />
          <input
            className="cc-field h-8 pl-9 text-[12px]"
            placeholder="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>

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
            'grid place-items-center rounded-xl border border-dashed px-3 py-4 text-center text-[12px] transition-colors',
            dragOver ? 'border-accent bg-hover text-mist-100' : 'border-line text-mist-500'
          )}
        >
          {dragOver ? 'Release to import' : 'Drop media here'}
        </div>

        {shown.length === 0 ? (
          <p className="px-1 text-[12px] text-mist-500">
            {media.length === 0 ? 'No media yet' : 'No matches'}
          </p>
        ) : (
          <div className="space-y-2">
            {shown.map((m) => (
              <MediaCard key={m.id} item={m} used={clips.some((c) => c.mediaId === m.id)} onStatus={onStatus} />
            ))}
          </div>
        )}
      </div>
    </>
  )
}

/** Wide horizontal filmstrip card with hover-scrubbing over the frames. */
function MediaCard({ item, used, onStatus }: { item: MediaItem; used: boolean; onStatus: (s: string) => void }): React.ReactNode {
  const KindIcon = item.kind === 'video' ? Film : item.kind === 'audio' ? Music : ImageIcon
  const frames = item.strip && item.strip.length ? item.strip : item.thumb ? [item.thumb] : []
  const [scrub, setScrub] = useState<number | null>(null)
  const interactive = item.kind === 'video' && frames.length > 1

  const current = scrub != null && frames[scrub] ? frames[scrub] : frames[0] ?? null
  const timeAt = scrub != null && item.duration > 0 ? (item.duration * scrub) / Math.max(1, frames.length - 1) : null

  return (
    <div
      {...assetDragProps({ kind: 'media', mediaId: item.id }, `Drag ${item.name} to the timeline`)}
      className="group relative flex items-stretch gap-2 overflow-hidden rounded-xl border border-line bg-elev p-2 transition-colors hover:border-line-strong"
      onMouseMove={
        interactive
          ? (e) => {
              const r = e.currentTarget.getBoundingClientRect()
              const f = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)))
              setScrub(Math.round(f * (frames.length - 1)))
            }
          : undefined
      }
      onMouseLeave={interactive ? () => setScrub(null) : undefined}
    >
      <div className="relative h-12 w-24 shrink-0 overflow-hidden rounded-[4px] bg-shell">
        {current ? (
          <img src={current} alt="" className="h-full w-full object-cover" draggable={false} />
        ) : (
          <div className="grid h-full w-full place-items-center text-mist-500">
            <KindIcon size={16} strokeWidth={1.5} />
          </div>
        )}
        {used ? (
          <span className="absolute left-1 top-1 rounded-[4px] bg-panel/90 px-1 text-[10px] font-medium text-mist-100">
            In timeline
          </span>
        ) : null}
        <span className="tnum font-mono absolute right-1 top-1 rounded-[4px] bg-black/80 px-1 text-[10px] text-mist-100">
          {item.kind === 'photo' ? 'IMG' : durationLabel(item.duration * 1000)}
        </span>
        {timeAt != null && interactive ? (
          <span className="tnum font-mono absolute bottom-1 left-1 rounded-[4px] bg-black/80 px-1 text-[10px] text-accent-2">
            {timeAt.toFixed(1)}s
          </span>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <div className="truncate text-[12px] font-medium text-mist-100" title={item.name}>
          {item.name}
        </div>
        <div className="tnum font-mono mt-0.5 flex items-center gap-2 text-[11px] text-mist-500">
          <span>
            {item.kind === 'photo' ? `${item.width}×${item.height}` : item.kind === 'audio' ? 'Audio' : 'Video'}
          </span>
          {item.proxyStatus === 'generating' ? (
            <span className="inline-flex items-center gap-1 text-accent-2">
              <Loader2 size={12} strokeWidth={1.5} className="animate-spin" />
              Proxy
            </span>
          ) : item.proxyStatus === 'ready' ? (
            <span className="text-ok">Proxy</span>
          ) : null}
        </div>
      </div>

      <button
        className="my-auto grid h-7 w-7 shrink-0 place-items-center rounded-md bg-mist-100 text-shell opacity-0 transition-opacity focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
        title="Add to timeline"
        aria-label="Add to timeline"
        onClick={() => addMediaToTimeline(item.id, onStatus)}
      >
        <Plus size={16} strokeWidth={1.5} />
      </button>
    </div>
  )
}

function AudioTab({ media, onStatus }: { media: MediaItem[]; onStatus: (s: string) => void }): React.ReactNode {
  const audio = media.filter((m) => m.kind === 'audio' || (m.kind === 'video' && m.hasAudio))
  if (audio.length === 0) {
    return <p className="p-4 text-[12px] text-mist-500">No audio yet</p>
  }
  return (
    <div className="cc-scroll min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
      {audio.map((m) => (
        <AuditionRow key={m.id} item={m} onStatus={onStatus} />
      ))}
    </div>
  )
}

function AuditionRow({ item }: { item: MediaItem; onStatus: (s: string) => void }): React.ReactNode {
  const ref = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const src = window.craftcut.fileUrl(item.previewFile || item.file)
  return (
    <div
      {...assetDragProps({ kind: 'media', mediaId: item.id }, 'Drag audio to an audio lane')}
      className="flex items-center gap-2 rounded-xl border border-line bg-elev px-2 py-2"
    >
      <button
        className="cc-icon-btn"
        aria-label={playing ? 'Pause audio' : 'Play audio'}
        onClick={() => {
          const el = ref.current
          if (!el) return
          if (playing) el.pause()
          else void el.play().catch(() => undefined)
        }}
      >
        {playing ? <Pause size={16} strokeWidth={1.5} /> : <Play size={16} strokeWidth={1.5} />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] font-medium text-mist-100">{item.name}</div>
        <div className="tnum font-mono text-[11px] text-mist-500">{durationLabel(item.duration * 1000)}</div>
      </div>
      <button className="cc-icon-btn" title="Add to audio lane" aria-label="Add to audio lane" onClick={() => addMediaToTimeline(item.id, () => undefined)}>
        <Plus size={16} strokeWidth={1.5} />
      </button>
      <audio ref={ref} src={src} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
    </div>
  )
}

const TEXT_GROUPS: Array<{ id: string; label: string; ids: string[] }> = [
  { id: 'titles', label: 'Titles', ids: ['bold-title', 'accent'] },
  { id: 'captions', label: 'Captions', ids: ['subtitle', 'lower-third'] },
  { id: 'plain', label: 'Plain', ids: ['default'] }
]

function TextTab(): React.ReactNode {
  const addTextPreset = useStudio((s) => s.addTextPreset)
  const setHover = useStudio((s) => s.setHoverPreview)
  const [group, setGroup] = useState('titles')
  const shown = TEXT_PRESETS.filter((p) => (TEXT_GROUPS.find((g) => g.id === group)?.ids ?? []).includes(p.id))
  return (
    <>
      <Rail items={TEXT_GROUPS.map((g) => ({ id: g.id, label: g.label }))} value={group} onChange={setGroup} />
      <div className="cc-scroll min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {shown.map((p) => (
          <button
            key={p.id}
            {...assetDragProps({ kind: 'text', presetId: p.id }, 'Drag text preset to the timeline')}
            onMouseEnter={() => setHover({ kind: 'textPreset', presetId: p.id })}
            onMouseLeave={() => setHover(null)}
            onClick={() => addTextPreset(p.id)}
            className="w-full overflow-hidden rounded-lg border border-line bg-elev text-left transition-colors hover:border-violet/60"
          >
            <div className="relative flex h-[52px] items-center justify-center overflow-hidden bg-shell px-2">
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
    </>
  )
}

function useSelectedClip(): Clip | null {
  const clips = useStudio((s) => s.clips)
  const selection = useStudio((s) => s.selection)
  return clips.find((c) => c.id === selection) ?? null
}

function TransitionsTab({ clips, onStatus }: { clips: Clip[]; onStatus: (s: string) => void }): React.ReactNode {
  void clips
  const clip = useSelectedClip()
  const [dir, setDir] = useState<'in' | 'out'>('in')
  const setHover = useStudio((s) => s.setHoverPreview)
  const apply = useStudio((s) => s.applyTransition)
  const setDuration = useStudio((s) => s.setTransitionDuration)
  const target = clip && clip.track === 'video' ? clip : null
  const active = target ? (dir === 'out' ? target.transitionOut : target.transitionIn) : null

  return (
    <>
      <Rail
        items={[
          { id: 'in', label: 'In' },
          { id: 'out', label: 'Out' }
        ]}
        value={dir}
        onChange={(d) => setDir(d as 'in' | 'out')}
      />
      <div className="cc-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-2.5">
        <p className="text-[12px] text-mist-500">
          {target ? (
            <>
              {dir === 'in' ? 'Intro to' : 'Outro from'} <span className="text-mist-100">{target.name}</span>
            </>
          ) : (
            'Select a video or photo clip to preview transitions'
          )}
        </p>

        {target && active ? (
          <div className="space-y-1.5 rounded-lg border border-line bg-elev p-2.5">
            <Slider
              label={`${dir === 'in' ? 'In' : 'Out'} duration`}
              value={active.durationMs}
              min={TRANSITION_MIN_MS}
              max={TRANSITION_MAX_MS}
              step={100}
              format={(v) => `${(v / 1000).toFixed(1)}s`}
              onChange={(v) => setDuration(target.id, dir, v)}
            />
            <div className="flex items-center justify-between gap-2">
              <span className="cc-label">Seconds</span>
              <input
                type="number"
                className="cc-field tnum w-[86px] text-right"
                min={0.1}
                max={3}
                step={0.1}
                value={(clampTransitionMs(active.durationMs, target.durationMs) / 1000).toFixed(1)}
                onChange={(e) => setDuration(target.id, dir, Number(e.target.value) * 1000)}
              />
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          {TRANSITIONS.map((t) => (
            <button
              key={t.id}
              {...assetDragProps({ kind: 'transition', transition: t.id, dir }, 'Drag transition onto a clip')}
              onMouseEnter={() => target && setHover({ kind: 'transition', clipId: target.id, transition: t.id, dir })}
              onMouseLeave={() => setHover(null)}
              onClick={() => {
                if (!target) return
                apply(target.id, t.id, dir)
                onStatus(`${dir === 'in' ? 'In' : 'Out'} transition: ${t.label}`)
              }}
              className={cn(
                'group overflow-hidden rounded-lg border text-left transition-colors',
                active?.type === t.id ? 'border-accent bg-hover' : 'border-line bg-elev hover:border-line-strong'
              )}
            >
              <div className="relative h-[54px] overflow-hidden">
                <PreviewThumb className="absolute inset-0" />
                <TransitionSwatch type={t.id} />
                <span className="absolute bottom-1 left-1.5 rounded bg-black/60 px-1 text-[9px] text-mist-100">{t.hint}</span>
              </div>
              <div className="px-2 py-1 text-[11px] text-mist-100">{t.label}</div>
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

/** A static visual hint of each transition on top of the live preview frame. */
function TransitionSwatch({ type }: { type: TransitionType }): React.ReactNode {
  if (type === 'none') return null
  if (type === 'fade') return <div className="pointer-events-none absolute inset-0 bg-black/30" />
  if (type === 'fadeBlack') return <div className="pointer-events-none absolute inset-0 bg-black/50" />
  if (type === 'fadeWhite') return <div className="pointer-events-none absolute inset-0 bg-white/40" />
  if (type === 'slideLeft' || type === 'slideRight') {
    return (
      <div
        className={cn(
          'pointer-events-none absolute inset-y-0 w-1/2 bg-black/45',
          type === 'slideLeft' ? 'left-0' : 'right-0'
        )}
      />
    )
  }
  return <div className="pointer-events-none absolute inset-[18%] rounded border border-accent" />
}

const FILTER_GROUPS: Array<{ id: string; label: string; ids: string[] }> = [
  { id: 'basic', label: 'Basic', ids: ['none', 'vivid', 'cinematic'] },
  { id: 'colour', label: 'Colour', ids: ['warm', 'cool', 'vintage'] },
  { id: 'mono', label: 'Mono', ids: ['noir'] }
]

function FiltersTab({ clips, onStatus }: { clips: Clip[]; onStatus: (s: string) => void }): React.ReactNode {
  void clips
  const clip = useSelectedClip()
  const setHover = useStudio((s) => s.setHoverPreview)
  const apply = useStudio((s) => s.applyFilter)
  const [group, setGroup] = useState('basic')
  const target = clip && clip.track === 'video' ? clip : null
  const shown = FILTER_PRESETS.filter((f) => (FILTER_GROUPS.find((g) => g.id === group)?.ids ?? []).includes(f.id))

  return (
    <>
      <Rail items={FILTER_GROUPS.map((g) => ({ id: g.id, label: g.label }))} value={group} onChange={setGroup} />
      <div className="cc-scroll min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {!target ? <p className="text-[12px] text-mist-500">Select a clip to apply or hover to preview</p> : null}
        <div className="grid grid-cols-2 gap-2">
          {shown.map((f) => (
            <button
              key={f.id}
              {...assetDragProps({ kind: 'filter', preset: f.id }, 'Drag filter onto a clip')}
              onMouseEnter={() => target && setHover({ kind: 'filter', clipId: target.id, preset: f.id })}
              onMouseLeave={() => setHover(null)}
              onClick={() => {
                if (!target) return
                apply(target.id, f.id)
                onStatus(`Filter ${f.label}`)
              }}
              className={cn(
                'overflow-hidden rounded-lg border text-left transition-colors',
                target?.adjust.filterPreset === f.id ? 'border-accent bg-hover' : 'border-line bg-elev hover:border-line-strong'
              )}
            >
              <div className="relative h-[54px] overflow-hidden">
                <PreviewThumb
                  className="absolute inset-0"
                  filter={{
                    brightness: f.params.brightness,
                    contrast: f.params.contrast,
                    saturation: f.params.saturation,
                    hue: f.params.hue,
                    sepia: f.params.sepia
                  }}
                />
              </div>
              <div className="px-2 py-1 text-[11px] text-mist-100">{f.label}</div>
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

function AdjustTab({ clips, onStatus }: { clips: Clip[]; onStatus: (s: string) => void }): React.ReactNode {
  void clips
  const clip = useSelectedClip()
  const updateClip = useStudio((s) => s.updateClip)
  const setHover = useStudio((s) => s.setHoverPreview)
  if (!clip) {
    return (
      <div className="cc-scroll min-h-0 flex-1 overflow-y-auto p-2.5">
        <p className="text-[12px] text-mist-500">Select a clip to adjust brightness, contrast, temperature, and colour</p>
      </div>
    )
  }
  const patchAdjust = (key: 'brightness' | 'contrast' | 'saturation' | 'temperature', v: number): void => {
    updateClip(clip.id, { adjust: { ...clip.adjust, [key]: v } }, false)
    setHover({ kind: 'filter', clipId: clip.id, preset: clip.adjust.filterPreset })
  }
  return (
    <div className="cc-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-2.5" onMouseLeave={() => setHover(null)}>
      <div className="relative h-[64px] overflow-hidden rounded-lg border border-line">
        <PreviewThumb className="absolute inset-0" filter={combinedFilter(clip)} />
      </div>
      <Slider label="Brightness" value={clip.adjust.brightness} min={-1} max={1} onChange={(v) => patchAdjust('brightness', v)} />
      <Slider label="Contrast" value={clip.adjust.contrast} min={-1} max={1} onChange={(v) => patchAdjust('contrast', v)} />
      <Slider label="Saturation" value={clip.adjust.saturation} min={0} max={3} format={(v) => v.toFixed(2)} onChange={(v) => patchAdjust('saturation', v)} />
      <Slider
        label="Temperature"
        value={clip.adjust.temperature}
        min={-1}
        max={1}
        format={(v) => (v > 0.02 ? `Warm ${Math.round(v * 100)}` : v < -0.02 ? `Cool ${Math.round(-v * 100)}` : 'Neutral')}
        onChange={(v) => patchAdjust('temperature', v)}
      />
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
        <RotateCcw size={16} strokeWidth={1.5} />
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

export { Rail }
