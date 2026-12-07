import { useRef, useState } from 'react'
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
  Type,
  Upload
} from 'lucide-react'
import { useStudio, durationMs, type MediaItem, type Clip } from '../store'
import { addMediaToTimeline, importFiles, importPaths } from '../lib/import'
import { durationLabel } from '../lib/format'
import { FILTER_PRESETS, TEXT_PRESETS, TRANSITIONS } from '../lib/presets'
import { Section, Slider } from './ui'
import { cn } from '../lib/utils'

export type LeftTab = 'media' | 'audio' | 'text' | 'transitions' | 'filters' | 'adjust'

const TABS: Array<{ id: LeftTab; label: string; icon: React.ReactNode }> = [
  { id: 'media', label: 'Media', icon: <Film size={14} /> },
  { id: 'audio', label: 'Audio', icon: <Music size={14} /> },
  { id: 'text', label: 'Text', icon: <Type size={14} /> },
  { id: 'transitions', label: 'Transitions', icon: <Layers size={14} /> },
  { id: 'filters', label: 'Filters', icon: <Sparkles size={14} /> },
  { id: 'adjust', label: 'Adjust', icon: <SlidersHorizontal size={14} /> }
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
      <div className="cc-scroll flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-line px-1.5 py-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setLeftTab(t.id)}
            className={cn('cc-tab flex items-center gap-1.5', tab === t.id && 'active')}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      <div className="cc-scroll min-h-0 flex-1 overflow-y-auto p-3">
        {tab === 'media' && <MediaTab media={media} onStatus={onStatus} onRequestImport={onRequestImport} />}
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

function MediaTab({
  media,
  onStatus,
  onRequestImport
}: {
  media: MediaItem[]
  onStatus: (s: string) => void
  onRequestImport: () => void
}): React.ReactNode {
  const [filter, setFilter] = useState<'all' | 'video' | 'photo' | 'audio'>('all')
  const [dragOver, setDragOver] = useState(false)
  const shown = media.filter((m) => filter === 'all' || m.kind === filter)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1">
        {(['all', 'video', 'photo', 'audio'] as const).map((f) => (
          <button key={f} className={cn('cc-pill', filter === f && 'active')} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : f === 'video' ? 'Video' : f === 'photo' ? 'Photo' : 'Audio'}
          </button>
        ))}
      </div>

      <button className="cc-btn w-full justify-center" onClick={onRequestImport}>
        <Upload size={14} />
        Import Media
      </button>

      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          void importFiles(Array.from(e.dataTransfer.files ?? []), onStatus)
        }}
        className={cn(
          'grid place-items-center rounded-lg border border-dashed px-3 py-4 text-center text-[11px] text-mist-500',
          dragOver ? 'border-accent bg-accent/10 text-accent-2' : 'border-line'
        )}
      >
        Drop video, photo or audio here
      </div>

      {shown.length === 0 ? (
        <p className="px-1 text-[11px] text-mist-500">No media yet. Import or drop files above.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {shown.map((m) => (
            <MediaCard key={m.id} item={m} onStatus={onStatus} />
          ))}
        </div>
      )}
    </div>
  )
}

function MediaCard({ item, onStatus }: { item: MediaItem; onStatus: (s: string) => void }): React.ReactNode {
  const KindIcon = item.kind === 'video' ? Film : item.kind === 'audio' ? Music : ImageIcon
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-craftcut-media', item.id)
        e.dataTransfer.effectAllowed = 'copy'
      }}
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

function AuditionRow({ item, onStatus }: { item: MediaItem; onStatus: (s: string) => void }): React.ReactNode {
  const ref = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const src = window.craftcut.fileUrl(item.file)
  return (
    <div className="flex items-center gap-2 rounded-lg border border-line bg-elev px-2 py-2">
      <button
        className="cc-icon-btn"
        onClick={() => {
          const el = ref.current
          if (!el) return
          if (playing) {
            el.pause()
          } else {
            void el.play().catch(() => undefined)
          }
        }}
      >
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[11.5px] text-mist-100">{item.name}</div>
        <div className="tnum text-[10px] text-mist-500">{durationLabel(item.duration * 1000)}</div>
      </div>
      <button className="cc-icon-btn" title="Add to audio track" onClick={() => addMediaToTimeline(item.id, onStatus)}>
        <Plus size={15} />
      </button>
      <audio ref={ref} src={src} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
    </div>
  )
}

