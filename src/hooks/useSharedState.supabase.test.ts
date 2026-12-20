import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useSharedState } from './useSharedState'
import type { Category, RoomState } from '../types'

interface Row { id: string; code: string; name: string | null; state: unknown }

const db = vi.hoisted(() => ({
  rows: [] as Row[],
  writes: [] as { id: string; state: unknown }[],
  // When set, room lookups wait for this promise before resolving
  gate: null as Promise<void> | null,
}))

vi.mock('../lib/supabase', () => {
  const channel = { on: () => channel, subscribe: () => channel }
  return {
    supabase: {
      auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
      channel: () => channel,
      removeChannel: () => {},
      rpc: async (_fn: string, args: { join_code: string }) => {
        const row = db.rows.find(r => r.code === args.join_code)
        return { data: row ? [{ joined_room_id: row.id, room_state: row.state, room_name: row.name }] : [], error: null }
      },
      from: () => ({
        select: () => ({
          eq: (_col: string, code: string) => ({
            maybeSingle: async () => {
              if (db.gate) await db.gate
              return { data: db.rows.find(r => r.code === code) ?? null, error: null }
            },
          }),
        }),
        update: (values: { state: unknown }) => ({
          eq: async (_col: string, id: string) => {
            db.writes.push({ id, state: values.state })
            return { error: null }
          },
        }),
        upsert: async () => ({ error: null }),
      }),
    },
  }
})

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
  db.rows = []
  db.writes = []
  db.gate = null
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('useSharedState — switching rooms', () => {
  it('lets you open another room after a room code was not found', async () => {
    db.rows = [{ id: 'b', code: 'ROOMB234', name: 'B', state: makeState({ meals: { måndag: 'Soppa' } }) }]
    const { result, rerender } = renderRoom('WRONG234', false)
    await waitFor(() => expect(result.current.roomNotFound).toBe(true))

    rerender({ code: null, shouldCreate: true })
    rerender({ code: 'ROOMB234', shouldCreate: false })

    await waitFor(() => expect(result.current.state?.meals.måndag).toBe('Soppa'))
    expect(result.current.roomNotFound).toBe(false)
  })

  it('never writes to the previous room while the next one is loading', async () => {
    db.rows = [
      { id: 'a', code: 'ROOMA234', name: 'A', state: makeState({ meals: { måndag: 'Rum A' } }) },
      { id: 'b', code: 'ROOMB234', name: 'B', state: makeState({ meals: { måndag: 'Rum B' } }) },
    ]
    localStorage.setItem('veckoplanen_cache_ROOMB234', JSON.stringify(makeState({ meals: { måndag: 'Rum B' } })))
    const { result, rerender } = renderRoom('ROOMA234')
    await waitFor(() => expect(result.current.state?.meals.måndag).toBe('Rum A'))

    db.gate = new Promise(() => {})
    rerender({ code: 'ROOMB234', shouldCreate: true })
    await waitFor(() => expect(result.current.state?.meals.måndag).toBe('Rum B'))
    act(() => { result.current.updateState(prev => ({ ...prev, meals: { måndag: 'Ändrad i B' } })) })
    await new Promise(resolve => setTimeout(resolve, 600))

    expect(db.writes.filter(w => w.id === 'a')).toEqual([])
  })
})

describe('useSharedState — reading stored state', () => {
  it('keeps portions per day and recipe images', async () => {
    db.rows = [{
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
    db.rows = [{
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
    db.rows = [{ id: 'a', code: 'ROOMA234', name: 'A', state: 'trasig data' }]
    const { result } = renderRoom('ROOMA234')
    await waitFor(() => expect(result.current.error).not.toBeNull())

    act(() => { result.current.updateState(prev => ({ ...prev, meals: { måndag: 'Ny' } })) })
    await new Promise(resolve => setTimeout(resolve, 600))

    expect(db.writes).toEqual([])
  })
})
