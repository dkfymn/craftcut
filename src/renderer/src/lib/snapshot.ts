// ---------------------------------------------------------------------------
// Live preview frame snapshot cache.
//
// `Player` publishes a compact downscaled snapshot of the active frame at the
// playhead (or falls back to a clean procedural frame when no media is active).
// `AssetBrowser` Filter/Transition/Effect cards read this snapshot so every
// preset card renders an actual visual thumbnail and updates dynamically.
// ---------------------------------------------------------------------------

type Listener = () => void

let currentCanvas: HTMLCanvasElement | null = null
let version = 0
let lastPublishAt = 0
const listeners = new Set<Listener>()

export function publishPreviewFrame(source: HTMLCanvasElement): void {
  const now = performance.now()
  if (now - lastPublishAt < 250 && currentCanvas) return
  lastPublishAt = now

  if (!currentCanvas) {
    currentCanvas = document.createElement('canvas')
  }
  const targetW = 160
  const aspect = source.width && source.height ? source.width / source.height : 16 / 9
  const targetH = Math.max(60, Math.round(targetW / aspect))
  if (currentCanvas.width !== targetW || currentCanvas.height !== targetH) {
    currentCanvas.width = targetW
    currentCanvas.height = targetH
  }
  const ctx = currentCanvas.getContext('2d')
  if (!ctx) return
  try {
    ctx.drawImage(source, 0, 0, targetW, targetH)
    version += 1
    for (const fn of listeners) fn()
  } catch {
    /* tainted or unready frame */
  }
}

export function getPreviewSnapshot(): { canvas: HTMLCanvasElement | null; version: number } {
  return { canvas: currentCanvas, version }
}

export function subscribePreviewSnapshot(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Fallback sample gradient + geometric subject when the canvas has no active picture. */
export function drawFallbackSample(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const grad = ctx.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, '#0f2942')
  grad.addColorStop(0.55, '#1b4d5c')
  grad.addColorStop(1, '#c97b4b')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  // Warm sun circle
  ctx.fillStyle = 'rgba(255, 214, 153, 0.88)'
  ctx.beginPath()
  ctx.arc(w * 0.72, h * 0.34, Math.min(w, h) * 0.16, 0, Math.PI * 2)
  ctx.fill()

  // Mountain silhouettes for crisp contrast/saturation preview
  ctx.fillStyle = '#122638'
  ctx.beginPath()
  ctx.moveTo(0, h)
  ctx.lineTo(0, h * 0.68)
  ctx.lineTo(w * 0.28, h * 0.44)
  ctx.lineTo(w * 0.54, h * 0.66)
  ctx.lineTo(w * 0.82, h * 0.48)
  ctx.lineTo(w, h * 0.64)
  ctx.lineTo(w, h)
  ctx.closePath()
  ctx.fill()
}
