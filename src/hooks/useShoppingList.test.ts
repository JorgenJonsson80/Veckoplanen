import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useShoppingList } from './useShoppingList'
import type { RoomState, Category, UpdateStateFn, BudgetWeekRecord } from '../types'

const categories: Category[] = [
  { id: 'kott', name: 'Kött', emoji: '🥩', shelfLife: 3 },
  { id: 'torrvara', name: 'Torrvaror', emoji: '🌾', shelfLife: 90 },
]

function makeState(overrides: Partial<RoomState> = {}): RoomState {
  return {
    meals: {},
    checkedItems: {},
    extraItems: [],
    categories,
    customRecipes: [],
    recipeOverrides: {},
    hiddenBuiltin: [],
    favoriteRecipes: [],
    favoriteWeeks: [],
    activityLog: [],
    purchaseHistory: {},
    budgetHistory: {},
    ...overrides,
  }
}

const ingredientMap = {
  Köttfärs: { amount: '500g', category: 'kott', sources: ['Tacos'] },
}
const emptyIngredientMap = {}

describe('useShoppingList', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('toggleItem checks an unchecked item', () => {
    const state = makeState()
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.toggleItem('Köttfärs', 'kott') })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.checkedItems['Köttfärs']).toBe(true)
  })

  it('toggleItem records purchase history when checking', () => {
    const state = makeState()
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.toggleItem('Köttfärs', 'kott') })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.purchaseHistory['Köttfärs'].count).toBe(1)
    expect(next.purchaseHistory['Köttfärs'].lastBought).toBeTruthy()
  })

  it('toggleItem learns average purchase interval from previous purchases', () => {
    vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-04-22T00:00:00Z').getTime())
    const state = makeState({
      purchaseHistory: { Köttfärs: { lastBought: '2026-04-01T00:00:00.000Z', count: 1, cat: 'kott' } },
    })
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))

    act(() => { result.current.toggleItem('Köttfärs', 'kott') })

    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.purchaseHistory['Köttfärs'].averageIntervalDays).toBe(21)
  })

  it('suggests rebuys from learned purchase interval', () => {
    vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-04-22T00:00:00Z').getTime())
    const state = makeState({
      purchaseHistory: {
        Kaffe: { lastBought: '2026-04-01T00:00:00.000Z', count: 3, cat: 'torrvara', averageIntervalDays: 21 },
      },
    })

    const { result } = renderHook(() => useShoppingList(state, vi.fn() as unknown as UpdateStateFn, emptyIngredientMap, categories))

    expect(result.current.suggestedRebuys).toEqual([
      { name: 'Kaffe', catId: 'torrvara', daysSince: 21, intervalDays: 21 },
    ])
  })

  it('does not suggest rebuying something that was only bought once', () => {
    vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-04-22T00:00:00Z').getTime())
    const state = makeState({
      purchaseHistory: {
        Saffran: { lastBought: '2026-01-01T00:00:00.000Z', count: 1, cat: 'torrvara' },
        // Bought once, then ticked and unticked by mistake
        Tårtljus: { lastBought: '2026-04-01T00:00:00.000Z', count: 1, cat: 'torrvara', averageIntervalDays: 30 },
        // Ticked twice the same day
        Jäst: { lastBought: '2026-01-01T00:00:00.000Z', count: 2, cat: 'torrvara' },
      },
    })

    const { result } = renderHook(() => useShoppingList(state, vi.fn() as unknown as UpdateStateFn, emptyIngredientMap, categories))

    expect(result.current.suggestedRebuys).toEqual([])
  })

  it('suggests the most frequently bought items first and skips those already listed', () => {
    vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-04-22T00:00:00Z').getTime())
    const state = makeState({
      extraItems: [{ id: '1', name: 'smör', category: 'torrvara' }],
      purchaseHistory: {
        Senap: { lastBought: '2025-10-01T00:00:00.000Z', count: 2, averageIntervalDays: 30 },
        Mjölk: { lastBought: '2026-04-10T00:00:00.000Z', count: 12, averageIntervalDays: 7 },
        Smör: { lastBought: '2026-04-01T00:00:00.000Z', count: 8, averageIntervalDays: 14 },
      },
    })

    const { result } = renderHook(() => useShoppingList(state, vi.fn() as unknown as UpdateStateFn, emptyIngredientMap, categories))

    expect(result.current.suggestedRebuys.map(i => i.name)).toEqual(['Mjölk', 'Senap'])
  })


  it('toggleItem unchecks a checked item and decrements count', () => {
    const lastBought = new Date().toISOString()
    const state = makeState({
      checkedItems: { Köttfärs: true },
      purchaseHistory: { Köttfärs: { lastBought, count: 2 } },
    })
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.toggleItem('Köttfärs', 'kott') })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.checkedItems['Köttfärs']).toBe(false)
    expect(next.purchaseHistory['Köttfärs'].count).toBe(1)
    expect(next.purchaseHistory['Köttfärs'].lastBought).toBe(lastBought)
  })

  it('toggleItem preserves lastBought when count reaches zero', () => {
    const lastBought = new Date().toISOString()
    const state = makeState({
      checkedItems: { Köttfärs: true },
      purchaseHistory: { Köttfärs: { lastBought, count: 1 } },
    })
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.toggleItem('Köttfärs', 'kott') })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.purchaseHistory['Köttfärs'].count).toBe(0)
    expect(next.purchaseHistory['Köttfärs'].lastBought).toBe(lastBought)
  })

  it('addExtraItem appends to extraItems', () => {
    const state = makeState()
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.addExtraItem('Ägg', 'torrvara') })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.extraItems).toHaveLength(1)
    expect(next.extraItems[0].name).toBe('Ägg')
    expect(next.extraItems[0].category).toBe('torrvara')
  })

  it('removeExtraItem removes the item by id', () => {
    const state = makeState({ extraItems: [{ id: 'item-1', name: 'Ägg', category: 'torrvara' }] })
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.removeExtraItem('item-1') })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.extraItems).toHaveLength(0)
  })

  describe('editing items', () => {
    function update(state: RoomState, call: (list: ReturnType<typeof useShoppingList>) => void) {
      const updateState = vi.fn() as unknown as UpdateStateFn
      const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
      act(() => { call(result.current) })
      const [updater, activity] = (updateState as ReturnType<typeof vi.fn>).mock.calls[0]
      return { next: updater(state) as RoomState, activity: activity as string }
    }

    it('renames an own item and moves its tick along', () => {
      const state = makeState({ extraItems: [{ id: 'a', name: 'Mjlk', category: 'torrvara' }], checkedItems: { Mjlk: true } })
      const { next, activity } = update(state, list => list.updateExtraItem('a', { name: ' Mjölk ' }))
      expect(next.extraItems[0].name).toBe('Mjölk')
      expect(next.checkedItems).toEqual({ Mjölk: true })
      expect(next.itemCategories).toBeUndefined()
      expect(activity).toBe('ändrade "Mjlk"')
    })

    it('sets and clears the amount of an own item', () => {
      const state = makeState({ extraItems: [{ id: 'a', name: 'Mjölk', category: 'torrvara' }] })
      const { next } = update(state, list => list.updateExtraItem('a', { amount: ' 3 liter ' }))
      expect(next.extraItems[0].amount).toBe('3 liter')
      const { next: cleared } = update(next, list => list.updateExtraItem('a', { amount: '' }))
      expect('amount' in cleared.extraItems[0]).toBe(false)
    })

    it('ignores an empty name', () => {
      const state = makeState({ extraItems: [{ id: 'a', name: 'Mjölk', category: 'torrvara' }] })
      const { next } = update(state, list => list.updateExtraItem('a', { name: '  ' }))
      expect(next.extraItems[0].name).toBe('Mjölk')
    })

    it('remembers where an own item was moved', () => {
      const state = makeState({ extraItems: [{ id: 'a', name: 'Köttbullar', category: 'torrvara' }] })
      const { next, activity } = update(state, list => list.updateExtraItem('a', { category: 'kott' }))
      expect(next.extraItems[0].category).toBe('kott')
      expect(next.itemCategories).toEqual({ köttbullar: 'kott' })
      expect(activity).toBe('flyttade "Köttbullar" till Kött')
    })

    it('remembers where an ingredient was moved, by its name in lower case', () => {
      const state = makeState({ itemCategories: { ost: 'kott' } })
      const { next, activity } = update(state, list => list.setIngredientCategory('Köttfärs', 'torrvara'))
      expect(next.itemCategories).toEqual({ ost: 'kott', köttfärs: 'torrvara' })
      expect(activity).toBe('flyttade "Köttfärs" till Torrvaror')
    })
  })

  it('clearChecked empties checkedItems', () => {
    const state = makeState({ checkedItems: { Köttfärs: true } })
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.clearChecked() })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.checkedItems).toEqual({})
  })

  describe('clearing a list where something is left to buy', () => {
    const ingredients = {
      Köttfärs: { amount: '500g', category: 'kott' },
      Pasta: { amount: '400g', category: 'torrvara' },
      Salt: { amount: '', category: 'torrvara' },
    }
    const extra = (name: string) => ({ id: name, name, category: 'torrvara' })

    function clear(overrides: Partial<RoomState>) {
      const state = makeState({ weeklySpend: 300, hiddenIngredients: ['Salt'], ...overrides })
      const updateState = vi.fn() as unknown as UpdateStateFn
      const { result } = renderHook(() => useShoppingList(state, updateState, ingredients, categories))
      act(() => { result.current.clearChecked() })
      return (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0](state) as RoomState
    }

    it('only removes what was ticked', () => {
      const next = clear({ checkedItems: { Köttfärs: true, Kaffe: true }, extraItems: [extra('Kaffe'), extra('Te')] })
      expect(next.extraItems.map(i => i.name)).toEqual(['Te'])
      expect(next.hiddenIngredients).toEqual(['Salt', 'Köttfärs'])
      expect(next.checkedItems).toEqual({})
      expect(next.weeklySpend).toBe(300)
    })

    it('keeps unticked recipe ingredients when all extra items are ticked', () => {
      const next = clear({ checkedItems: { Köttfärs: true, Kaffe: true }, extraItems: [extra('Kaffe')] })
      expect(next.extraItems).toEqual([])
      expect(next.hiddenIngredients).not.toContain('Pasta')
    })

    it('starts over completely once everything is ticked', () => {
      const next = clear({ checkedItems: { Köttfärs: true, Pasta: true, Kaffe: true }, extraItems: [extra('Kaffe')] })
      expect(next).toMatchObject({ extraItems: [], hiddenIngredients: [], checkedItems: {}, weeklySpend: null })
    })
  })

  it('saveWeeklyList adds to what was already archived the same week', () => {
    let state = makeState()
    const updateState = ((updater: (prev: RoomState) => RoomState) => { state = updater(state) }) as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    const bought = (name: string) => ({ name, amount: '', isExtra: true })

    act(() => { result.current.saveWeeklyList([bought('Kaffe'), bought('Te')], {}) })
    act(() => { result.current.saveWeeklyList([bought('Te'), bought('Ost')], {}) })

    expect(Object.values(state.savedLists!)[0].items.map(i => i.name)).toEqual(['Kaffe', 'Te', 'Ost'])
  })

  it('setWeeklySpend stores budget history for the current week', () => {
    const state = makeState({ budget: 900 })
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))

    act(() => { result.current.setWeeklySpend(840) })

    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    const weekKey = Object.keys(next.budgetHistory ?? {})[0]
    expect(next.weeklySpend).toBe(840)
    expect(next.budgetHistory?.[weekKey]).toMatchObject({ budget: 900, spend: 840 })
  })

  it('keeps the impulse count when the spend is entered, changed or removed afterwards', () => {
    vi.useFakeTimers({ now: new Date('2026-05-14T12:00:00Z') })
    const record = { budget: 900, spend: null, savedAt: '2026-05-14T10:00:00Z', impulseCount: 3 }
    let state = makeState({ budget: 900, budgetHistory: { '2026-v20': record } })
    const updateState = ((updater: (prev: RoomState) => RoomState) => { state = updater(state) }) as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))

    act(() => { result.current.setWeeklySpend(840) })
    expect(state.budgetHistory?.['2026-v20']).toMatchObject({ spend: 840, impulseCount: 3 })
    act(() => { result.current.setBudget(1000) })
    expect(state.budgetHistory?.['2026-v20']).toMatchObject({ budget: 1000, spend: 840, impulseCount: 3 })
    act(() => { result.current.setWeeklySpend(null) })
    expect(state.budgetHistory?.['2026-v20']).toMatchObject({ spend: null, impulseCount: 3 })
    vi.useRealTimers()
  })

  it('budgetSummary compares with the latest week, not week 9', () => {
    const week = (spend: number) => ({ budget: 900, spend, savedAt: '2026-03-01T00:00:00Z' })
    const state = makeState({ budgetHistory: { '2026-v9': week(500), '2026-v10': week(600), '2026-v11': week(700) } })

    const { result } = renderHook(() => useShoppingList(state, vi.fn() as unknown as UpdateStateFn, ingredientMap, categories))

    expect(result.current.budgetSummary.previous?.spend).toBe(700)
  })

  it('budgetSummary exposes current, previous and four week average', () => {
    const state = makeState({
      budgetHistory: {
        '2026-W13': { budget: 900, spend: 700, savedAt: '2026-03-27T00:00:00Z' },
        '2026-W14': { budget: 900, spend: 800, savedAt: '2026-04-03T00:00:00Z' },
        '2026-W15': { budget: 900, spend: 900, savedAt: '2026-04-10T00:00:00Z' },
        '2026-W16': { budget: 900, spend: 1000, savedAt: '2026-04-17T00:00:00Z' },
      },
    })

    const { result } = renderHook(() => useShoppingList(state, vi.fn() as unknown as UpdateStateFn, ingredientMap, categories))

    expect(result.current.budgetSummary.previous?.spend).toBe(1000)
    expect(result.current.budgetSummary.averageSpend).toBe(850)
    expect(result.current.budgetSummary.recordedWeeks).toBe(4)
  })

  it('addExtraItem sets addedDuringShopping flag when passed', () => {
    const state = makeState()
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.addExtraItem('Chips', 'snacks', true) })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.extraItems[0].addedDuringShopping).toBe(true)
  })

  it('addExtraItem defaults addedDuringShopping to false', () => {
    const state = makeState()
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.addExtraItem('Ägg', 'torrvara') })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.extraItems[0].addedDuringShopping).toBe(false)
  })

  it('clearChecked counts checked impulse items and stores in budgetHistory', () => {
    const state = makeState({
      checkedItems: { Chips: true, Ägg: true },
      extraItems: [
        { id: '1', name: 'Chips', category: 'snacks', addedDuringShopping: true },
        { id: '2', name: 'Ägg', category: 'torrvara', addedDuringShopping: false },
      ],
    })
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.clearChecked() })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    const weekRecord = Object.values(next.budgetHistory ?? {})[0] as BudgetWeekRecord | undefined
    expect(weekRecord?.impulseCount).toBe(1)
    expect(next.extraItems).toHaveLength(0)
    expect(next.checkedItems).toEqual({})
  })

  it('clearChecked does not write budgetHistory when no impulse items were checked', () => {
    const state = makeState({
      checkedItems: { Köttfärs: true },
      extraItems: [],
    })
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.clearChecked() })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(Object.keys(next.budgetHistory ?? {})).toHaveLength(0)
  })

  it('logAteOut adds an entry to ateOut', () => {
    const state = makeState()
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.logAteOut('2026-05-14', 350) })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.ateOut).toEqual([{ date: '2026-05-14', amount: 350 }])
  })

  it('logAteOut replaces existing entry for the same date', () => {
    const state = makeState({ ateOut: [{ date: '2026-05-14', amount: 200 }] })
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.logAteOut('2026-05-14', 450) })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.ateOut).toHaveLength(1)
    expect(next.ateOut![0].amount).toBe(450)
  })

  it('removeAteOut removes entry by date', () => {
    const state = makeState({ ateOut: [{ date: '2026-05-14', amount: 300 }, { date: '2026-05-13' }] })
    const updateState = vi.fn() as unknown as UpdateStateFn
    const { result } = renderHook(() => useShoppingList(state, updateState, ingredientMap, categories))
    act(() => { result.current.removeAteOut('2026-05-14') })
    const updater = (updateState as ReturnType<typeof vi.fn>).mock.calls[0][0]
    const next = updater(state)
    expect(next.ateOut).toHaveLength(1)
    expect(next.ateOut![0].date).toBe('2026-05-13')
  })

  describe('monthlySummary', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-05-14T12:00:00Z')) })
    afterEach(() => vi.useRealTimers())

    it('returns zero counts when no data', () => {
      const { result } = renderHook(() => useShoppingList(makeState(), vi.fn() as unknown as UpdateStateFn, emptyIngredientMap, categories))
      expect(result.current.monthlySummary.ateOutCount).toBe(0)
      expect(result.current.monthlySummary.impulseCount).toBe(0)
    })

    it('counts ateOut entries in current month', () => {
      const state = makeState({
        ateOut: [
          { date: '2026-05-10', amount: 200 },
          { date: '2026-05-12' },
          { date: '2026-04-30', amount: 150 },
        ],
      })
      const { result } = renderHook(() => useShoppingList(state, vi.fn() as unknown as UpdateStateFn, emptyIngredientMap, categories))
      expect(result.current.monthlySummary.ateOutCount).toBe(2)
      expect(result.current.monthlySummary.ateOutSpend).toBe(200)
      expect(result.current.monthlySummary.prev.ateOutCount).toBe(1)
      expect(result.current.monthlySummary.prev.ateOutSpend).toBe(150)
    })
  })

  describe('likelyEmptyItems', () => {
    it('flags items past shelf life', () => {
      vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-05-14T00:00:00Z').getTime())
      const state = makeState({
        purchaseHistory: {
          Köttfärs: { lastBought: '2026-05-10T00:00:00Z', count: 1, cat: 'kott' },
        },
      })
      const { result } = renderHook(() => useShoppingList(state, vi.fn() as unknown as UpdateStateFn, ingredientMap, categories))
      expect(result.current.likelyEmptyItems.map(i => i.name)).toContain('Köttfärs')
    })

    it('does not flag recently bought items', () => {
      vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-05-14T00:00:00Z').getTime())
      const state = makeState({
        purchaseHistory: {
          Köttfärs: { lastBought: '2026-05-13T00:00:00Z', count: 1, cat: 'kott' },
        },
      })
      const { result } = renderHook(() => useShoppingList(state, vi.fn() as unknown as UpdateStateFn, ingredientMap, categories))
      expect(result.current.likelyEmptyItems).toHaveLength(0)
    })
  })
})
