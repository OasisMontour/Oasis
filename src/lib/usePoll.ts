import { useEffect, useRef, useState } from 'react'

/**
 * Calls `load` now and every `ms` while the tab is visible, keeping the latest result and when it arrived.
 * Errors keep the last good value (a Wi-Fi blip shouldn't blank a game screen); `failures` counts misses in a row.
 */
export function usePoll<T>(load: (() => Promise<T>) | null, ms: number) {
  const [value, setValue] = useState<T | null>(null)
  const [receivedAt, setReceivedAt] = useState(0)
  const [failures, setFailures] = useState(0)
  const [lastError, setLastError] = useState<Error | null>(null)
  const loadRef = useRef(load)
  loadRef.current = load
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!load) return
    let stopped = false
    let timer: number | undefined
    const run = async () => {
      if (document.visibilityState === 'visible') {
        try {
          const v = await loadRef.current!()
          if (stopped) return
          setValue(v)
          setReceivedAt(performance.now())
          setFailures(0)
          setLastError(null)
        } catch (e) {
          if (stopped) return
          setFailures((f) => f + 1)
          setLastError(e as Error)
        }
      }
      if (!stopped) timer = window.setTimeout(run, ms)
    }
    void run()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
    // Restart only when switching on/off or when asked to refresh now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(load), ms, tick])

  return { value, receivedAt, failures, lastError, refresh: () => setTick((t) => t + 1) }
}

/** Re-renders every `ms` (for smooth countdowns between polls). */
export function useNow(ms = 250) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), ms)
    return () => window.clearInterval(id)
  }, [ms])
  return now
}
