import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { User } from '@supabase/supabase-js'
import { useAppState } from './useAppState'
import { getISOWeek } from '../utils/date'
import { server } from '../test/fakeSupabase'

const ROOM_CODE = 'ABCD2345'
const USER = { id: 'user-1' } as User

vi.mock('../lib/supabase', async () => ({ supabase: (await import('../test/fakeSupabase')).fakeSupabase }))

function storedRoom(lastShoppingWeek: string) {
  return {
    meals: { måndag: 'Lasagne' },
    lastShoppingWeek,
    checkedItems: { Mjölk: true },
    extraItems: [{ id: '1', name: 'Mjölk', category: 'mejeri' }],
    hiddenIngredients: ['Pasta'],
  }
}

function openRoomWith(state: unknown) {
  server.rooms = [{ id: 'a', code: ROOM_CODE, name: 'Familjen', state }]
}

describe('useAppState — new week', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('veckoplanen_session', JSON.stringify({ name: 'Anna', roomCode: ROOM_CODE, mode: 'create' }))
    server.reset()
  })
  afterEach(() => vi.restoreAllMocks())

  it.each([
    { device: 'that has opened the room before', cached: true },
    { device: 'without a local copy of the room', cached: false },
  ])('clears the shopping list on a device $device', async ({ cached }) => {
    openRoomWith(storedRoom('2026-v1'))
    if (cached) localStorage.setItem(`veckoplanen_cache_${ROOM_CODE}`, JSON.stringify(storedRoom('2026-v1')))

    const { result } = renderHook(() => useAppState(USER))

    await waitFor(() => expect(server.saves).toHaveLength(1), { timeout: 2000 })
    expect(server.room()).toMatchObject({ extraItems: [], checkedItems: {}, hiddenIngredients: [], lastShoppingWeek: getISOWeek(), meals: { måndag: 'Lasagne' } })
    expect(result.current.extraItems).toEqual([])
  })

  it('leaves the list alone when it was already started this week', async () => {
    openRoomWith(storedRoom(getISOWeek()))
    // Stale local copy from last week; someone else has since started the new list
    localStorage.setItem(`veckoplanen_cache_${ROOM_CODE}`, JSON.stringify(storedRoom('2026-v1')))

    const { result } = renderHook(() => useAppState(USER))
    await waitFor(() => expect(result.current.roomName).toBe('Familjen'))
    await new Promise(resolve => setTimeout(resolve, 600))

    expect(result.current.extraItems).toHaveLength(1)
    expect(server.saves).toEqual([])
  })
})
