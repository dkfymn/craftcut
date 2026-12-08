import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Move,
  RotateCcw,
  Scissors,
  Trash2
} from 'lucide-react'
import { useStudio, durationMs, type Clip } from '../store'
import { RATIOS, type RatioId, type Fps } from '../types'
import { FONT_FAMILIES, TEXT_ALIGNS, TRANSITIONS } from '../lib/presets'
import { clampTransitionMs, TRANSITION_MAX_MS, TRANSITION_MIN_MS } from '../lib/transitions'
import { durationLabel, timecode } from '../lib/format'
import { Field, NumField, Section, Seg, Slider } from './ui'
import { cn } from '../lib/utils'

type VTabs = 'basic' | 'speed' | 'audio' | 'adjust'
type TTabs = 'text' | 'style'

export default function Inspector({ onStatus }: { onStatus: (s: string) => void }): React.ReactNode {
  const clips = useStudio((s) => s.clips)
  const selection = useStudio((s) => s.selection)
  const clip = clips.find((c) => c.id === selection) ?? null

  return (
    <aside className="flex h-full min-h-0 flex-col border-l border-line bg-panel">
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-line px-4">
        <span className="text-[12px] font-medium text-mist-100">
          {clip ? 'Clip' : 'Project'}
        </span>
        {clip ? (
          <span className="tnum font-mono text-[12px] text-mist-500">
            {clip.track} · L{clip.layer}
          </span>
        ) : (
          <span className="font-mono text-[12px] text-mist-500">Settings</span>
        )}
      </div>
      <div className="cc-scroll min-h-0 flex-1 overflow-y-auto p-4">
        {clip ? <ClipInspector clip={clip} onStatus={onStatus} /> : <ProjectSettings />}
      </div>
    </aside>
  )
}

function ProjectSettings(): React.ReactNode {
  const project = useStudio((s) => s.project)
  const setProject = useStudio((s) => s.setProject)
  const clips = useStudio((s) => s.clips)
  const media = useStudio((s) => s.media)
  const r = RATIOS.find((x) => x.id === project.ratio) ?? RATIOS[0]

  return (
    <div className="space-y-5">
      <Field label="Project name">
        <input
          className="cc-field h-8"
          value={project.name}
          onChange={(e) => setProject({ name: e.target.value })}
        />
      </Field>

      <Section title="Aspect ratio">
        <div className="grid grid-cols-2 gap-2">
          {RATIOS.map((opt) => (
            <button
              key={opt.id}
              onClick={() => setProject({ ratio: opt.id as RatioId })}
              className={cn(
                'flex items-center gap-2 rounded-lg border p-2.5 text-left transition-colors',
                project.ratio === opt.id
                  ? 'border-accent bg-hover text-mist-100'
                  : 'border-line bg-elev hover:border-line-strong'
              )}
            >
              <span
                className="shrink-0 rounded-[2px] border border-line-strong bg-shell"
                style={{ width: 20, height: Math.round((20 * opt.height) / opt.width) }}
              />
              <span>
                <span className="block text-[12px] font-medium text-mist-100">{opt.short}</span>
                <span className="tnum font-mono block text-[11px] text-mist-500">
                  {opt.width}×{opt.height}
                </span>
              </span>
            </button>
          ))}
        </div>
        <div className="tnum font-mono rounded-lg border border-line bg-elev px-3 py-2 text-[12px] text-mist-300">
          Output {r.width} × {r.height}
        </div>
      </Section>

      <Section title="Frame rate">
        <Seg
          value={String(project.fps)}
          options={[24, 30, 60].map((f) => ({ id: String(f), label: `${f} fps` }))}
          onChange={(v) => setProject({ fps: Number(v) as Fps })}
        />
      </Section>

      <Section title="Canvas backdrop">
        <Seg
          value={project.backgroundMode ?? 'solid'}
          options={[
            { id: 'solid', label: 'Solid' },
            { id: 'blur', label: 'Blurred fill' }
          ]}
          onChange={(v) => setProject({ backgroundMode: v as 'solid' | 'blur' })}
        />
        {(project.backgroundMode ?? 'solid') === 'solid' ? (
          <Field label="Background colour">
            <span className="flex items-center gap-2">
              <input
                type="color"
                className="h-8 w-10"
                value={project.backgroundColor}
                onChange={(e) => setProject({ backgroundColor: e.target.value })}
              />
              <input
                className="cc-field tnum font-mono h-8 flex-1"
                value={project.backgroundColor}
                onChange={(e) => setProject({ backgroundColor: e.target.value })}
              />
            </span>
          </Field>
        ) : (
          <p className="text-[12px] text-mist-500">
            Fills letterbox and pillarbox edges with a blurred frame for vertical edits
          </p>
        )}
      </Section>

      <Section title="Summary">
        <div className="space-y-1.5 rounded-lg border border-line bg-elev p-3 text-[12px] text-mist-300">
          <Row label="Media items" value={String(media.length)} />
          <Row label="Timeline clips" value={String(clips.length)} />
          <Row label="Duration" value={durationLabel(durationMs(clips))} />
          <Row
            label="Video / Text / Audio"
            value={`${clips.filter((c) => c.track === 'video').length} / ${clips.filter((c) => c.track === 'text').length} / ${clips.filter((c) => c.track === 'audio').length}`}
          />
        </div>
      </Section>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }): React.ReactNode {
  return (
    <div className="flex items-center justify-between">
      <span className="text-mist-500">{label}</span>
      <span className="tnum text-mist-100">{value}</span>
    </div>
  )
}

