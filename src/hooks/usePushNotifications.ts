import { useState, useEffect } from 'react'

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64)
  const buf = new ArrayBuffer(raw.length)
  const view = new Uint8Array(buf)
  for (let i = 0; i < raw.length; i++) view[i] = raw.charCodeAt(i)
  return view
}

async function saveSubscription(roomCode: string, sub: PushSubscription) {
  const res = await fetch('/api/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ roomCode, subscription: sub.toJSON() }),
  })
  if (!res.ok) throw new Error('Kunde inte spara prenumeration.')
}

/**
 * Sends this device's push subscription to the server every time the app opens in a room.
 * The toggle reads "on" from the browser alone, so a phone whose save once failed looked
 * subscribed while the server had nothing, and it now heals itself on the next start.
 * It also moves the reminders to the room the device is in now.
 */
export function useSyncPushSubscription(roomCode: string | null) {
  useEffect(() => {
    if (!roomCode || !VAPID_PUBLIC_KEY || !('serviceWorker' in navigator) || !('PushManager' in window)) return
    let cancelled = false
    navigator.serviceWorker.ready
      .then(reg => reg.pushManager.getSubscription())
      .then(sub => (sub && !cancelled ? saveSubscription(roomCode, sub) : undefined))
      .catch(() => { /* Offline or the server is down: the next start tries again */ })
    return () => { cancelled = true }
  }, [roomCode])
}

export function usePushNotifications(roomCode: string | null) {
  const browserSupported = 'serviceWorker' in navigator && 'PushManager' in window
  const supported = browserSupported && !!VAPID_PUBLIC_KEY
  const unsupportedReason = !browserSupported
    ? 'Din webbläsare stödjer inte push-notiser.'
    : !VAPID_PUBLIC_KEY
      ? 'Push-notiser ej konfigurerade (VAPID-nyckel saknas).'
      : null
  const [subscribed, setSubscribed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supported) return
    navigator.serviceWorker.ready.then(reg =>
      reg.pushManager.getSubscription().then(sub => setSubscribed(!!sub))
    )
  }, [supported])

  async function subscribe() {
    if (!roomCode || !VAPID_PUBLIC_KEY) return
    setLoading(true)
    setError(null)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setError('Notiser blockerade — ändra i webbläsarens inställningar.')
        setLoading(false)
        return
      }
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      })
      await saveSubscription(roomCode, sub)
      setSubscribed(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Något gick fel.')
    }
    setLoading(false)
  }

  async function unsubscribe() {
    setLoading(true)
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) await sub.unsubscribe()
      setSubscribed(false)
    } catch { /* ignore */ }
    setLoading(false)
  }

  return { supported, unsupportedReason, subscribed, loading, error, subscribe, unsubscribe }
}
