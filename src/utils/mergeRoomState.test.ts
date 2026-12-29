import { describe, it, expect } from 'vitest'
import { isSameContent, mergeRoomState } from './mergeRoomState'
import { parseRoomState } from './parseRoomState'
import type { RoomState } from '../types'

function makeState(overrides: Partial<RoomState> = {}): RoomState {
  return {
    meals: {}, checkedItems: {}, extraItems: [], categories: [], customRecipes: [], recipeOverrides: {},
    hiddenBuiltin: [], favoriteRecipes: [], favoriteWeeks: [], activityLog: [], purchaseHistory: {}, budgetHistory: {},
    ...overrides,
  }
}
const item = (name: string) => ({ id: name, name, category: 'ovrigt' })
const category = (id: string) => ({ id, name: id, emoji: '🥕', shelfLife: 7 })

describe('mergeRoomState', () => {
  const base = makeState({
    rev: 1,
    meals: { måndag: 'Tacos', tisdag: 'Soppa' },
    checkedItems: { Ost: true },
    extraItems: [item('Ost'), item('Kaffe')],
    categories: [category('a'), category('b'), category('c')],
  })

  it('takes the server version when nothing changed here', () => {
    const remote = makeState({ rev: 2, meals: { måndag: 'Pizza' } })
    expect(mergeRoomState(base, { ...base }, remote)).toBe(remote)
  })

  it('keeps the local version when nothing changed on the server', () => {
    const local = { ...base, checkedItems: { Mjölk: true }, extraItems: [item('Kaffe'), item('Mjölk')] }
    expect(isSameContent(mergeRoomState(base, local, { ...base, rev: 2 }), local)).toBe(true)
  })

  it("keeps both people's ticks, also when one of them unticks something", () => {
    const local = { ...base, checkedItems: { Ost: false, Mjölk: true } }
    const remote = { ...base, rev: 2, checkedItems: { Ost: true, Bröd: true } }
    expect(mergeRoomState(base, local, remote).checkedItems).toEqual({ Ost: false, Mjölk: true, Bröd: true })
  })

  it('keeps wishes that two people make at the same time, and survives a reload', () => {
    const wish = (id: string) => ({ id, day: 'fredag', meal: id, by: id, time: '2026-12-20T10:00:00.000Z' })
    const local = { ...base, mealWishes: [wish('Tacos')] }
    const remote = { ...base, rev: 2, mealWishes: [wish('Pizza')] }
    const merged = mergeRoomState(base, local, remote)
    expect(merged.mealWishes).toEqual([wish('Pizza'), wish('Tacos')])
    expect(parseRoomState(JSON.parse(JSON.stringify(merged)))?.mealWishes).toEqual(merged.mealWishes)
  })

  it('keeps the categories that two people pick for items at the same time', () => {
    const local = { ...base, itemCategories: { mjöl: 'a' } }
    const remote = { ...base, rev: 2, itemCategories: { ost: 'b' } }
    const merged = mergeRoomState(base, local, remote)
    expect(merged.itemCategories).toEqual({ mjöl: 'a', ost: 'b' })
    expect(parseRoomState(JSON.parse(JSON.stringify(merged)))?.itemCategories).toEqual({ mjöl: 'a', ost: 'b' })
  })

  it('counts one purchase when both tick the same item', () => {
    const bought = (count: number) => ({ Mjölk: { count, lastBought: `2026-12-0${count}T00:00:00.000Z` } })
    const merged = mergeRoomState(
      { ...base, purchaseHistory: bought(3) }, { ...base, purchaseHistory: bought(4) }, { ...base, purchaseHistory: bought(4) }
    )
    expect(merged.purchaseHistory.Mjölk.count).toBe(4)
  })

  it('combines added and removed items', () => {
    const local = { ...base, extraItems: [item('Kaffe'), item('Mjölk')] }
    const remote = { ...base, extraItems: [item('Ost'), item('Kaffe'), item('Bröd')] }
    expect(mergeRoomState(base, local, remote).extraItems.map(i => i.name)).toEqual(['Kaffe', 'Bröd', 'Mjölk'])
  })

  it('does not bring back something removed on the server', () => {
    const local = { ...base, checkedItems: { Ost: true, Kaffe: true } }
    const remote = { ...base, extraItems: [item('Kaffe')] }
    expect(mergeRoomState(base, local, remote).extraItems.map(i => i.name)).toEqual(['Kaffe'])
  })

  it('merges meals per day and lets this device win for the same day', () => {
    const local = { ...base, meals: { måndag: 'Lax', tisdag: 'Soppa' } }
    const remote = { ...base, meals: { måndag: 'Pizza', tisdag: 'Gryta' } }
    expect(mergeRoomState(base, local, remote).meals).toEqual({ måndag: 'Lax', tisdag: 'Gryta' })
  })

  it('keeps a new category order together with a category added by someone else', () => {
    const local = { ...base, categories: [category('c'), category('a'), category('b')] }
    const remote = { ...base, categories: [...base.categories, category('d')] }
    expect(mergeRoomState(base, local, remote).categories.map(c => c.id)).toEqual(['c', 'a', 'b', 'd'])
  })

  it('interleaves the activity log with the newest entry first', () => {
    const entry = (hour: string) => ({ user: 'A', action: hour, time: `2026-12-20T${hour}:00:00.000Z` })
    const local = { ...base, activityLog: [entry('12'), entry('09')] }
    const remote = { ...base, activityLog: [entry('11'), entry('09')] }
    expect(mergeRoomState({ ...base, activityLog: [entry('09')] }, local, remote).activityLog.map(e => e.action)).toEqual(['12', '11', '09'])
  })

  it("does not carry ticks from last week's list over to a new one", () => {
    const lastWeek = { ...base, lastShoppingWeek: '2026-v50', checkedItems: {} }
    const local = { ...lastWeek, checkedItems: { Mjölk: true }, extraItems: [...base.extraItems, item('Blöjor')] }
    const remote = { ...lastWeek, lastShoppingWeek: '2026-v51', extraItems: [item('Mjölk')] }
    const merged = mergeRoomState(lastWeek, local, remote)
    expect(merged.checkedItems).toEqual({})
    expect(merged.extraItems.map(i => i.name)).toEqual(['Mjölk', 'Blöjor'])
  })

  it('keeps ticks made after both devices have started the new week', () => {
    const lastWeek = { ...base, lastShoppingWeek: '2026-v50', checkedItems: { Mjölk: true } }
    const local = { ...lastWeek, lastShoppingWeek: '2026-v51', checkedItems: { Ost: true } }
    const remote = { ...lastWeek, lastShoppingWeek: '2026-v51', checkedItems: { Mjölk: true } }
    expect(mergeRoomState(lastWeek, local, remote).checkedItems).toEqual({ Mjölk: true, Ost: true })
  })
})