function ClipInspector({ clip, onStatus }: { clip: Clip; onStatus: (s: string) => void }): React.ReactNode {
  const updateClip = useStudio((s) => s.updateClip)
  const removeClip = useStudio((s) => s.removeClip)
  const duplicate = useStudio((s) => s.duplicate)
  const splitClip = useStudio((s) => s.splitClip)
  const playheadMs = useStudio((s) => s.playheadMs)
  const setPlayhead = useStudio((s) => s.setPlayhead)

  const [vtab, setVtab] = useState<VTabs>('basic')
  const [ttab, setTtab] = useState<TTabs>('text')
  const [sub, setSub] = useState<'basic' | 'transitions'>('basic')
  useEffect(() => {
    if (clip.track === 'text') setTtab('text')
    else setVtab('basic')
  }, [clip.track])

  const patch = (p: Partial<Clip>): void => updateClip(clip.id, p)
  const patchAdjust = (
    key: 'brightness' | 'contrast' | 'saturation' | 'temperature',
    v: number
  ): void => patch({ adjust: { ...clip.adjust, [key]: v } })

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-line bg-elev px-2.5 py-2">
        <div className="truncate text-[12px] text-mist-100">{clip.name}</div>
        <div className="tnum text-[10px] text-mist-500">
          {timecode(clip.startMs)} → {timecode(clip.startMs + clip.durationMs)}
        </div>
      </div>

      {clip.track === 'text' ? (
        <Seg value={ttab} options={[{ id: 'text', label: 'Text' }, { id: 'style', label: 'Style' }]} onChange={setTtab} />
      ) : clip.track === 'audio' ? null : (
        <Seg
          value={vtab}
          options={[
            { id: 'basic', label: 'Basic' },
            { id: 'speed', label: 'Speed' },
            { id: 'audio', label: 'Audio' },
            { id: 'adjust', label: 'Adjust' }
          ]}
          onChange={setVtab}
        />
      )}

      {clip.track === 'text' && ttab === 'text' && <TextTab clip={clip} patch={patch} />}
      {clip.track === 'text' && ttab === 'style' && <StyleTab clip={clip} patch={patch} />}

      {clip.track === 'video' && vtab === 'basic' ? (
        <>
          <Seg
            value={sub}
            options={[
              { id: 'basic', label: 'Basic' },
              { id: 'transitions', label: 'Transitions' }
            ]}
            onChange={setSub}
          />
          {sub === 'basic' ? <BasicTab clip={clip} patch={patch} /> : <TransitionPanel clip={clip} onStatus={onStatus} />}
        </>
      ) : null}
      {clip.track === 'video' && vtab === 'speed' && <SpeedTab clip={clip} patch={patch} />}
      {clip.track === 'video' && vtab === 'audio' && <AudioTab clip={clip} patch={patch} />}
      {clip.track === 'video' && vtab === 'adjust' && (
        <AdjustTab clip={clip} patchAdjust={patchAdjust} patch={patch} />
      )}

      {clip.track === 'audio' && <AudioClipTab clip={clip} patch={patch} />}

      <div className="flex flex-col gap-2 pt-2">
        <button
          className="cc-btn justify-center"
          onClick={() => {
            splitClip(clip.id, playheadMs)
            onStatus(`Split at ${timecode(playheadMs)}`)
          }}
        >
          <Scissors size={16} strokeWidth={1.5} />
          Split at playhead
        </button>
        <div className="flex gap-2">
          <button className="cc-btn flex-1 justify-center" onClick={() => setPlayhead(clip.startMs)}>
            Go to start
          </button>
          <button
            className="cc-btn flex-1 justify-center"
            onClick={() => {
              duplicate(clip.id)
              onStatus('Clip duplicated')
            }}
          >
            <Copy size={16} strokeWidth={1.5} />
            Duplicate
          </button>
        </div>
        <button
          className="cc-btn justify-center border-danger/40 text-danger hover:border-danger"
          onClick={() => {
            removeClip(clip.id)
            onStatus('Clip deleted')
          }}
        >
          <Trash2 size={16} strokeWidth={1.5} />
          Delete clip
        </button>
      </div>
    </div>
  )
}

