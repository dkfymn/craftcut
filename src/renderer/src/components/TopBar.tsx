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
import { Keycap, Tip } from './ui'

/** Flat geometric film-gate mark — single neutral stroke + one amber splice notch. */
function Logo(): React.ReactNode {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3" y="4" width="18" height="16" rx="3" stroke="#ededed" strokeWidth="1.5" />
      <line x1="8" y1="4" x2="8" y2="20" stroke="#ededed" strokeOpacity="0.35" strokeWidth="1.2" />
      <rect x="11.5" y="7.5" width="2" height="9" rx="1" fill="#e59a3a" />
      <path d="M15.5 9.5L18.5 12L15.5 14.5" stroke="#ededed" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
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

  return (
    <header className="relative grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-line bg-panel px-4">
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2 pr-2">
          <Logo />
          <span className="text-[14px] font-medium text-mist-100">CraftCut</span>
        </div>

        <div className="relative" onMouseDown={(e) => e.stopPropagation()}>
          <button className="cc-btn h-8 gap-1.5 px-3" onClick={() => setMenuOpen((v) => !v)}>
            <MenuIcon size={16} strokeWidth={1.5} className="text-mist-300" />
            <span>Menu</span>
            <ChevronDown size={14} strokeWidth={1.5} className="text-mist-500" />
          </button>
          {menuOpen ? (
            <div className="cc-panel absolute left-0 top-10 z-50 min-w-[220px] rounded-xl p-1">
              {[
                { label: 'New project', hint: 'Ctrl N', run: p.onNew },
                { label: 'Open project', hint: 'Ctrl O', run: p.onOpen },
                { label: 'Save project', hint: 'Ctrl S', run: p.onSave },
                { label: 'Export MP4', hint: 'Ctrl E', run: p.onExport },
                { label: 'Settings', hint: '', run: p.onSettings }
              ].map((item) => (
                <button
                  key={item.label}
                  className="flex h-8 w-full items-center justify-between gap-6 rounded-lg px-3 text-left text-[12px] text-mist-100 transition-colors hover:bg-hover"
                  onClick={() => {
                    setMenuOpen(false)
                    item.run()
                  }}
                >
                  <span>{item.label}</span>
                  {item.hint ? <Keycap>{item.hint}</Keycap> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="cc-tool-group">
          <Tip label="Save project · Ctrl S">
            <button className="cc-icon-btn relative" onClick={p.onSave} aria-label="Save project">
              <Save size={16} strokeWidth={1.5} />
              {p.dirty ? (
                <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent" />
              ) : null}
            </button>
          </Tip>
          <Tip label="Undo · Ctrl Z">
            <button className="cc-icon-btn" disabled={!p.canUndo} onClick={p.onUndo} aria-label="Undo">
              <Undo2 size={16} strokeWidth={1.5} />
            </button>
          </Tip>
          <Tip label="Redo · Ctrl Shift Z">
            <button className="cc-icon-btn" disabled={!p.canRedo} onClick={p.onRedo} aria-label="Redo">
              <Redo2 size={16} strokeWidth={1.5} />
            </button>
          </Tip>
        </div>
      </div>

      <div className="flex items-center justify-center">
        <input
          className="h-8 w-60 rounded-lg border border-transparent bg-shell/80 px-3 text-center text-[13px] font-medium text-mist-100 outline-none transition-colors hover:border-line focus:border-accent focus:bg-shell"
          value={draft}
          spellCheck={false}
          aria-label="Project name"
          title="Rename project"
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
        <button
          className="flex h-8 items-center gap-2 rounded-lg px-2 text-[12px] text-mist-300 transition-colors hover:bg-hover hover:text-mist-100"
          onClick={p.onSettings}
          title="FFmpeg engine settings"
        >
          <span className={`h-1.5 w-1.5 rounded-full ${pill?.ok ? 'bg-ok' : pill ? 'bg-danger' : 'bg-mist-500'}`} />
          <span className="font-mono tnum">
            {pill ? (pill.ok ? 'FFmpeg' : 'Missing') : 'Checking'}
          </span>
        </button>

        <div className="cc-tool-group">
          <Tip label="Keyboard shortcuts · ?">
            <button className="cc-icon-btn" onClick={p.onShortcuts} aria-label="Keyboard shortcuts">
              <Keyboard size={16} strokeWidth={1.5} />
            </button>
          </Tip>
          <Tip label="Settings">
            <button className="cc-icon-btn" onClick={p.onSettings} aria-label="Settings">
              <Settings size={16} strokeWidth={1.5} />
            </button>
          </Tip>
        </div>

        <button className="cc-btn cc-btn-primary h-8 px-4" onClick={p.onExport}>
          <Download size={16} strokeWidth={1.5} />
          <span>Export</span>
        </button>
      </div>
    </header>
  )
}