function TextTab(): React.ReactNode {
  const addTextPreset = useStudio((s) => s.addTextPreset)
  const select = useStudio((s) => s.select)
  const clips = useStudio((s) => s.clips)
  return (
    <div className="space-y-2">
      {TEXT_PRESETS.map((p) => (
        <button
          key={p.id}
          onClick={() => {
            addTextPreset(p.id)
            const id = useStudio.getState().selection
            if (id) select(id)
          }}
          className="w-full rounded-lg border border-line bg-elev p-2.5 text-left hover:border-violet/60"
          style={{ borderLeft: '3px solid var(--color-violet)' }}
        >
          <div
            className="truncate text-[13px] text-mist-100"
            style={{
              fontWeight: p.patch.bold ? 700 : 500,
              fontSize: p.id === 'bold-title' ? 15 : 12.5,
              textAlign: (p.patch.align as 'left' | 'center' | 'right') ?? 'left'
            }}
          >
            {(p.patch.text ?? '').split('\n')[0]}
          </div>
          <div className="mt-0.5 text-[10px] text-mist-500">{p.hint}</div>
        </button>
      ))}
      <p className="text-[10.5px] text-mist-500">
        {clips.filter((c) => c.track === 'text').length} text clips on the timeline.
      </p>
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
  const apply = useStudio((s) => s.applyTransition)
  const target = clip && clip.track === 'video' ? clip : null
  return (
    <div className="space-y-2">
      {!target ? (
        <p className="text-[11px] text-mist-500">Select a Video / Photo clip to apply a transition.</p>
      ) : (
        <p className="text-[11px] text-mist-500">
          Transition into <span className="text-mist-100">{target.name}</span>
        </p>
      )}
      {TRANSITIONS.map((t) => (
        <button
          key={t.id}
          disabled={!target}
          onClick={() => {
            if (!target) return
            apply(target.id, t.id)
            onStatus(`Transition ${t.label}`)
          }}
          className={cn(
            'flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left disabled:opacity-40',
            target?.transitionIn.kind === t.id ? 'border-accent bg-accent/10' : 'border-line bg-elev hover:border-line-strong'
          )}
        >
          <span className="text-[12px] text-mist-100">{t.label}</span>
          <span className="text-[10px] text-mist-500">{t.hint}</span>
        </button>
      ))}
      <p className="text-[10.5px] text-mist-500">Transitions fade in from the clip start in both preview and export.</p>
      <span className="hidden">{clips.length}</span>
    </div>
  )
}

function FiltersTab({ clips, onStatus }: { clips: Clip[]; onStatus: (s: string) => void }): React.ReactNode {
  const clip = useSelectedClip()
  const apply = useStudio((s) => s.applyFilter)
  const target = clip && clip.track === 'video' ? clip : null
  return (
    <div className="space-y-2">
      {!target ? (
        <p className="text-[11px] text-mist-500">Select a Video / Photo clip to apply a filter.</p>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        {FILTER_PRESETS.map((f) => (
          <button
            key={f.id}
            disabled={!target}
            onClick={() => {
              if (!target) return
              apply(target.id, f.id)
              onStatus(`Filter ${f.label}`)
            }}
            className={cn(
              'rounded-lg border p-2 text-left disabled:opacity-40',
              target?.adjust.filterPreset === f.id ? 'border-accent bg-accent/10' : 'border-line bg-elev hover:border-line-strong'
            )}
          >
            <div className="mb-1 h-8 w-full rounded" style={{ background: swatch(f.id) }} />
            <div className="text-[11px] text-mist-100">{f.label}</div>
          </button>
        ))}
      </div>
      <span className="hidden">{clips.length}</span>
    </div>
  )
}

function swatch(id: string): string {
  switch (id) {
    case 'cinematic':
      return 'linear-gradient(135deg,#1b2a3a,#0e1a26)'
    case 'warm':
      return 'linear-gradient(135deg,#f0a35e,#b4541f)'
    case 'cool':
      return 'linear-gradient(135deg,#5aa9e6,#1f4b7a)'
    case 'noir':
      return 'linear-gradient(135deg,#e6e6e6,#111111)'
    case 'vivid':
      return 'linear-gradient(135deg,#ff5f6d,#ffc371)'
    case 'vintage':
      return 'linear-gradient(135deg,#c9a27a,#6b5334)'
    default:
      return 'linear-gradient(135deg,#3a4250,#1b1f27)'
  }
}

function AdjustTab({ clips, onStatus }: { clips: Clip[]; onStatus: (s: string) => void }): React.ReactNode {
  const clip = useSelectedClip()
  const updateClip = useStudio((s) => s.updateClip)
  if (!clip) {
    return <p className="text-[11px] text-mist-500">Select a clip to adjust brightness, contrast and colour.</p>
  }
  const patchAdjust = (key: 'brightness' | 'contrast' | 'saturation', v: number): void =>
    updateClip(clip.id, { adjust: { ...clip.adjust, [key]: v } })
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-line bg-elev px-2.5 py-2">
        <div className="truncate text-[11.5px] text-mist-100">{clip.name || 'Clip'}</div>
        <div className="text-[10px] text-mist-500">{clip.kind} clip</div>
      </div>
      <Slider label="Brightness" value={clip.adjust.brightness} min={-1} max={1} onChange={(v) => patchAdjust('brightness', v)} />
      <Slider label="Contrast" value={clip.adjust.contrast} min={-1} max={1} onChange={(v) => patchAdjust('contrast', v)} />
      <Slider label="Saturation" value={clip.adjust.saturation} min={0} max={3} format={(v) => v.toFixed(2)} onChange={(v) => patchAdjust('saturation', v)} />
      <Slider label="Opacity" value={clip.opacity} min={0} max={1} onChange={(v) => updateClip(clip.id, { opacity: v })} />
      <button
        className="cc-btn w-full justify-center"
        onClick={() => {
          updateClip(clip.id, { adjust: { brightness: 0, contrast: 0, saturation: 1, filterPreset: 'none' }, opacity: 1 })
          onStatus('Adjustments reset')
        }}
      >
        <RotateCcw size={13} />
        Reset
      </button>
      <span className="hidden">{clips.length}</span>
    </div>
  )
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