function ResetButton({ onClick }: { onClick: () => void }): React.ReactNode {
  return (
    <button className="cc-btn w-full justify-center" onClick={onClick}>
      <RotateCcw size={16} strokeWidth={1.5} />
      Reset
    </button>
  )
}

function BasicTab({ clip, patch }: { clip: Clip; patch: (p: Partial<Clip>) => void }): React.ReactNode {
  const uniformScale = useStudio((s) => s.uniformScale)
  const toggleUniformScale = useStudio((s) => s.toggleUniformScale)
  return (
    <div className="space-y-3">
      <Section
        title="Transform"
        right={
          <button
            className={cn('cc-pill', uniformScale && 'active')}
            onClick={toggleUniformScale}
            title="Lock aspect ratio while resizing"
          >
            {uniformScale ? 'Uniform' : 'Free'}
          </button>
        }
      >
        <Slider label="Scale" value={clip.scale} min={0.1} max={4} step={0.01} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => patch({ scale: v })} />
        {!uniformScale ? (
          <div className="grid grid-cols-2 gap-2">
            <NumField label="Width" value={clip.scaleX ?? 1} min={0.1} max={10} step={0.01} suffix="×" compact onChange={(v) => patch({ scaleX: v })} />
            <NumField label="Height" value={clip.scaleY ?? 1} min={0.1} max={10} step={0.01} suffix="×" compact onChange={(v) => patch({ scaleY: v })} />
          </div>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <NumField label="Position X" value={clip.x} min={-50} max={150} step={0.5} suffix="%" compact onChange={(v) => patch({ x: v })} />
          <NumField label="Position Y" value={clip.y} min={-50} max={150} step={0.5} suffix="%" compact onChange={(v) => patch({ y: v })} />
        </div>
        <AlignRow value={clip} patch={patch} />
        <Slider label="Rotation" value={clip.rotation} min={-180} max={180} step={1} format={(v) => `${v.toFixed(0)}°`} onChange={(v) => patch({ rotation: v })} />
        <Slider label="Opacity" value={clip.opacity} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => patch({ opacity: v })} />
        <div className="flex gap-2">
          <button
            className={cn('cc-btn flex-1 justify-center', clip.flipH && 'border-accent text-accent-2')}
            onClick={() => patch({ flipH: !clip.flipH })}
          >
            <FlipHorizontal2 size={16} strokeWidth={1.5} />
            Mirror
          </button>
          <button
            className={cn('cc-btn flex-1 justify-center', clip.flipV && 'border-accent text-accent-2')}
            onClick={() => patch({ flipV: !clip.flipV })}
          >
            <FlipVertical2 size={16} strokeWidth={1.5} />
            Flip V
          </button>
        </div>
      </Section>
      <Section title="Trim (source)">
        <NumField label="Trim Start" value={clip.trimStartMs} min={0} max={Math.max(0, clip.trimEndMs - 100)} step={10} suffix="ms" precision={0} onChange={(v) => patch({ trimStartMs: v })} />
        <NumField label="Trim End" value={clip.trimEndMs} min={clip.trimStartMs + 100} max={clip.trimEndMs + 600000} step={10} suffix="ms" precision={0} onChange={(v) => patch({ trimEndMs: v })} />
        <NumField label="Timeline Length" value={clip.durationMs} min={100} max={3600000} step={10} suffix="ms" precision={0} onChange={(v) => patch({ durationMs: v })} />
      </Section>
      <ResetButton onClick={() => patch({ scale: 1, scaleX: 1, scaleY: 1, x: 50, y: 50, rotation: 0, opacity: 1, flipH: false, flipV: false })} />
    </div>
  )
}

