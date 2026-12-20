import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { User } from '@supabase/supabase-js'
import { useAppState } from './useAppState'
import { getISOWeek } from '../utils/date'
import type { RoomState } from '../types'

const ROOM_CODE = 'ABCD2345'
const USER = { id: 'user-1' } as User

const db = vi.hoisted(() => ({
  state: {} as unknown,
  writes: [] as Partial<RoomState>[],
}))

vi.mock('../lib/supabase', () => {
  const channel = { on: () => channel, subscribe: () => channel }
  return {
    supabase: {
      auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
      channel: () => channel,
      removeChannel: () => {},
      from: () => ({
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: { id: 'room-1', name: 'Familjen', state: db.state }, error: null }) }),
        }),
        update: (values: { state: Partial<RoomState> }) => ({
          eq: async () => { db.writes.push(values.state); return { error: null } },
        }),
        upsert: async () => ({ error: null }),
      }),
    },
  }
})

function storedRoom(lastShoppingWeek: string) {
  return {
    meals: { måndag: 'Lasagne' },
    lastShoppingWeek,
    checkedItems: { Mjölk: true },
    extraItems: [{ id: '1', name: 'Mjölk', category: 'mejeri' }],
  }
}

describe('useAppState — new week', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('veckoplanen_session', JSON.stringify({ name: 'Anna', roomCode: ROOM_CODE, mode: 'create' }))
    db.writes = []
  })
  afterEach(() => vi.restoreAllMocks())

  it.each([
    { device: 'that has opened the room before', cached: true },
    { device: 'without a local copy of the room', cached: false },
  ])('clears the shopping list on a device $device', async ({ cached }) => {
    db.state = storedRoom('2026-v1')
    if (cached) localStorage.setItem(`veckoplanen_cache_${ROOM_CODE}`, JSON.stringify(db.state))

    const { result } = renderHook(() => useAppState(USER))

    await waitFor(() => expect(db.writes).toHaveLength(1), { timeout: 2000 })
    expect(db.writes[0]).toMatchObject({ extraItems: [], checkedItems: {}, lastShoppingWeek: getISOWeek(), meals: { måndag: 'Lasagne' } })
    expect(result.current.extraItems).toEqual([])
  })

  it('leaves the list alone when it was already started this week', async () => {
    db.state = storedRoom(getISOWeek())
    // Stale local copy from last week; someone else has since started the new list
    localStorage.setItem(`veckoplanen_cache_${ROOM_CODE}`, JSON.stringify(storedRoom('2026-v1')))

    const { result } = renderHook(() => useAppState(USER))
    await waitFor(() => expect(result.current.roomName).toBe('Familjen'))
    await new Promise(resolve => setTimeout(resolve, 600))

    expect(result.current.extraItems).toHaveLength(1)
    expect(db.writes).toEqual([])
  })
})
