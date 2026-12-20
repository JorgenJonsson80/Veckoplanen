import { useEffect, useState } from 'react'

const STORAGE_KEY = 'veckoplanen_keep_screen_on'
// Let the screen go dark if the phone has been left lying with the list open
export const IDLE_MS = 10 * 60_000

/**
 * Keeps the screen from turning off while `active`, if the user has turned it
 * on. The choice is remembered on the device.
 */
export function useKeepScreenOn(active: boolean) {
  const supported = 'wakeLock' in navigator
  const [enabled, setEnabled] = useState(() => localStorage.getItem(STORAGE_KEY) === '1')
  const [refused, setRefused] = useState(false)

  function toggle() {
    const next = !enabled
    if (next) localStorage.setItem(STORAGE_KEY, '1')
    else localStorage.removeItem(STORAGE_KEY)
    setEnabled(next)
    setRefused(false)
  }

  useEffect(() => {
    if (!supported || !enabled || !active) return
    let lock: WakeLockSentinel | null = null
    let requesting = false
    let stopped = false
    let idleTimer: ReturnType<typeof setTimeout>

    async function keepOn() {
      clearTimeout(idleTimer)
      idleTimer = setTimeout(() => { void lock?.release() }, IDLE_MS)
      if (lock || requesting || document.visibilityState !== 'visible') return
      requesting = true
      try {
        const acquired = await navigator.wakeLock.request('screen')
        if (stopped) { void acquired.release(); return }
        lock = acquired
        // The browser releases it by itself when the app is put away
        acquired.addEventListener('release', () => { if (lock === acquired) lock = null })
        setRefused(false)
      } catch {
        if (!stopped) setRefused(true) // E.g. low power mode
      } finally {
        requesting = false
      }
    }

    void keepOn()
    document.addEventListener('visibilitychange', keepOn)
    document.addEventListener('pointerdown', keepOn)
    return () => {
      stopped = true
      clearTimeout(idleTimer)
      document.removeEventListener('visibilitychange', keepOn)
      document.removeEventListener('pointerdown', keepOn)
      void lock?.release()
    }
  }, [supported, enabled, active])

  return { supported, enabled, refused, toggle }
}
