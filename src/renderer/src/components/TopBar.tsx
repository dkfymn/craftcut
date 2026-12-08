import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  Download,
  Keyboard,
  Menu as MenuIcon,
  Redo2,
  Save,
  Settings,
  Undo2
} from 'lucide-react'
import type { FfmpegStatus } from '../../../preload/index'
import { Tip } from './ui'

function Logo(): React.ReactNode {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
      <defs>
        <linearGradient id="cc-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22D3EE" />
          <stop offset="1" stopColor="#0891B2" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="28" height="28" rx="8" fill="url(#cc-logo)" />
      <path d="M12.5 10.5 L23 16 L12.5 21.5 Z" fill="#04222B" />
      <circle cx="9" cy="16" r="2" fill="#04222B" />
    </svg>
  )
}

export default function TopBar(p: {
  name: string
  dirty: boolean
  canUndo: boolean
  canRedo: boolean
  ffmpeg: FfmpegStatus | null
  onRename: (name: string) => void
  onNew: () => void
  onOpen: () => void
  onSave: () => void
  onUndo: () => void
  onRedo: () => void
  onShortcuts: () => void
  onSettings: () => void
  onExport: () => void
}): React.ReactNode {
  const [draft, setDraft] = useState(p.name)
  const [menuOpen, setMenuOpen] = useState(false)
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setDraft(p.name)
  }, [p.name])
  useEffect(() => {
    if (!menuOpen) return
    const close = (): void => setMenuOpen(false)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [menuOpen])

  const pill = p.ffmpeg
  const pillTone = !pill
    ? 'text-mist-500'
    : pill.ok
      ? 'text-ok'
      : 'text-danger'

  return (
    <header className="relative grid h-[44px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-line bg-panel/95 px-3 shadow-[0_1px_0_rgba(255,255,255,0.03)]">
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2 pr-1">
          <Logo />
          <span className="text-[13px] font-bold tracking-tight text-mist-100">CraftCut</span>
        </div>

        <div className="relative" onMouseDown={(e) => e.stopPropagation()}>
          <button className="cc-btn h-7 gap-1 px-2 text-[11.5px]" onClick={() => setMenuOpen((v) => !v)}>
            <MenuIcon size={13} />
            <span>Menu</span>
            <ChevronDown size={11} className="opacity-70" />
          </button>
          {menuOpen ? (
            <div className="cc-panel absolute left-0 top-9 z-50 min-w-[200px] rounded-xl py-1.5 shadow-2xl">
              {[
                { label: 'New Project', hint: 'Ctrl+N', run: p.onNew },
                { label: 'Open Project…', hint: 'Ctrl+O', run: p.onOpen },
                { label: 'Save Project', hint: 'Ctrl+S', run: p.onSave },
                { label: 'Export MP4…', hint: 'Ctrl+E', run: p.onExport },
                { label: 'Settings…', hint: '', run: p.onSettings }
              ].map((item) => (
                <button
                  key={item.label}
                  className="flex w-full items-center justify-between gap-6 px-3 py-1.5 text-left text-[11.5px] text-mist-100 transition-colors hover:bg-hover"
                  onClick={() => {
                    setMenuOpen(false)
                    item.run()
                  }}
                >
                  <span>{item.label}</span>
                  <span className="tnum text-[10px] text-mist-500">{item.hint}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="cc-tool-group">
          <Tip label="Save project · Ctrl+S">
            <button className="cc-icon-btn relative" onClick={p.onSave}>
              <Save size={14} />
              {p.dirty ? (
                <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent-2 shadow-[0_0_6px_#2be4f0]" />
              ) : null}
            </button>
          </Tip>
          <Tip label="Undo · Ctrl+Z">
            <button className="cc-icon-btn" disabled={!p.canUndo} onClick={p.onUndo}>
              <Undo2 size={14} />
            </button>
          </Tip>
          <Tip label="Redo · Ctrl+Shift+Z">
            <button className="cc-icon-btn" disabled={!p.canRedo} onClick={p.onRedo}>
              <Redo2 size={14} />
            </button>
          </Tip>
        </div>
      </div>

      <div className="flex items-center justify-center">
        <input
          className="w-[220px] rounded-lg border border-transparent bg-shell/55 px-3 py-1 text-center text-[12px] font-medium text-mist-100 outline-none transition-colors hover:border-line focus:border-accent focus:bg-shell"
          value={draft}
          spellCheck={false}
          title="Click to rename project"
          onFocus={() => (focused.current = true)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            focused.current = false
            if (draft.trim() && draft !== p.name) p.onRename(draft.trim())
            else setDraft(p.name)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
        />
      </div>

      <div className="flex items-center justify-end gap-2">
        <div className="cc-tool-group">
          <Tip label="Keyboard shortcuts · ?">
            <button className="cc-icon-btn" onClick={p.onShortcuts}>
              <Keyboard size={14} />
            </button>
          </Tip>
          <Tip label="Settings">
            <button className="cc-icon-btn" onClick={p.onSettings}>
              <Settings size={14} />
            </button>
          </Tip>
        </div>
        <button
          className={`cc-pill flex items-center gap-1.5 ${pillTone}`}
          onClick={p.onSettings}
          title="FFmpeg status & settings"
        >
          <span className={`h-1.5 w-1.5 rounded-full ${pill?.ok ? 'bg-ok shadow-[0_0_6px_#34d399]' : 'bg-danger'}`} />
          {pill ? (pill.ok ? 'FFmpeg Ready' : 'FFmpeg Missing') : 'Checking…'}
        </button>
        <button className="cc-btn cc-btn-primary h-7 px-3.5 text-[12px]" onClick={p.onExport}>
          <Download size={14} />
          Export
        </button>
      </div>
    </header>
  )
}