/** Quick alignment buttons: frame edges, centre and thirds. */
function AlignRow({ value, patch }: { value: Clip; patch: (p: Partial<Clip>) => void }): React.ReactNode {
  const spots: Array<{ label: string; x: number; y: number; icon: React.ReactNode }> = [
    { label: 'Top left', x: 25, y: 25, icon: <ArrowUpLeft size={16} strokeWidth={1.5} /> },
    { label: 'Top centre', x: 50, y: 16, icon: <ArrowUp size={16} strokeWidth={1.5} /> },
    { label: 'Top right', x: 75, y: 25, icon: <ArrowUpRight size={16} strokeWidth={1.5} /> },
    { label: 'Left', x: 25, y: 50, icon: <ArrowLeft size={16} strokeWidth={1.5} /> },
    { label: 'Centre', x: 50, y: 50, icon: <Move size={16} strokeWidth={1.5} /> },
    { label: 'Right', x: 75, y: 50, icon: <ArrowRight size={16} strokeWidth={1.5} /> },
    { label: 'Bottom left', x: 25, y: 75, icon: <ArrowDownLeft size={16} strokeWidth={1.5} /> },
    { label: 'Bottom centre', x: 50, y: 84, icon: <ArrowDown size={16} strokeWidth={1.5} /> },
    { label: 'Bottom right', x: 75, y: 75, icon: <ArrowDownRight size={16} strokeWidth={1.5} /> }
  ]
  const active = (s: { x: number; y: number }): boolean =>
    Math.abs(value.x - s.x) < 0.6 && Math.abs(value.y - s.y) < 0.6
  return (
    <div className="grid grid-cols-3 gap-1">
      {spots.map((s) => (
        <button
          key={s.label}
          className={cn('cc-icon-btn h-[26px] w-full', active(s) && 'active')}
          title={`Align ${s.label.toLowerCase()}`}
          onClick={() => patch({ x: s.x, y: s.y })}
        >
          {s.icon}
        </button>
      ))}
    </div>
  )
}

