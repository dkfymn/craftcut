export function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n
}

export const msToSec = (ms: number): number => ms / 1000
export const secToMs = (s: number): number => Math.round(s * 1000)

/** `MM:SS.ff` (or `HH:MM:SS.ff` past an hour) from a millisecond position. */
export function timecode(ms: number, fps = 30): string {
  const s = Math.max(0, ms) / 1000
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = Math.floor(s % 60)
  const f = Math.floor((s % 1) * fps)
  const p = (n: number, w = 2): string => String(n).padStart(w, '0')
  return h > 0 ? `${p(h)}:${p(m)}:${p(sec)}.${p(f)}` : `${p(m)}:${p(sec)}.${p(f)}`
}

/** Compact `M:SS` for badges. */
export function shortTime(seconds: number): string {
  const s = Math.max(0, seconds)
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${String(sec).padStart(2, '0')}`
}

/** Human duration from ms: `0:03`, or `1:02` past a minute. */
export function durationLabel(ms: number): string {
  return shortTime(ms / 1000)
}

export function baseName(path: string): string {
  const parts = path.split(/[\\/]/)
  return parts[parts.length - 1] ?? path
}

export function stripExt(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(0, i) : name
}

/** File-system safe base name for exports. */
export function safeFileName(name: string): string {
  return (stripExt(baseName(name)) || 'craftcut').replace(/[^\w.-]+/g, '_')
}
