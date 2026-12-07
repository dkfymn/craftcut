import type { Clip, LaneKind } from '../types'
import { clipEndMs, isVisualClip, laneKey } from '../types'

// ---------------------------------------------------------------------------
// Dynamic multi-layer stacking rules (pure, no DOM/store).
//
// - Visual clips (video, photo, text) live on layer >= 0. Layer 0 is the main
//   spine; layers 1, 2, ... stack upward above it.
// - Audio clips live on layer <= -1. Layers -1, -2, ... stack downward below
//   the main spine.
// - Empty lanes collapse automatically because active lanes are derived from
//   the clips currently on the timeline (main spine layer 0 always stays).
// ---------------------------------------------------------------------------

export interface LaneDescriptor {
  key: string
  kind: LaneKind
  layer: number
  isMain: boolean
}

/** True when two clips overlap strictly in timeline time (shared edges do NOT overlap). */
export function clipsOverlap(a: Pick<Clip, 'startMs' | 'durationMs'>, b: Pick<Clip, 'startMs' | 'durationMs'>): boolean {
  const aEnd = a.startMs + a.durationMs
  const bEnd = b.startMs + b.durationMs
  return a.startMs < bEnd && b.startMs < aEnd
}

/**
 * Resolve a non-overlapping layer for `candidate` starting at `preferredLayer`.
 * If `preferredLayer` already contains an overlapping clip (excluding `candidate.id`),
 * promotes upward (+1) for visual clips or downward (-1) for audio clips.
 */
export function assignLayer(
  clips: Clip[],
  candidate: Pick<Clip, 'id' | 'track' | 'startMs' | 'durationMs' | 'layer'>,
  preferredLayer?: number
): number {
  const visual = isVisualClip(candidate)
  let layer = preferredLayer ?? candidate.layer
  layer = visual ? Math.max(0, Math.round(layer)) : Math.min(-1, Math.round(layer))

  const step = visual ? 1 : -1
  // Safety bound prevents infinite loops even on pathological inputs.
  for (let i = 0; i < 64; i++) {
    const conflict = clips.some(
      (c) =>
        c.id !== candidate.id &&
        isVisualClip(c) === visual &&
        c.layer === layer &&
        clipsOverlap(c, candidate)
    )
    if (!conflict) return layer
    layer += step
  }
  return layer
}

/**
 * Derive visible timeline lanes in top-to-bottom display order:
 *   overlay layers (+N .. +1), main spine (0), audio layers (-1 .. -N).
 * Empty overlay and audio lanes are omitted so they collapse automatically.
 */
export function deriveLanes(clips: Clip[]): LaneDescriptor[] {
  const visualLayers = new Set<number>([0])
  const audioLayers = new Set<number>()

  for (const c of clips) {
    if (isVisualClip(c)) {
      visualLayers.add(Math.max(0, c.layer))
    } else {
      audioLayers.add(Math.min(-1, c.layer))
    }
  }

  const topVisual = [...visualLayers].sort((a, b) => b - a)
  const bottomAudio = [...audioLayers].sort((a, b) => b - a)

  const lanes: LaneDescriptor[] = []
  for (const layer of topVisual) {
    lanes.push({
      key: laneKey('video', layer),
      kind: 'visual',
      layer,
      isMain: layer === 0
    })
  }
  for (const layer of bottomAudio) {
    lanes.push({
      key: laneKey('audio', layer),
      kind: 'audio',
      layer,
      isMain: false
    })
  }
  return lanes
}

/** Highest visual layer present (at least 0). */
export function maxVisualLayer(clips: Clip[]): number {
  let max = 0
  for (const c of clips) {
    if (isVisualClip(c) && c.layer > max) max = c.layer
  }
  return max
}

/** Lowest audio layer present (0 if none, else <= -1). */
export function minAudioLayer(clips: Clip[]): number {
  let min = 0
  for (const c of clips) {
    if (!isVisualClip(c) && c.layer < min) min = c.layer
  }
  return min
}

/** End timestamp (ms) of clips sitting on a specific lane. */
export function laneEndMs(clips: Clip[], trackKind: 'visual' | 'audio', layer: number): number {
  let end = 0
  for (const c of clips) {
    const isVis = isVisualClip(c)
    if ((trackKind === 'visual') !== isVis) continue
    if (c.layer !== layer) continue
    end = Math.max(end, clipEndMs(c))
  }
  return end
}
