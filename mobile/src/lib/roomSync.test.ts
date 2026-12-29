// Runs with the web app's tests (npx vitest run in the repo root), against the
// same in-memory server as the web app's own sync tests
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fakeSupabase, server } from '../../../src/test/fakeSupabase'
import type { RoomState } from '../../../src/types'
import { RoomSync } from './roomSync'
import { toggleItem } from './shoppingList'

function roomState(overrides: Partial<RoomState> = {}): RoomState {
  return {
    rev: 1,
    meals: { måndag: 'Tacos' },
    checkedItems: {},
    extraItems: [],
    categories: [{ id: 'ovrigt', name: 'Övrigt', emoji: '🛒', shelfLife: 30 }],
    customRecipes: [],
    recipeOverrides: {},
    hiddenBuiltin: [],
    favoriteRecipes: [],
    favoriteWeeks: [],
    activityLog: [],
    purchaseHistory: {},
    ...overrides,
  }
}

let shown: { state: RoomState; name: string | null }[]
let saveError: string | null
let sync: RoomSync

function openSync() {
  sync = new RoomSync(fakeSupabase as unknown as SupabaseClient, 'Jörgen', {
    onState: (state, name) => shown.push({ state, name }),
    onSaveError: message => { saveError = message },
  })
  return sync.open('ABCD1234')
}

const tick = (name: string) => sync.update(prev => toggleItem(prev, name, 'ovrigt'), `lade "${name}" i korgen`)
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)

describe('RoomSync', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    server.reset()
    server.rooms.push({ id: 'a', code: 'ABCD1234', name: 'Familjen', state: roomState() })
    shown = []
    saveError = null
  })
  afterEach(() => {
    sync?.close()
    vi.useRealTimers()
  })

  it('opens the room by its code and shows it with its name', async () => {
    await openSync()
    expect(shown.at(-1)).toMatchObject({ name: 'Familjen', state: { meals: { måndag: 'Tacos' } } })
    expect(server.saves).toHaveLength(0)
  })

  it('saves a tick with a newer revision and says who did it', async () => {
    await openSync()
    tick('Mjölk')
    expect(sync.state?.checkedItems).toEqual({ Mjölk: true })
    await wait(600)
    expect(server.saves).toHaveLength(1)
    expect(server.room().checkedItems).toEqual({ Mjölk: true })
    expect(server.room().rev).toBeGreaterThan(1)
    expect(server.room().activityLog[0]).toMatchObject({ user: 'Jörgen', action: 'lade "Mjölk" i korgen' })
  })

  it('keeps both when someone else changes the room before the tick is saved', async () => {
    await openSync()
    tick('Mjölk')
    server.editFromOtherDevice(s => ({ ...s, meals: { ...s.meals, tisdag: 'Pannkakor' }, checkedItems: { ...s.checkedItems, Ägg: true } }))
    await wait(600)
    expect(server.room().meals).toEqual({ måndag: 'Tacos', tisdag: 'Pannkakor' })
    expect(server.room().checkedItems).toEqual({ Mjölk: true, Ägg: true })
    expect(sync.state?.checkedItems).toEqual({ Mjölk: true, Ägg: true })
  })

  it('merges instead of overwriting when a save was missed over realtime', async () => {
    await openSync()
    server.realtime = false
    server.editFromOtherDevice(s => ({ ...s, checkedItems: { Ägg: true } }))
    tick('Mjölk')
    await wait(600)
    expect(server.room().checkedItems).toEqual({ Mjölk: true, Ägg: true })
  })

  it('tells when it can’t save, and saves once the connection is back', async () => {
    await openSync()
    server.offline = true
    tick('Mjölk')
    await wait(600)
    expect(saveError).toBe('Kunde inte spara – försöker igen.')
    expect(server.saves).toHaveLength(0)
    server.offline = false
    await wait(4100)
    expect(server.room().checkedItems).toEqual({ Mjölk: true })
    expect(saveError).toBeNull()
  })

  it('takes in what others save while the app shows the room', async () => {
    await openSync()
    server.editFromOtherDevice(s => ({ ...s, checkedItems: { Ägg: true } }))
    await wait(10)
    expect(shown.at(-1)?.state.checkedItems).toEqual({ Ägg: true })
    expect(server.saves).toHaveLength(0)
  })

  it('refuses a room it can’t read instead of saving over it', async () => {
    server.rooms[0].state = 'trasig'
    await expect(openSync()).rejects.toThrow('Rummets data kunde inte läsas.')
    expect(server.saves).toHaveLength(0)
  })

  it('stops saving once closed', async () => {
    await openSync()
    tick('Mjölk')
    sync.close()
    await wait(600)
    expect(server.saves).toHaveLength(0)
  })
})
