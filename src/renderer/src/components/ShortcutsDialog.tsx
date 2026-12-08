import { Modal } from './ui'

const GROUPS: Array<{ title: string; items: Array<[string, string]> }> = [
  {
    title: 'Project',
    items: [
      ['Ctrl + N', 'New project'],
      ['Ctrl + O', 'Open project'],
      ['Ctrl + S', 'Save project'],
      ['Ctrl + Shift + S', 'Save project as…']
    ]
  },
  {
    title: 'Editing',
    items: [
      ['Ctrl + C', 'Copy clip'],
      ['Ctrl + X', 'Cut clip'],
      ['Ctrl + V', 'Paste at playhead'],
      ['Ctrl + Z', 'Undo'],
      ['Ctrl + Shift + Z', 'Redo'],
      ['Ctrl + B', 'Split clip at playhead'],
      ['Ctrl + D', 'Duplicate selected clip'],
      ['Delete / Backspace', 'Delete selected clip'],
      ['T', 'Add a text clip'],
      ['M', 'Mute / unmute preview'],
      ['Ctrl + E', 'Export MP4']
    ]
  },
  {
    title: 'Playback & timeline',
    items: [
      ['Space', 'Play / pause'],
      ['Drag ruler', 'Scrub the playhead (works while playing)'],
      ['← / →', 'Step one frame'],
      ['Home / End', 'Jump to start / end'],
      ['I / O', 'Set export In / Out markers'],
      ['Shift + X', 'Clear In / Out range'],
      ['Shift + Wheel', 'Scroll the timeline sideways'],
      ['Alt + drag', 'Bypass canvas guide snap'],
      ['V', 'Select tool'],
      ['+ / −', 'Zoom timeline in / out'],
      ['?', 'Show keyboard shortcuts']
    ]
  }
]

export default function ShortcutsDialog({ onClose }: { onClose: () => void }): React.ReactNode {
  return (
    <Modal title="Keyboard Shortcuts" subtitle="Focus a text field to type normally" onClose={onClose} width="w-[620px]">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title} className="space-y-2">
            <div className="cc-label">{g.title}</div>
            <div className="space-y-1.5">
              {g.items.map(([key, label]) => (
                <div key={key} className="flex items-center justify-between gap-3">
                  <span className="text-[11.5px] text-mist-300">{label}</span>
                  <kbd className="tnum shrink-0 rounded border border-line bg-shell px-2 py-0.5 text-[10.5px] text-mist-100">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Modal>
  )
}
