import type { Rect } from './edit'

// ---------------------------------------------------------------------------
// Smart alignment & correction guides for the Player canvas (pure, no DOM).
// ---------------------------------------------------------------------------

export type GuideKind = 'center' | 'edge' | 'third' | 'layer'

export interface GuideLine {
  axis: 'x' | 'y'
  /** Position in frame coordinates (0..frameW or 0..frameH). */
  pos: number
  kind: GuideKind
}

export interface SnapResult {
  dx: number
  dy: number
  hits: GuideLine[]
}

/** Build all candidate guide lines for a frame and any other visible layers. */
export function buildGuides(frameW: number, frameH: number, otherRects: Rect[]): GuideLine[] {
  const guides: GuideLine[] = [
    // Frame centre
    { axis: 'x', pos: frameW / 2, kind: 'center' },
    { axis: 'y', pos: frameH / 2, kind: 'center' },
    // Frame edges
    { axis: 'x', pos: 0, kind: 'edge' },
    { axis: 'x', pos: frameW, kind: 'edge' },
    { axis: 'y', pos: 0, kind: 'edge' },
    { axis: 'y', pos: frameH, kind: 'edge' },
    // Rule of thirds
    { axis: 'x', pos: frameW / 3, kind: 'third' },
    { axis: 'x', pos: (frameW * 2) / 3, kind: 'third' },
    { axis: 'y', pos: frameH / 3, kind: 'third' },
    { axis: 'y', pos: (frameH * 2) / 3, kind: 'third' }
  ]

  for (const r of otherRects) {
    guides.push(
      { axis: 'x', pos: r.x, kind: 'layer' },
      { axis: 'x', pos: r.x + r.w / 2, kind: 'layer' },
      { axis: 'x', pos: r.x + r.w, kind: 'layer' },
      { axis: 'y', pos: r.y, kind: 'layer' },
      { axis: 'y', pos: r.y + r.h / 2, kind: 'layer' },
      { axis: 'y', pos: r.y + r.h, kind: 'layer' }
    )
  }

  return guides
}

/**
 * Snap `rect` (frame pixels) onto the nearest guide lines along X and Y within
 * `thresholdPx`. Checks left/center/right and top/center/bottom edges.
 */
export function snapRect(rect: Rect, guides: GuideLine[], thresholdPx: number): SnapResult {
  const xs = [rect.x, rect.x + rect.w / 2, rect.x + rect.w]
  const ys = [rect.y, rect.y + rect.h / 2, rect.y + rect.h]

  let bestDx = 0
  let bestDistX = thresholdPx + 1
  for (const g of guides) {
    if (g.axis !== 'x') continue
    for (const edge of xs) {
      const d = g.pos - edge
      if (Math.abs(d) < bestDistX) {
        bestDistX = Math.abs(d)
        bestDx = d
      }
    }
  }
  if (bestDistX > thresholdPx) bestDx = 0

  let bestDy = 0
  let bestDistY = thresholdPx + 1
  for (const g of guides) {
    if (g.axis !== 'y') continue
    for (const edge of ys) {
      const d = g.pos - edge
      if (Math.abs(d) < bestDistY) {
        bestDistY = Math.abs(d)
        bestDy = d
      }
    }
  }
  if (bestDistY > thresholdPx) bestDy = 0

  const snappedXs = [rect.x + bestDx, rect.x + rect.w / 2 + bestDx, rect.x + rect.w + bestDx]
  const snappedYs = [rect.y + bestDy, rect.y + rect.h / 2 + bestDy, rect.y + rect.h + bestDy]
  const hits: GuideLine[] = []
  const seen = new Set<string>()

  for (const g of guides) {
    const probes = g.axis === 'x' ? snappedXs : snappedYs
    if (probes.some((p) => Math.abs(p - g.pos) <= 0.6)) {
      const k = `${g.axis}:${Math.round(g.pos)}:${g.kind}`
      if (!seen.has(k)) {
        seen.add(k)
        hits.push(g)
      }
    }
  }

  return { dx: bestDx, dy: bestDy, hits }
}

const ANGLE_TARGETS = [-180, -135, -90, -45, 0, 45, 90, 135, 180]

/** Snap a rotation angle (degrees) to common 45° increments within `thresholdDeg`. */
export function snapAngle(deg: number, thresholdDeg = 4): { angle: number; snapped: boolean } {
  let norm = ((deg + 180) % 360 + 360) % 360 - 180
  if (norm === -180 && deg > 0) norm = 180
  for (const target of ANGLE_TARGETS) {
    if (Math.abs(norm - target) <= thresholdDeg) {
      return { angle: target, snapped: true }
    }
  }
  return { angle: Math.round(norm * 10) / 10, snapped: false }
}
