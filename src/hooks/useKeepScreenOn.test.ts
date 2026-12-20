import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { IDLE_MS, useKeepScreenOn } from './useKeepScreenOn'

const held = new Set<EventTarget>()
const request = vi.fn()

class FakeLock extends EventTarget {
  async release() {
    if (held.delete(this)) this.dispatchEvent(new Event('release'))
  }
}

const touch = () => act(async () => { document.dispatchEvent(new Event('pointerdown')) })
const render = (active = true) => renderHook(props => useKeepScreenOn(props.active), { initialProps: { active } })
const turnOn = (hook: ReturnType<typeof render>) => act(async () => { hook.result.current.toggle() })

describe('useKeepScreenOn', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    held.clear()
    request.mockReset().mockImplementation(async () => { const lock = new FakeLock(); held.add(lock); return lock })
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
  })
  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(navigator, 'wakeLock')
  })

  it('does nothing until turned on, and lets go when turned off', async () => {
    const hook = render()
    expect(request).not.toHaveBeenCalled()
    await turnOn(hook)
    expect(held.size).toBe(1)
    await turnOn(hook)
    expect(held.size).toBe(0)
  })

  it('remembers the choice and lets go when leaving the list', async () => {
    await turnOn(render())
    held.clear()
    const hook = render()
    await act(async () => {})
    expect(held.size).toBe(1)
    hook.unmount()
    await act(async () => {})
    expect(held.size).toBe(0)
  })

  it('lets go when everything is ticked', async () => {
    const hook = render()
    await turnOn(hook)
    await act(async () => { hook.rerender({ active: false }) })
    expect(held.size).toBe(0)
  })

  it('lets go when idle and takes it back on the next touch', async () => {
    const hook = render()
    await turnOn(hook)
    await act(async () => { vi.advanceTimersByTime(IDLE_MS - 1000) })
    await touch()
    await act(async () => { vi.advanceTimersByTime(IDLE_MS - 1000) })
    expect(held.size).toBe(1)
    await act(async () => { vi.advanceTimersByTime(2000) })
    expect(held.size).toBe(0)
    await touch()
    expect(held.size).toBe(1)
  })

  it('takes it back when the app is reopened, without holding two', async () => {
    const hook = render()
    await turnOn(hook)
    await act(async () => { for (const lock of [...held]) await (lock as FakeLock).release() })
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    await touch()
    expect(held.size).toBe(1)
  })

  it('tells when the phone refuses', async () => {
    request.mockRejectedValue(new Error('low power'))
    const hook = render()
    await turnOn(hook)
    expect(hook.result.current.refused).toBe(true)
  })

  it('is hidden where it is not supported', () => {
    Reflect.deleteProperty(navigator, 'wakeLock')
    expect(render().result.current.supported).toBe(false)
  })
})
