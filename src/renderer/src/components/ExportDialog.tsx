import { useEffect, useMemo, useRef, useState } from 'react'
import { FolderOpen, FileOutput } from 'lucide-react'
import { useStudio, durationMs } from '../store'
import { ratioOf } from '../types'
import { buildPlan } from '../lib/plan'
import { safeFileName, timecode } from '../lib/format'
import { Field, Modal } from './ui'
import { cn } from '../lib/utils'

export type ExportPhase = 'idle' | 'rendering' | 'done' | 'error' | 'cancelled'

const QUALITY: Array<{ id: string; label: string; crf: number; hint: string }> = [
  { id: 'high', label: 'High', crf: 18, hint: 'Best quality, larger file' },
  { id: 'balanced', label: 'Balanced', crf: 20, hint: 'Good quality and size' },
  { id: 'small', label: 'Smaller', crf: 24, hint: 'Smallest file' }
]

export default function ExportDialog(p: {
  onClose: () => void
  onStatus: (s: string) => void
  onPhase?: (phase: ExportPhase) => void
  muted: boolean
}): React.ReactNode {
  const clips = useStudio((s) => s.clips)
  const media = useStudio((s) => s.media)
  const project = useStudio((s) => s.project)
  const trackFlags = useStudio((s) => s.trackFlags)
  const laneFlags = useStudio((s) => s.laneFlags)
  const rangeInMs = useStudio((s) => s.rangeInMs)
  const rangeOutMs = useStudio((s) => s.rangeOutMs)

  const r = ratioOf(project.ratio)
  const totalMs = durationMs(clips)
  const hasMarkedRange = rangeInMs != null && rangeOutMs != null && rangeOutMs > rangeInMs

  const [output, setOutput] = useState('')
  const [quality, setQuality] = useState('balanced')
  const [exportScope, setExportScope] = useState<'full' | 'range'>(hasMarkedRange ? 'range' : 'full')
  const [busy, setBusy] = useState(false)
  const [ratioDone, setRatioDone] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)
  const exportId = useRef<string | null>(null)
  const crf = QUALITY.find((q) => q.id === quality)?.crf ?? 20

  const useRange = hasMarkedRange && exportScope === 'range'
  const effectiveDurationMs = useRange ? rangeOutMs! - rangeInMs! : totalMs

  const suggested = `${safeFileName(project.name)}-export.mp4`
  const folder = output ? output.slice(0, output.lastIndexOf('/')) : 'Not set — choose an output file'

  const plan = useMemo(
    () =>
      buildPlan({
        output,
        ratio: project.ratio,
        fps: project.fps,
        backgroundColor: project.backgroundColor,
        clips,
        media,
        trackFlags,
        laneFlags,
        muted: p.muted,
        crf,
        rangeStartMs: useRange ? rangeInMs : null,
        rangeEndMs: useRange ? rangeOutMs : null
      }),
    [output, project, clips, media, trackFlags, laneFlags, p.muted, crf, useRange, rangeInMs, rangeOutMs]
  )

  useEffect(() => {
    return window.craftcut.onExportProgress((pr) => {
      if (exportId.current && pr.id !== exportId.current) return
      setRatioDone(pr.ratio)
      if (pr.status === 'done') {
        setBusy(false)
        p.onPhase?.('done')
        setResult({ ok: true, message: `Exported to ${pr.message ?? output}` })
        p.onStatus('Export finished')
      } else if (pr.status === 'error') {
        setBusy(false)
        p.onPhase?.('error')
        setResult({ ok: false, message: pr.message ?? 'unknown error' })
        p.onStatus('Export failed')
      } else if (pr.status === 'cancelled') {
        setBusy(false)
        p.onPhase?.('cancelled')
        setResult({ ok: false, message: 'Cancelled' })
        p.onStatus('Export cancelled')
      }
    })
  }, [p, output])

  useEffect(() => {
    if (!busy) return
    const t0 = performance.now()
    const id = window.setInterval(() => setElapsed((performance.now() - t0) / 1000), 200)
    return () => window.clearInterval(id)
  }, [busy])

  const chooseOutput = async (): Promise<string | null> => {
    const picked = await window.craftcut.pickOutput(output || suggested)
    if (picked) setOutput(picked)
    return picked
  }

  const start = async (): Promise<void> => {
    if (busy) return
    setResult(null)
    let target = output
    if (!target) {
      const picked = await chooseOutput()
      if (!picked) {
        p.onStatus('Export cancelled')
        return
      }
      target = picked
    }
    setBusy(true)
    setRatioDone(0)
    setElapsed(0)
    p.onPhase?.('rendering')
    const fullPlan = { ...plan, output: target }
    const res = await window.craftcut.exportStart(fullPlan)
    if (!res.ok) {
      setBusy(false)
      p.onPhase?.('error')
      setResult({ ok: false, message: res.error ?? 'could not start' })
      return
    }
    exportId.current = res.id
  }

  const cancel = (): void => {
    if (exportId.current) void window.craftcut.exportCancel(exportId.current)
  }

  return (
    <Modal
      title="Export MP4"
      subtitle={`${r.width}×${r.height} · ${project.fps} fps · ${timecode(effectiveDurationMs, project.fps)} · H.264 + AAC`}
      onClose={busy ? () => undefined : p.onClose}
      footer={
        <>
          {result?.ok ? (
            <button className="cc-btn" onClick={() => void window.craftcut.openPath(result.message.replace(/^Exported to /, ''))}>
              <FolderOpen size={14} />
              Open Output Folder
            </button>
          ) : null}
          <button className="cc-btn" onClick={p.onClose} disabled={busy}>
            Close
          </button>
          {busy ? (
            <button className="cc-btn" onClick={cancel}>
              Cancel
            </button>
          ) : (
            <button className="cc-btn cc-btn-primary" onClick={() => void start()} disabled={plan.video.length === 0 && plan.overlays.length === 0}>
              Render MP4
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <Field label="File name">
          <div className="flex gap-2">
            <input className="cc-field" value={output || suggested} onChange={(e) => setOutput(e.target.value)} />
            <button className="cc-btn shrink-0" onClick={() => void chooseOutput()}>
              <FolderOpen size={14} />
              Browse
            </button>
          </div>
        </Field>

        <div className="rounded-xl border border-line bg-elev p-3">
          <div className="cc-label mb-1">Output folder</div>
          <div className="truncate font-mono text-[12px] text-mist-300" title={folder}>
            {folder}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-line bg-elev p-3">
            <div className="cc-label mb-1">Resolution</div>
            <div className="tnum font-mono text-[13px] font-medium text-mist-100">
              {r.width} × {r.height}
            </div>
            <div className="text-[11px] text-mist-500">{r.label}</div>
          </div>
          <div className="rounded-xl border border-line bg-elev p-3">
            <div className="cc-label mb-1">Duration</div>
            <div className="tnum font-mono text-[13px] font-medium text-mist-100">{timecode(effectiveDurationMs, project.fps)}</div>
            <div className="text-[11px] text-mist-500">
              {plan.video.length} video · {plan.overlays.length} text · {plan.audio.length} audio
            </div>
          </div>
        </div>

        {hasMarkedRange ? (
          <div>
            <div className="cc-label mb-2">Export range</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setExportScope('full')}
                className={cn(
                  'rounded-xl border p-3 text-left transition-colors',
                  exportScope === 'full' ? 'border-accent bg-hover' : 'border-line bg-elev hover:border-line-strong'
                )}
              >
                <div className="text-[12px] font-medium text-mist-100">Full timeline</div>
                <div className="tnum font-mono text-[11px] text-mist-500">{timecode(totalMs, project.fps)}</div>
              </button>
              <button
                onClick={() => setExportScope('range')}
                className={cn(
                  'rounded-xl border p-3 text-left transition-colors',
                  exportScope === 'range' ? 'border-accent bg-hover' : 'border-line bg-elev hover:border-line-strong'
                )}
              >
                <div className="text-[12px] font-medium text-mist-100">Marked range (I – O)</div>
                <div className="tnum font-mono text-[11px] text-mist-500">
                  {timecode(rangeInMs!, project.fps)} – {timecode(rangeOutMs!, project.fps)}
                </div>
              </button>
            </div>
          </div>
        ) : null}

        <div>
          <div className="cc-label mb-2">Quality (CRF)</div>
          <div className="grid grid-cols-3 gap-2">
            {QUALITY.map((q) => (
              <button
                key={q.id}
                onClick={() => setQuality(q.id)}
                className={cn(
                  'rounded-xl border p-3 text-left transition-colors',
                  quality === q.id ? 'border-accent bg-hover' : 'border-line bg-elev hover:border-line-strong'
                )}
              >
                <div className="text-[12px] font-medium text-mist-100">{q.label}</div>
                <div className="font-mono text-[11px] text-mist-500">CRF {q.crf}</div>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="cc-label">Progress</span>
            <span className="tnum font-mono text-[12px] text-mist-300">
              {Math.round(ratioDone * 100)}% · {elapsed.toFixed(1)}s
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-shell">
            <div className="h-full bg-accent transition-[width]" style={{ width: `${Math.round(ratioDone * 100)}%` }} />
          </div>
        </div>

        {result ? (
          <div className={cn('flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px]', result.ok ? 'border-ok/40 text-ok' : 'border-danger/40 text-danger')}>
            <FileOutput size={14} />
            <span className="truncate">{result.message}</span>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
