import { useState } from 'react'
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react'
import type { AppSettings, FfmpegStatus } from '../../../preload/index'
import { Modal } from './ui'
import { cn } from '../lib/utils'

export default function SettingsDialog({
  value,
  onClose,
  onSave
}: {
  value: AppSettings
  onClose: () => void
  onSave: (next: AppSettings) => void
}): React.ReactNode {
  const [draft, setDraft] = useState<AppSettings>(value)
  const [status, setStatus] = useState<FfmpegStatus | null>(null)
  const [checking, setChecking] = useState(false)

  const check = async (): Promise<void> => {
    setChecking(true)
    try {
      setStatus(await window.craftcut.ffmpegStatus())
    } finally {
      setChecking(false)
    }
  }

  const modeHint =
    draft.ffmpegMode === 'bundled'
      ? 'Uses the FFmpeg bundled inside CraftCut'
      : 'Uses the FFmpeg installed on this machine'

  return (
    <Modal
      title="Settings"
      subtitle="FFmpeg engine"
      onClose={onClose}
      width="w-[540px]"
      footer={
        <>
          <button className="cc-btn" onClick={onClose}>
            Cancel
          </button>
          <button className="cc-btn cc-btn-primary" onClick={() => onSave(draft)}>
            Save settings
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-2">
          <span className="cc-label">FFmpeg source</span>
          <div className="grid grid-cols-2 gap-2">
            {(['bundled', 'system'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setDraft({ ...draft, ffmpegMode: mode })}
                className={cn(
                  'rounded-xl border p-3 text-left transition-colors',
                  draft.ffmpegMode === mode ? 'border-accent bg-hover' : 'border-line bg-elev hover:border-line-strong'
                )}
              >
                <div className="text-[12px] font-medium text-mist-100">{mode === 'bundled' ? 'Bundled static' : 'System'}</div>
                <div className="font-mono text-[11px] text-mist-500">{mode === 'bundled' ? 'ffmpeg-static / ffprobe-static' : 'this machine'}</div>
              </button>
            ))}
          </div>
          <span className="text-[12px] text-mist-500">{modeHint}</span>
        </div>

        {draft.ffmpegMode === 'system' ? (
          <>
            <label className="flex flex-col gap-1.5">
              <span className="cc-label">ffmpeg path</span>
              <input
                className="cc-field font-mono text-[11px]"
                value={draft.systemFfmpegPath}
                spellCheck={false}
                placeholder="/usr/bin/ffmpeg"
                onChange={(e) => setDraft({ ...draft, systemFfmpegPath: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="cc-label">ffprobe path</span>
              <input
                className="cc-field font-mono text-[11px]"
                value={draft.systemFfprobePath}
                spellCheck={false}
                placeholder="/usr/bin/ffprobe"
                onChange={(e) => setDraft({ ...draft, systemFfprobePath: e.target.value })}
              />
            </label>
          </>
        ) : null}

        <div className="rounded-xl border border-line bg-elev p-3">
          <div className="flex items-center justify-between">
            <span className="cc-label">Engine check</span>
            <button className="cc-btn" onClick={() => void check()} disabled={checking}>
              <RefreshCw size={16} strokeWidth={1.5} className={checking ? 'animate-spin' : ''} />
              Check
            </button>
          </div>
          {status ? (
            <div className="mt-3 flex items-start gap-2 text-[12px]">
              {status.ok ? <CheckCircle2 size={16} strokeWidth={1.5} className="mt-0.5 text-ok" /> : <XCircle size={16} strokeWidth={1.5} className="mt-0.5 text-danger" />}
              <div className="min-w-0">
                <div className={status.ok ? 'text-ok' : 'text-danger'}>
                  {status.ok ? `FFmpeg ${status.version}` : `Not found: ${status.error ?? 'unknown'}`}
                </div>
                <div className="truncate font-mono text-[11px] text-mist-500">{status.path || status.mode}</div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </Modal>
  )
}
