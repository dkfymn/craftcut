// ---------------------------------------------------------------------------
// Filmstrip sampling: map a clip's trim window onto the frames extracted for
// its source media, so a timeline clip only shows the part of the source it
// actually plays.
// ---------------------------------------------------------------------------

/**
 * Pick the sub-list of `strip` frames that fall inside a clip's trim range.
 * `strip` is sampled evenly across the whole source (length `sourceDurationSec`).
 */
export function filmstripFrames(
  strip: string[] | undefined,
  sourceDurationSec: number,
  trimStartMs: number,
  trimEndMs: number
): string[] {
  if (!strip || strip.length === 0) return []
  if (!sourceDurationSec || sourceDurationSec <= 0) return strip
  const count = strip.length
  const start = Math.floor((Math.max(0, trimStartMs) / 1000 / sourceDurationSec) * count)
  const end = Math.ceil((Math.max(0, trimEndMs) / 1000 / sourceDurationSec) * count)
  const from = Math.max(0, Math.min(count - 1, start))
  const to = Math.max(from + 1, Math.min(count, end))
  return strip.slice(from, to)
}
