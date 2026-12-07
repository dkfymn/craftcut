import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  Download,
  FilePlus2,
  FolderOpen,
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
    <header className="flex h-10 shrink-0 items-center gap-2 border-b border-line bg-panel px-3">
      <div className="flex items-center gap-2 pr-1">
        <Logo />
        <span className="text-[13px] font-bold tracking-wide text-mist-100">CraftCut</span>
      </div>

      <div className="relative" onMouseDown={(e) => e.stopPropagation()}>
        <button className="cc-icon-btn w-auto gap-1 px-2" onClick={() => setMenuOpen((v) => !v)}>
          <MenuIcon size={15} />
          <ChevronDown size={12} className="opacity-70" />
        </button>
        {menuOpen ? (
          <div className="cc-panel absolute left-0 top-9 z-50 min-w-[190px] rounded-lg py-1 shadow-2xl">
            {[
              { label: 'New Project', hint: 'Ctrl+N', run: p.onNew },
              { label: 'Open Project…', hint: 'Ctrl+O', run: p.onOpen },
              { label: 'Save Project', hint: 'Ctrl+S', run: p.onSave },
              { label: 'Settings…', hint: '', run: p.onSettings }
            ].map((item) => (
              <button
                key={item.label}
                className="flex w-full items-center justify-between gap-6 px-3 py-1.5 text-left text-[11.5px] text-mist-100 hover:bg-hover"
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

      <div className="mx-1 h-5 w-px bg-line" />

      <div className="flex items-center gap-1">
        <Tip label="New project · Ctrl+N">
          <button className="cc-icon-btn" onClick={p.onNew}>
            <FilePlus2 size={16} />
          </button>
        </Tip>
        <Tip label="Open project · Ctrl+O">
          <button className="cc-icon-btn" onClick={p.onOpen}>
            <FolderOpen size={16} />
          </button>
        </Tip>
        <Tip label="Save project · Ctrl+S">
          <button className="cc-icon-btn relative" onClick={p.onSave}>
            <Save size={16} />
            {p.dirty ? (
              <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent-2" />
            ) : null}
          </button>
        </Tip>
      </div>

      <div className="mx-1 h-5 w-px bg-line" />

      <div className="flex items-center gap-1">
        <Tip label="Undo · Ctrl+Z">
          <button className="cc-icon-btn" disabled={!p.canUndo} onClick={p.onUndo}>
            <Undo2 size={16} />
          </button>
        </Tip>
        <Tip label="Redo · Ctrl+Shift+Z">
          <button className="cc-icon-btn" disabled={!p.canRedo} onClick={p.onRedo}>
            <Redo2 size={16} />
          </button>
        </Tip>
      </div>

      <div className="mx-1 h-5 w-px bg-line" />

      <input
        className="min-w-0 max-w-[280px] flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-[12.5px] text-mist-100 outline-none hover:border-line focus:border-accent"
        value={draft}
        spellCheck={false}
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

      <div className="ml-auto flex items-center gap-2">
        <Tip label="Keyboard shortcuts · ?">
          <button className="cc-icon-btn" onClick={p.onShortcuts}>
            <Keyboard size={16} />
          </button>
        </Tip>
        <button
          className={`cc-pill flex items-center gap-1.5 ${pillTone}`}
          onClick={p.onSettings}
          title="FFmpeg settings"
        >
          <span className={`h-1.5 w-1.5 rounded-full ${pill?.ok ? 'bg-ok' : 'bg-danger'}`} />
          {pill ? (pill.ok ? 'FFmpeg Ready' : 'FFmpeg Missing') : 'Checking…'}
        </button>
        <Tip label="Settings">
          <button className="cc-icon-btn" onClick={p.onSettings}>
            <Settings size={16} />
          </button>
        </Tip>
        <button className="cc-btn cc-btn-primary" onClick={p.onExport}>
          <Download size={15} />
          Export MP4
          <ChevronDown size={13} className="opacity-70" />
        </button>
      </div>
    </header>
  )
}
