import { Keycap, Modal } from './ui'

const GROUPS: Array<{ title: string; items: Array<[string, string]> }> = [
  {
    title: 'Project',
    items: [
      ['Ctrl N', 'New project'],
      ['Ctrl O', 'Open project'],
      ['Ctrl S', 'Save project'],
      ['Ctrl Shift S', 'Save project as']
    ]
  },
  {
    title: 'Editing',
    items: [
      ['Ctrl C', 'Copy clip'],
      ['Ctrl X', 'Cut clip'],
      ['Ctrl V', 'Paste at playhead'],
      ['Ctrl Z', 'Undo'],
      ['Ctrl Shift Z', 'Redo'],
      ['Ctrl B', 'Split clip at playhead'],
      ['Ctrl D', 'Duplicate selected clip'],
      ['Del', 'Delete selected clip'],
      ['T', 'Add text clip'],
      ['M', 'Mute or unmute preview'],
      ['Ctrl E', 'Export MP4']
    ]
  },
  {
    title: 'Playback and timeline',
    items: [
      ['Space', 'Play or pause'],
      ['Drag ruler', 'Scrub playhead while playing'],
      ['← / →', 'Step one frame'],
      ['Home / End', 'Jump to start or end'],
      ['I / O', 'Set export In and Out markers'],
      ['Shift X', 'Clear In and Out range'],
      ['Shift Wheel', 'Scroll timeline sideways'],
      ['Alt Drag', 'Bypass canvas guide snap'],
      ['V', 'Select tool'],
      ['+ / −', 'Zoom timeline in or out'],
      ['?', 'Toggle keyboard shortcuts']
    ]
  }
]

export default function ShortcutsDialog({ onClose }: { onClose: () => void }): React.ReactNode {
  return (
    <Modal title="Keyboard shortcuts" subtitle="Focus any input field to type normally" onClose={onClose} width="w-[640px]">
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title} className="space-y-2">
            <div className="text-[12px] font-medium text-mist-100">{g.title}</div>
            <div className="space-y-2">
              {g.items.map(([key, label]) => (
                <div key={key} className="flex items-center justify-between gap-4">
                  <span className="text-[12px] text-mist-300">{label}</span>
                  <Keycap className="shrink-0">{key}</Keycap>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Modal>
  )
}