/** In / Out transition editor for a video or photo clip. */
function TransitionPanel({ clip, onStatus }: { clip: Clip; onStatus: (s: string) => void }): React.ReactNode {
  const apply = useStudio((s) => s.applyTransition)
  const setDuration = useStudio((s) => s.setTransitionDuration)
  const setHover = useStudio((s) => s.setHoverPreview)
  const [dir, setDir] = useState<'in' | 'out'>('in')
  const active = dir === 'out' ? clip.transitionOut : clip.transitionIn
  const clamped = clampTransitionMs(active.durationMs, clip.durationMs)

  return (
    <div className="space-y-3">
      <Seg
        value={dir}
        options={[
          { id: 'in', label: 'In' },
          { id: 'out', label: 'Out' }
        ]}
        onChange={setDir}
      />
      <Section title={`${dir === 'in' ? 'In' : 'Out'} duration`}>
        <Slider
          label="Length"
          value={clamped}
          min={TRANSITION_MIN_MS}
          max={TRANSITION_MAX_MS}
          step={100}
          format={(v) => `${(v / 1000).toFixed(1)}s`}
          onChange={(v) => setDuration(clip.id, dir, v)}
        />
        <NumField
          label="Seconds"
          value={clamped / 1000}
          min={0.1}
          max={3}
          step={0.1}
          suffix="s"
          precision={1}
          onChange={(v) => setDuration(clip.id, dir, v * 1000)}
        />
      </Section>
      <Section title="Type">
        <div className="grid grid-cols-2 gap-1.5">
          {TRANSITIONS.map((t) => (
            <button
              key={t.id}
              onMouseEnter={() => setHover({ kind: 'transition', clipId: clip.id, transition: t.id, dir })}
              onMouseLeave={() => setHover(null)}
              onClick={() => {
                apply(clip.id, t.id, dir)
                onStatus(`${dir === 'in' ? 'In' : 'Out'} transition: ${t.label}`)
              }}
              className={cn(
                'rounded-md border px-2 py-1.5 text-[11px] text-left transition-colors',
                active.type === t.id ? 'border-accent bg-hover text-accent-2' : 'border-line bg-elev text-mist-100 hover:border-line-strong'
              )}
              title={t.hint}
            >
              {t.label}
            </button>
          ))}
        </div>
      </Section>
    </div>
  )
}

const SPEEDS = [0.5, 1, 1.5, 2]

function SpeedTab({ clip, patch }: { clip: Clip; patch: (p: Partial<Clip>) => void }): React.ReactNode {
  return (
    <div className="space-y-3">
      <Section title="Playback Speed">
        <Slider label="Speed" value={clip.speed} min={0.25} max={4} step={0.05} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => patch({ speed: v })} />
        <div className="flex gap-1">
          {SPEEDS.map((s) => (
            <button
              key={s}
              className={cn('cc-pill flex-1 text-center', Math.abs(clip.speed - s) < 0.01 && 'active')}
              onClick={() => patch({ speed: s })}
            >
              {s}×
            </button>
          ))}
        </div>
      </Section>
      <p className="text-[10.5px] text-mist-500">
        Speed applies to preview playback and to the exported video (setpts / atempo).
      </p>
    </div>
  )
}

function AudioTab({ clip, patch }: { clip: Clip; patch: (p: Partial<Clip>) => void }): React.ReactNode {
  return (
    <div className="space-y-3">
      <Section title="Clip Audio">
        <Slider label="Volume" value={clip.volume} min={0} max={2} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => patch({ volume: v })} />
        <label className="flex items-center justify-between">
          <span className="cc-label">Mute clip</span>
          <input type="checkbox" checked={clip.muted} onChange={(e) => patch({ muted: e.target.checked })} />
        </label>
      </Section>
      <Section title="Fades">
        <NumField label="Fade In" value={clip.fadeInMs} min={0} max={60000} step={50} suffix="ms" precision={0} onChange={(v) => patch({ fadeInMs: v })} />
        <NumField label="Fade Out" value={clip.fadeOutMs} min={0} max={60000} step={50} suffix="ms" precision={0} onChange={(v) => patch({ fadeOutMs: v })} />
      </Section>
    </div>
  )
}

