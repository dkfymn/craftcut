// ---------------------------------------------------------------------------
// Pure window geometry. Kept free of Electron imports so it can be unit tested
// and reasoned about directly by `src/main/index.ts`.
// ---------------------------------------------------------------------------

export interface WorkArea {
  x: number
  y: number
  width: number
  height: number
}

export interface WindowBounds {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Bounds for the initial BrowserWindow: the entire primary display work area.
 *
 * This is the Linux Mint fix. On Cinnamon/Muffin a 3-finger overview or
 * workspace swipe can ask the window to "restore" itself; if the window's
 * *normal* bounds were a default 1600x980 (roughly half a 4K screen) it snaps
 * to half size. By making the normal bounds the full work area, a restore lands
 * on the full work area instead. We then maximise once on top of that.
 */
export function initialWindowBounds(workArea: WorkArea): WindowBounds {
  return {
    x: Math.round(workArea.x),
    y: Math.round(workArea.y),
    width: Math.max(1, Math.round(workArea.width)),
    height: Math.max(1, Math.round(workArea.height))
  }
}
