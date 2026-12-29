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
