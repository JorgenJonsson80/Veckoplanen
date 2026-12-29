import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const fetchMock = vi.fn()
let browserSub: { endpoint: string; toJSON: () => object } | null

async function loadHook() {
  // The key is read when the module loads, so set it first
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'test-key')
  vi.resetModules()
  return (await import('./usePushNotifications')).useSyncPushSubscription
}

const sentBodies = () => fetchMock.mock.calls.map(([url, init]) => ({ url, body: JSON.parse(init.body) }))
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 0)) })

describe('useSyncPushSubscription', () => {
  beforeEach(() => {
    browserSub = { endpoint: 'https://push.example/abc', toJSON: () => ({ endpoint: 'https://push.example/abc', keys: { p256dh: 'p', auth: 'a' } }) }
    fetchMock.mockReset().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('PushManager', function PushManager() {})
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => browserSub } }) },
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('sends the phone’s subscription to the server when the app opens in a room', async () => {
    const useSync = await loadHook()
    renderHook(() => useSync('ABCD1234'))
    await settle()
    expect(sentBodies()).toEqual([{
      url: '/api/subscribe',
      body: { roomCode: 'ABCD1234', subscription: { endpoint: 'https://push.example/abc', keys: { p256dh: 'p', auth: 'a' } } },
    }])
  })

  it('sends it again for the new room after switching rooms, and not on every render', async () => {
    const useSync = await loadHook()
    const hook = renderHook(props => useSync(props.room), { initialProps: { room: 'ABCD1234' } })
    await settle()
    hook.rerender({ room: 'ABCD1234' })
    await settle()
    hook.rerender({ room: 'WXYZ9876' })
    await settle()
    expect(sentBodies().map(s => s.body.roomCode)).toEqual(['ABCD1234', 'WXYZ9876'])
  })

  it('sends nothing when notifications were never turned on on this phone', async () => {
    browserSub = null
    const useSync = await loadHook()
    renderHook(() => useSync('ABCD1234'))
    await settle()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends nothing before a room is chosen', async () => {
    const useSync = await loadHook()
    renderHook(() => useSync(null))
    await settle()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('stays quiet when offline or the server answers with an error', async () => {
    const useSync = await loadHook()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderHook(() => useSync('ABCD1234'))
    await settle()
    fetchMock.mockResolvedValueOnce({ ok: false })
    renderHook(() => useSync('WXYZ9876'))
    await settle()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does nothing where the browser has no push', async () => {
    Reflect.deleteProperty(navigator, 'serviceWorker')
    const useSync = await loadHook()
    renderHook(() => useSync('ABCD1234'))
    await settle()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('the message when push is missing', () => {
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'
  const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'

  function device(ua: string, { touchPoints = 0, homeScreen = false, nativeApp = false } = {}) {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua })
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => touchPoints })
    Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => homeScreen })
    if (nativeApp) Object.defineProperty(window, 'Capacitor', { configurable: true, value: { isNativePlatform: () => true } })
  }

  async function message() {
    vi.resetModules()
    const { usePushNotifications } = await import('./usePushNotifications')
    return renderHook(() => usePushNotifications(null)).result.current
  }

  afterEach(() => {
    for (const key of ['userAgent', 'maxTouchPoints', 'standalone']) Reflect.deleteProperty(navigator, key)
    Reflect.deleteProperty(window, 'Capacitor')
  })

  it('tells an iPhone in Safari to put the app on the home screen', async () => {
    device(IPHONE)
    const push = await message()
    expect(push.supported).toBe(false)
    expect(push.unsupportedReason).toMatch(/Lägg till på hemskärmen/)
  })

  it('treats an iPad, which says it is a Mac, like an iPhone', async () => {
    device(MAC, { touchPoints: 5 })
    expect((await message()).unsupportedReason).toMatch(/Lägg till på hemskärmen/)
  })

  it('asks for a newer iOS when the app is already on the home screen', async () => {
    device(IPHONE, { homeScreen: true })
    expect((await message()).unsupportedReason).toMatch(/iOS 16\.4/)
  })

  it('sends people from the installed app to the web app', async () => {
    device(IPHONE, { nativeApp: true })
    expect((await message()).unsupportedReason).toMatch(/installerade appen.*Safari.*hemskärmen/)
    device(ANDROID, { nativeApp: true })
    expect((await message()).unsupportedReason).toMatch(/installerade appen.*Chrome/)
  })

  it('keeps the plain message on other devices, a Mac included', async () => {
    device(ANDROID)
    expect((await message()).unsupportedReason).toBe('Din webbläsare stödjer inte push-notiser.')
    device(MAC)
    expect((await message()).unsupportedReason).toBe('Din webbläsare stödjer inte push-notiser.')
  })
})