function AdjustTab({
  clip,
  patch,
  patchAdjust
}: {
  clip: Clip
  patchAdjust: (k: 'brightness' | 'contrast' | 'saturation' | 'temperature', v: number) => void
  patch: (p: Partial<Clip>) => void
}): React.ReactNode {
  return (
    <div className="space-y-3">
      <Section title="Colour">
        <Slider label="Brightness" value={clip.adjust.brightness} min={-1} max={1} onChange={(v) => patchAdjust('brightness', v)} />
        <Slider label="Contrast" value={clip.adjust.contrast} min={-1} max={1} onChange={(v) => patchAdjust('contrast', v)} />
        <Slider label="Saturation" value={clip.adjust.saturation} min={0} max={3} onChange={(v) => patchAdjust('saturation', v)} />
        <Slider
          label="Temperature"
          value={clip.adjust.temperature ?? 0}
          min={-1}
          max={1}
          format={(v) => (v > 0.02 ? `Warm ${Math.round(v * 100)}` : v < -0.02 ? `Cool ${Math.round(-v * 100)}` : 'Neutral')}
          onChange={(v) => patchAdjust('temperature', v)}
        />
      </Section>
      <ResetButton
        onClick={() => patch({ adjust: { brightness: 0, contrast: 0, saturation: 1, temperature: 0, filterPreset: 'none' } })}
      />
    </div>
  )
}

function TextTab({ clip, patch }: { clip: Clip; patch: (p: Partial<Clip>) => void }): React.ReactNode {
  return (
    <div className="space-y-3">
      <Section title="Content">
        <textarea
          className="cc-field h-[80px] resize-none py-1.5 leading-snug"
          value={clip.text}
          onChange={(e) => patch({ text: e.target.value })}
        />
      </Section>
      <Section title="Typography">
        <Field label="Font Family">
          <select className="cc-field" value={clip.fontFamily} onChange={(e) => patch({ fontFamily: e.target.value })}>
            {FONT_FAMILIES.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </Field>
        <NumField label="Font Size" value={clip.fontSize} min={8} max={400} step={1} suffix="px" precision={0} onChange={(v) => patch({ fontSize: v })} />
        <div className="flex items-center gap-1">
          <button className={cn('cc-pill flex-1 text-center font-bold', clip.bold && 'active')} onClick={() => patch({ bold: !clip.bold })}>
            B
          </button>
          <button className={cn('cc-pill flex-1 text-center italic', clip.italic && 'active')} onClick={() => patch({ italic: !clip.italic })}>
            I
          </button>
        </div>
        <Seg
          value={clip.align}
          options={TEXT_ALIGNS.map((a) => ({ id: a, label: a === 'left' ? 'Left' : a === 'center' ? 'Center' : 'Right' }))}
          onChange={(v) => patch({ align: v })}
        />
      </Section>
    </div>
  )
}

function StyleTab({ clip, patch }: { clip: Clip; patch: (p: Partial<Clip>) => void }): React.ReactNode {
  const uniformScale = useStudio((s) => s.uniformScale)
  const toggleUniformScale = useStudio((s) => s.toggleUniformScale)
  return (
    <div className="space-y-3">
      <Section title="Fill & Outline">
        <ColorRow label="Text Colour" value={clip.color} onChange={(v) => patch({ color: v })} />
        <ColorRow label="Outline Colour" value={clip.strokeColor} onChange={(v) => patch({ strokeColor: v })} />
        <Slider label="Outline Width" value={clip.strokeWidth} min={0} max={20} step={0.5} format={(v) => `${v.toFixed(1)}px`} onChange={(v) => patch({ strokeWidth: v })} />
      </Section>
      <Section title="Background Box">
        <ColorRow label="Box Colour" value={clip.bgColor} onChange={(v) => patch({ bgColor: v })} />
        <Slider label="Box Opacity" value={clip.bgOpacity} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => patch({ bgOpacity: v })} />
      </Section>
      <Section title="Layout" right={<button className={cn('cc-pill', uniformScale && 'active')} onClick={toggleUniformScale}>{uniformScale ? 'Uniform' : 'Free'}</button>}>
        <div className="grid grid-cols-2 gap-2">
          <NumField label="Position X" value={clip.x} min={-50} max={150} step={0.5} suffix="%" compact onChange={(v) => patch({ x: v })} />
          <NumField label="Position Y" value={clip.y} min={-50} max={150} step={0.5} suffix="%" compact onChange={(v) => patch({ y: v })} />
        </div>
        <AlignRow value={clip} patch={patch} />
        <Slider label="Scale" value={clip.scale} min={0.1} max={4} step={0.01} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => patch({ scale: v })} />
        {!uniformScale ? (
          <div className="grid grid-cols-2 gap-2">
            <NumField label="Width" value={clip.scaleX ?? 1} min={0.1} max={10} step={0.01} suffix="×" compact onChange={(v) => patch({ scaleX: v })} />
            <NumField label="Height" value={clip.scaleY ?? 1} min={0.1} max={10} step={0.01} suffix="×" compact onChange={(v) => patch({ scaleY: v })} />
          </div>
        ) : null}
        <Slider label="Opacity" value={clip.opacity} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => patch({ opacity: v })} />
        <div className="flex gap-2">
          <button className={cn('cc-btn flex-1 justify-center', clip.flipH && 'border-accent text-accent-2')} onClick={() => patch({ flipH: !clip.flipH })}><FlipHorizontal2 size={16} strokeWidth={1.5} />Mirror</button>
          <button className={cn('cc-btn flex-1 justify-center', clip.flipV && 'border-accent text-accent-2')} onClick={() => patch({ flipV: !clip.flipV })}><FlipVertical2 size={16} strokeWidth={1.5} />Flip V</button>
        </div>
      </Section>
    </div>
  )
}

