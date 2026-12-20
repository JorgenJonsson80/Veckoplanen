import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useSharedState } from './useSharedState'
import { server } from '../test/fakeSupabase'
import type { Category, RoomState } from '../types'

vi.mock('../lib/supabase', async () => ({ supabase: (await import('../test/fakeSupabase')).fakeSupabase }))

const NO_CATEGORIES: Category[] = []

function makeState(overrides: Partial<RoomState> = {}): RoomState {
  return {
    meals: {}, checkedItems: {}, extraItems: [], categories: [], customRecipes: [], recipeOverrides: {},
    hiddenBuiltin: [], favoriteRecipes: [], favoriteWeeks: [], activityLog: [], purchaseHistory: {}, budgetHistory: {},
    ...overrides,
  }
}

function renderRoom(code: string | null, shouldCreate = true) {
  return renderHook(
    (props: { code: string | null; shouldCreate: boolean }) =>
      useSharedState(props.code, 'Kalle', NO_CATEGORIES, 'user-1', props.shouldCreate),
    { initialProps: { code, shouldCreate } }
  )
}

beforeEach(() => {
  localStorage.clear()
  server.reset()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('useSharedState — switching rooms', () => {
  it('lets you open another room after a room code was not found', async () => {
    server.rooms = [{ id: 'b', code: 'ROOMB234', name: 'B', state: makeState({ meals: { måndag: 'Soppa' } }) }]
    const { result, rerender } = renderRoom('WRONG234', false)
    await waitFor(() => expect(result.current.roomNotFound).toBe(true))

    rerender({ code: null, shouldCreate: true })
    rerender({ code: 'ROOMB234', shouldCreate: false })

    await waitFor(() => expect(result.current.state?.meals.måndag).toBe('Soppa'))
    expect(result.current.roomNotFound).toBe(false)
  })

  it('never writes to the previous room while the next one is loading', async () => {
    server.rooms = [
      { id: 'a', code: 'ROOMA234', name: 'A', state: makeState({ meals: { måndag: 'Rum A' } }) },
      { id: 'b', code: 'ROOMB234', name: 'B', state: makeState({ meals: { måndag: 'Rum B' } }) },
    ]
    localStorage.setItem('veckoplanen_cache_ROOMB234', JSON.stringify(makeState({ meals: { måndag: 'Rum B' } })))
    const { result, rerender } = renderRoom('ROOMA234')
    await waitFor(() => expect(result.current.state?.meals.måndag).toBe('Rum A'))

    server.lookupGate = new Promise(() => {})
    rerender({ code: 'ROOMB234', shouldCreate: true })
    await waitFor(() => expect(result.current.state?.meals.måndag).toBe('Rum B'))
    act(() => { result.current.updateState(prev => ({ ...prev, meals: { måndag: 'Ändrad i B' } })) })
    await new Promise(resolve => setTimeout(resolve, 600))

    expect(server.saves.filter(save => save.id === 'a')).toEqual([])
  })
})

describe('useSharedState — reading stored state', () => {
  it('keeps portions per day and recipe images', async () => {
    server.rooms = [{
      id: 'a', code: 'ROOMA234', name: 'A',
      state: makeState({
        mealPortions: { måndag: 6 },
        customRecipes: [{ id: 'r1', name: 'Soppa', ingredients: [], imageUrl: 'https://example.com/soppa.jpg' }],
      }),
    }]
    const { result } = renderRoom('ROOMA234')
    await waitFor(() => expect(result.current.state?.customRecipes).toHaveLength(1))

    expect(result.current.state?.mealPortions).toEqual({ måndag: 6 })
    expect(result.current.state?.customRecipes[0].imageUrl).toBe('https://example.com/soppa.jpg')
  })

  it('keeps the rest of the room when a single value is too long', async () => {
    const longName = 'x'.repeat(140)
    server.rooms = [{
      id: 'a', code: 'ROOMA234', name: 'A',
      state: makeState({
        meals: { måndag: 'Lasagne' },
        purchaseHistory: { Mjölk: { lastBought: '2026-12-01T00:00:00.000Z', count: 4 } },
        customRecipes: [{ id: 'r1', name: 'Importerat', ingredients: [{ name: longName, amount: '1 st', category: 'ovrigt' }] }],
      }),
    }]
    const { result } = renderRoom('ROOMA234')
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.state?.meals.måndag).toBe('Lasagne')
    expect(result.current.state?.purchaseHistory.Mjölk.count).toBe(4)
    expect(result.current.state?.customRecipes[0].ingredients[0].name).toHaveLength(100)
  })

  it('does not overwrite a room whose stored state cannot be read at all', async () => {
    server.rooms = [{ id: 'a', code: 'ROOMA234', name: 'A', state: 'trasig data' }]
    const { result } = renderRoom('ROOMA234')
    await waitFor(() => expect(result.current.error).not.toBeNull())

    act(() => { result.current.updateState(prev => ({ ...prev, meals: { måndag: 'Ny' } })) })
    await new Promise(resolve => setTimeout(resolve, 600))

    expect(server.saves).toEqual([])
  })
})

describe('useSharedState — several people at the same time', () => {
  const tick = (name: string) => (prev: RoomState): RoomState => ({ ...prev, checkedItems: { ...prev.checkedItems, [name]: true } })
  const pause = (ms: number) => act(() => new Promise<void>(resolve => setTimeout(resolve, ms)))

  async function openRoom(state: Partial<RoomState> = {}) {
    server.rooms = [{ id: 'a', code: 'ROOMA234', name: 'A', state: makeState(state) }]
    const hook = renderRoom('ROOMA234')
    await waitFor(() => expect(hook.result.current.synced).toBe(true))
    await pause(30)
    return hook
  }

  it("shows someone else's tick right after ticking something yourself", async () => {
    const { result } = await openRoom({ rev: 1 })

    act(() => { result.current.updateState(tick('Mjölk')) })
    act(() => { server.editFromOtherDevice(tick('Bröd')) })

    await waitFor(() => expect(result.current.state?.checkedItems).toEqual({ Mjölk: true, Bröd: true }))
    await waitFor(() => expect(server.room().checkedItems).toEqual({ Mjölk: true, Bröd: true }))
  })

  it('keeps both ticks when the other one is saved just before yours and realtime is down', async () => {
    const { result } = await openRoom({ rev: 1 })
    server.realtime = false
    server.beforeSave = () => { server.beforeSave = null; server.editFromOtherDevice(tick('Bröd')) }

    act(() => { result.current.updateState(tick('Mjölk')) })

    await waitFor(() => expect(server.room().checkedItems).toEqual({ Mjölk: true, Bröd: true }), { timeout: 2000 })
    expect(result.current.state?.checkedItems).toEqual({ Mjölk: true, Bröd: true })
  })

  it('keeps every tick while two people tick continuously', async () => {
    const { result } = await openRoom({ rev: 1 })
    const expected: Record<string, boolean> = {}
    for (let i = 0; i < 12; i += 1) {
      expected[`min-${i}`] = expected[`din-${i}`] = true
      act(() => { result.current.updateState(tick(`min-${i}`)) })
      act(() => { server.editFromOtherDevice(tick(`din-${i}`)) })
      await pause(i % 3 === 0 ? 600 : 40)
    }

    await waitFor(() => expect(server.room().checkedItems).toEqual(expected), { timeout: 3000 })
    await waitFor(() => expect(result.current.state?.checkedItems).toEqual(expected))
  }, 15_000)

  it('does not undo typing when an earlier save comes back', async () => {
    const { result } = await openRoom({ rev: 1 })
    const type = (value: string) => act(() => { result.current.updateState(prev => ({ ...prev, meals: { måndag: value } })) })

    type('Lasa')
    server.beforeSave = () => { server.beforeSave = null; setTimeout(() => type('Lasagne'), 0) }
    await pause(560)
    expect(result.current.state?.meals.måndag).toBe('Lasagne')
    await waitFor(() => expect(server.room().meals.måndag).toBe('Lasagne'), { timeout: 2000 })
  })

  it('works with rooms saved by the previous version of the app', async () => {
    const { result } = await openRoom()

    act(() => { result.current.updateState(tick('Mjölk')) })
    await waitFor(() => expect(server.room().checkedItems).toEqual({ Mjölk: true }), { timeout: 2000 })
    act(() => { server.editFromOtherDevice(tick('Bröd'), { oldApp: true }) })
    await waitFor(() => expect(result.current.state?.checkedItems).toEqual({ Mjölk: true, Bröd: true }))
    act(() => { result.current.updateState(tick('Ost')) })

    await waitFor(() => expect(server.room().checkedItems).toEqual({ Mjölk: true, Bröd: true, Ost: true }), { timeout: 2000 })
  })

  it('saves once and then stays quiet, also when a value is too long to store', async () => {
    const { result } = await openRoom({ rev: 1 })

    act(() => { result.current.updateState(prev => ({ ...prev, extraItems: [{ id: '1', name: 'x'.repeat(150), category: 'ovrigt' }] })) })
    await pause(1500)

    expect(server.saves).toHaveLength(1)
    expect(result.current.state?.extraItems[0].name).toHaveLength(100)
  })

  it('catches up on missed changes when the app is brought back', async () => {
    const { result } = await openRoom({ rev: 1 })
    server.realtime = false
    server.editFromOtherDevice(tick('Bröd'))

    act(() => { document.dispatchEvent(new Event('visibilitychange')) })

    await waitFor(() => expect(result.current.state?.checkedItems).toEqual({ Bröd: true }))
  })
})

describe('useSharedState — without signal', () => {
  const tick = (name: string) => (prev: RoomState): RoomState => ({ ...prev, checkedItems: { ...prev.checkedItems, [name]: true } })
  const pause = (ms: number) => act(() => new Promise<void>(resolve => setTimeout(resolve, ms)))

  beforeEach(() => {
    server.rooms = [{ id: 'a', code: 'ROOMA234', name: 'A', state: makeState({ rev: 1 }) }]
  })

  it('saves the ticks once the signal is back', async () => {
    const { result } = renderRoom('ROOMA234')
    await waitFor(() => expect(result.current.synced).toBe(true))
    await pause(30)
    server.offline = true
    act(() => { result.current.updateState(tick('Mjölk')) })
    await waitFor(() => expect(result.current.syncError).toContain('finns kvar på enheten'), { timeout: 2000 })

    server.offline = false
    server.editFromOtherDevice(tick('Bröd'))
    act(() => { window.dispatchEvent(new Event('online')) })

    await waitFor(() => expect(server.room().checkedItems).toEqual({ Mjölk: true, Bröd: true }), { timeout: 2000 })
    await waitFor(() => expect(result.current.syncError).toBeNull())
  })

  it('still saves them if the app was closed in between', async () => {
    const first = renderRoom('ROOMA234')
    await waitFor(() => expect(first.result.current.synced).toBe(true))
    await pause(30)
    server.offline = true
    act(() => { first.result.current.updateState(tick('Mjölk')) })
    first.unmount()

    server.offline = false
    server.editFromOtherDevice(tick('Bröd'))
    const second = renderRoom('ROOMA234')

    await waitFor(() => expect(server.room().checkedItems).toEqual({ Mjölk: true, Bröd: true }), { timeout: 2000 })
    expect(second.result.current.state?.checkedItems).toEqual({ Mjölk: true, Bröd: true })
    await waitFor(() => expect(localStorage.getItem('veckoplanen_unsaved_base_ROOMA234')).toBeNull())
  })

  it('connects by itself when the app was opened without signal', async () => {
    localStorage.setItem('veckoplanen_cache_ROOMA234', JSON.stringify(makeState({ rev: 1 })))
    server.offline = true
    const { result } = renderRoom('ROOMA234')
    await waitFor(() => expect(result.current.error).not.toBeNull())
    act(() => { result.current.updateState(tick('Mjölk')) })

    server.offline = false
    server.editFromOtherDevice(tick('Bröd'))
    act(() => { window.dispatchEvent(new Event('online')) })

    await waitFor(() => expect(server.room().checkedItems).toEqual({ Mjölk: true, Bröd: true }), { timeout: 2000 })
    expect(result.current.error).toBeNull()
  })
})
