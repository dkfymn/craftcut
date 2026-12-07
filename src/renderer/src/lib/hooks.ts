import { useCallback, useEffect, useRef, useState } from 'react'

/** HTMLMediaElement bound to a media:// URL, kept in sync with React state. */
export function useMediaElement(
  src: string,
  muted: boolean
): React.RefObject<HTMLVideoElement | null> {
  const ref = useRef<HTMLVideoElement | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.muted = muted
  }, [muted, src])
  return ref
}

/** requestAnimationFrame loop with a stable callback; pass active=false to stop. */
export function useAnimationFrame(active: boolean, tick: (t: number) => void): void {
  const cb = useRef(tick)
  cb.current = tick
  useEffect(() => {
    if (!active) return
    let raf = 0
    const loop = (t: number): void => {
      cb.current(t)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [active])
}

/** Element size observer, for canvas layout. */
export function useSize<T extends HTMLElement>(): [
  React.RefObject<T | null>,
  { w: number; h: number }
] {
  const ref = useRef<T | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      if (r) setSize({ w: r.width, h: r.height })
    })
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])
  return [ref, size]
}

/** Ref that always holds the newest value, for use inside rAF or listeners. */
export function useLatest<T>(value: T): React.RefObject<T> {
  const ref = useRef<T>(value)
  ref.current = value
  return ref
}

/** Run fn once on mount (StrictMode-safe). */
export function useOnce(fn: () => void): void {
  const done = useRef(false)
  const stable = useLatest(fn)
  useEffect(() => {
    if (done.current) return
    done.current = true
    stable.current()
  }, [stable])
}

/** Monotonic clock in ms, for animation timing. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => performance.now())
  const stable = useCallback(() => performance.now(), [])
  useAnimationFrame(active, () => setNow(stable()))
  return now
}