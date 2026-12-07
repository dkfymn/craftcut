import type { Clip, FilterPreset, TextAlign, TransitionKind } from '../types'
import { defaultAdjust } from '../types'

// ---------------------------------------------------------------------------
// Filter presets: one numeric definition drives both the Canvas preview
// (`ctx.filter`) and the FFmpeg filter graph, so the two stay in step.
// ---------------------------------------------------------------------------
export interface FilterParams {
  /** additive, -1..1 */
  brightness: number
  /** additive, -1..1 */
  contrast: number
  /** multiplicative, 0..3 */
  saturation: number
  /** degrees, -180..180 */
  hue: number
  /** 0..1 sepia mix */
  sepia: number
}

export const FILTER_PRESETS: Array<{ id: FilterPreset; label: string; params: FilterParams }> = [
  { id: 'none', label: 'Original', params: { brightness: 0, contrast: 0, saturation: 1, hue: 0, sepia: 0 } },
  { id: 'cinematic', label: 'Cinematic', params: { brightness: -0.02, contrast: 0.16, saturation: 0.92, hue: -6, sepia: 0 } },
  { id: 'warm', label: 'Warm', params: { brightness: 0.02, contrast: 0.05, saturation: 1.12, hue: -12, sepia: 0.08 } },
  { id: 'cool', label: 'Cool', params: { brightness: 0, contrast: 0.06, saturation: 1.05, hue: 14, sepia: 0 } },
  { id: 'noir', label: 'Noir B&W', params: { brightness: 0, contrast: 0.22, saturation: 0, hue: 0, sepia: 0 } },
  { id: 'vivid', label: 'Vivid', params: { brightness: 0.03, contrast: 0.1, saturation: 1.45, hue: 0, sepia: 0 } },
  { id: 'vintage', label: 'Vintage', params: { brightness: 0.02, contrast: -0.05, saturation: 0.8, hue: -8, sepia: 0.3 } }
]

export function filterParams(id: FilterPreset): FilterParams {
  return (FILTER_PRESETS.find((f) => f.id === id) ?? FILTER_PRESETS[0]).params
}

/**
 * Combine a clip's manual adjust (including temperature) with its filter
 * preset into one param set shared by Canvas preview and FFmpeg export.
 */
export function combinedFilter(clip: Clip): FilterParams {
  const p = filterParams(clip.adjust.filterPreset)
  const temp = clamp(clip.adjust.temperature ?? 0, -1, 1)
  // Warm (+temp) nudges hue slightly toward amber and adds subtle sepia;
  // Cool (-temp) shifts hue toward blue-cyan.
  const tempHue = temp * -18
  const tempSepia = temp > 0 ? temp * 0.22 : 0
  const tempSat = 1 + Math.abs(temp) * 0.12
  return {
    brightness: clamp(clip.adjust.brightness + p.brightness, -1, 1),
    contrast: clamp(clip.adjust.contrast + p.contrast, -1, 1),
    saturation: clamp(clip.adjust.saturation * p.saturation * tempSat, 0, 3),
    hue: clamp(p.hue + tempHue, -180, 180),
    sepia: clamp(p.sepia + tempSepia, 0, 1)
  }
}

/** CSS `filter` string for the Canvas 2D preview. */
export function cssFilter(p: FilterParams): string {
  const parts: string[] = []
  if (p.brightness) parts.push(`brightness(${(1 + p.brightness).toFixed(3)})`)
  if (p.contrast) parts.push(`contrast(${(1 + p.contrast).toFixed(3)})`)
  if (p.saturation !== 1) parts.push(`saturate(${p.saturation.toFixed(3)})`)
  if (p.hue) parts.push(`hue-rotate(${p.hue.toFixed(1)}deg)`)
  if (p.sepia) parts.push(`sepia(${p.sepia.toFixed(3)})`)
  return parts.length ? parts.join(' ') : 'none'
}

// ---------------------------------------------------------------------------
// Text presets — used by the Text tab and the "Add Text" toolbar action.
// ---------------------------------------------------------------------------
export interface TextPreset {
  id: string
  label: string
  hint: string
  patch: Partial<Clip>
}

export const TEXT_PRESETS: TextPreset[] = [
  {
    id: 'default',
    label: 'Default Text',
    hint: 'Clean white caption',
    patch: { text: 'Your text here', fontSize: 64, bold: false, color: '#ffffff', strokeWidth: 0, bgOpacity: 0, align: 'center' }
  },
  {
    id: 'bold-title',
    label: 'Bold Title',
    hint: 'Heavy centred headline',
    patch: { text: 'MAIN TITLE', fontSize: 112, bold: true, color: '#ffffff', strokeColor: '#000000', strokeWidth: 3, bgOpacity: 0, align: 'center' }
  },
  {
    id: 'lower-third',
    label: 'Lower Third',
    hint: 'Name plate, bottom left',
    patch: { text: 'Jane Doe\nProducer', fontSize: 52, bold: true, color: '#ffffff', strokeWidth: 0, bgColor: '#06B6D4', bgOpacity: 0.85, align: 'left', x: 26, y: 80 }
  },
  {
    id: 'subtitle',
    label: 'Subtitle / Caption',
    hint: 'Readable subtitle lower-centre',
    patch: { text: 'Subtitle goes here', fontSize: 46, bold: false, color: '#ffffff', strokeColor: '#000000', strokeWidth: 2, bgColor: '#000000', bgOpacity: 0.45, align: 'center', x: 50, y: 86 }
  },
  {
    id: 'accent',
    label: 'Accent Tag',
    hint: 'Cyan pill callout',
    patch: { text: 'NEW', fontSize: 54, bold: true, color: '#0B0D10', strokeWidth: 0, bgColor: '#06B6D4', bgOpacity: 1, align: 'center', x: 50, y: 18 }
  }
]

export function textPreset(id: string): TextPreset | undefined {
  return TEXT_PRESETS.find((t) => t.id === id)
}

// ---------------------------------------------------------------------------
// Transitions.
// ---------------------------------------------------------------------------
export interface TransitionOption {
  id: TransitionKind
  label: string
  hint: string
}

export const TRANSITIONS: TransitionOption[] = [
  { id: 'none', label: 'None', hint: 'Hard cut' },
  { id: 'crossfade', label: 'Crossfade', hint: 'Dissolve from the previous clip' },
  { id: 'fadeBlack', label: 'Fade to Black', hint: 'Rise from black' },
  { id: 'fadeWhite', label: 'Fade to White', hint: 'Rise from white' }
]

export const FONT_FAMILIES: Array<{ label: string; value: string }> = [
  { label: 'Inter', value: 'Inter, system-ui, sans-serif' },
  { label: 'System Sans', value: 'system-ui, "Segoe UI", sans-serif' },
  { label: 'Serif', value: 'Georgia, "Times New Roman", serif' },
  { label: 'Monospace', value: '"JetBrains Mono", "DejaVu Sans Mono", monospace' },
  { label: 'Rounded', value: '"Trebuchet MS", "Verdana", sans-serif' }
]

export const TEXT_ALIGNS: TextAlign[] = ['left', 'center', 'right']

export const DEFAULT_ADJUST = defaultAdjust

export function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n
}