function AudioClipTab({ clip, patch }: { clip: Clip; patch: (p: Partial<Clip>) => void }): React.ReactNode {
  return (
    <div className="space-y-3">
      <Section title="Level">
        <Slider label="Volume" value={clip.volume} min={0} max={2} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => patch({ volume: v })} />
        <label className="flex items-center justify-between">
          <span className="cc-label">Mute</span>
          <input type="checkbox" checked={clip.muted} onChange={(e) => patch({ muted: e.target.checked })} />
        </label>
      </Section>
      <Section title="Fades">
        <NumField label="Fade In" value={clip.fadeInMs} min={0} max={60000} step={50} suffix="ms" precision={0} onChange={(v) => patch({ fadeInMs: v })} />
        <NumField label="Fade Out" value={clip.fadeOutMs} min={0} max={60000} step={50} suffix="ms" precision={0} onChange={(v) => patch({ fadeOutMs: v })} />
      </Section>
      <Section title="Speed">
        <Slider label="Speed" value={clip.speed} min={0.25} max={4} step={0.05} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => patch({ speed: v })} />
      </Section>
      <Section title="Trim">
        <div className="tnum space-y-1 rounded-lg border border-line bg-elev px-2.5 py-2 text-[11px] text-mist-300">
          <Row label="Start" value={timecode(clip.startMs)} />
          <Row label="Length" value={durationLabel(clip.durationMs)} />
          <Row label="Source In" value={`${Math.round(clip.trimStartMs)}ms`} />
          <Row label="Source Out" value={`${Math.round(clip.trimEndMs)}ms`} />
        </div>
      </Section>
    </div>
  )
}

function ColorRow({
  label,
  value,
  onChange
}: {
  label: string
  value: string
  onChange: (v: string) => void
}): React.ReactNode {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="cc-label">{label}</span>
      <span className="flex items-center gap-2">
        <input type="color" className="h-6 w-9" value={value} onChange={(e) => onChange(e.target.value)} />
        <span className="tnum w-[62px] font-mono text-[10px] text-mist-300">{value}</span>
      </span>
    </div>
  )
}
