// Runs with the web app's tests (npx vitest run in the repo root)
import { describe, it, expect } from 'vitest'
import { DEFAULT_CATEGORIES } from '../../../src/constants/categories'
import { getDateForWeekday } from '../../../src/utils/date'
import type { RoomState } from '../../../src/types'
import { buildShoppingList, startWeek, toggleActivity, toggleItem } from './shoppingList'

function makeState(overrides: Partial<RoomState> = {}): RoomState {
  return {
    meals: { måndag: 'Testgryta', tisdag: 'Testgryta' },
    checkedItems: {},
    extraItems: [],
    categories: DEFAULT_CATEGORIES,
    customRecipes: [{
      id: 'r1', name: 'Testgryta', portions: 4,
      ingredients: [
        { name: 'Lök', amount: '2 st', category: 'gronsaker' },
        { name: 'Grädde', amount: '2 dl', category: 'mejeri' },
      ],
    }],
    recipeOverrides: {},
    hiddenBuiltin: [],
    favoriteRecipes: [],
    favoriteWeeks: [],
    activityLog: [],
    purchaseHistory: {},
    householdSize: 4,
    ...overrides,
  }
}

const view = (state: RoomState) =>
  buildShoppingList(state).map(s => [s.category.id, s.items.map(i => `${i.name}${i.amount ? ` ${i.amount}` : ''}`)])

describe('buildShoppingList', () => {
  it('adds up the week’s ingredients per category, in category order, without empty ones', () => {
    expect(view(makeState())).toEqual([['gronsaker', ['Lök 4 st']], ['mejeri', ['Grädde 4 dl']]])
  })

  it('scales to the household and to a day’s own portions', () => {
    expect(view(makeState({ householdSize: 2 }))[0]).toEqual(['gronsaker', ['Lök 2 st']])
    expect(view(makeState({ householdSize: 2, mealPortions: { måndag: 8 } }))[0]).toEqual(['gronsaker', ['Lök 5 st']])
  })

  it('puts own items in their category, and in Övrigt when that category is gone', () => {
    const state = makeState({
      meals: {},
      extraItems: [
        { id: 'e1', name: 'Chips', category: 'snacks', amount: '2 påsar' },
        { id: 'e2', name: 'Mjöl', category: 'bakning' },
      ],
    })
    expect(view(state)).toEqual([['snacks', ['Chips 2 påsar']], ['ovrigt', ['Mjöl']]])
    expect(buildShoppingList(state)[0].items[0]).toMatchObject({ isExtra: true, id: 'e1' })
  })

  it('leaves out what the family has at home and the days they ate out', () => {
    expect(view(makeState({ hiddenIngredients: ['Lök'] }))).toEqual([['mejeri', ['Grädde 4 dl']]])
    expect(view(makeState({ ateOut: [{ date: getDateForWeekday('måndag') }] }))).toEqual([['gronsaker', ['Lök 2 st']], ['mejeri', ['Grädde 2 dl']]])
  })

  it('puts an item where the household moved it, unless that category was deleted', () => {
    expect(view(makeState({ itemCategories: { lök: 'kryddor' } }))).toEqual([['mejeri', ['Grädde 4 dl']], ['kryddor', ['Lök 4 st']]])
    expect(view(makeState({ itemCategories: { lök: 'borttagen' } }))[0]).toEqual(['gronsaker', ['Lök 4 st']])
  })

  it('follows the chosen store’s order', () => {
    const state = makeState({ stores: [{ id: 's1', name: 'ICA', emoji: '🛒', categoryOrder: ['mejeri', 'gronsaker'] }], activeStoreId: 's1' })
    expect(view(state).map(([id]) => id)).toEqual(['mejeri', 'gronsaker'])
  })
})

describe('toggleItem', () => {
  const now = new Date('2026-12-29T12:00:00Z').getTime()

  it('ticks an item off and counts the purchase, and undoes both', () => {
    const ticked = toggleItem(makeState(), 'Lök', 'gronsaker', now)
    expect(ticked.checkedItems).toEqual({ Lök: true })
    expect(ticked.purchaseHistory.Lök).toEqual({ lastBought: '2026-12-29T12:00:00.000Z', count: 1, cat: 'gronsaker', averageIntervalDays: undefined })
    const unticked = toggleItem(ticked, 'Lök', 'gronsaker', now)
    expect(unticked.checkedItems).toEqual({ Lök: false })
    expect(unticked.purchaseHistory.Lök.count).toBe(0)
  })

  it('learns how often an item is bought', () => {
    const bought = makeState({ purchaseHistory: { Lök: { lastBought: '2026-12-19T12:00:00Z', count: 3, averageIntervalDays: 14 } } })
    expect(toggleItem(bought, 'Lök', 'gronsaker', now).purchaseHistory.Lök).toMatchObject({ count: 4, averageIntervalDays: 12.8 })
  })

  it('describes the change for the activity log', () => {
    expect(toggleActivity(makeState(), 'Lök')).toBe('lade "Lök" i korgen')
    expect(toggleActivity(makeState({ checkedItems: { Lök: true } }), 'Lök')).toBe('ångrade "Lök"')
  })
})

describe('startWeek', () => {
  it('empties last week’s list when a new week starts, and only then', () => {
    const lastWeek = makeState({ lastShoppingWeek: '2026-v52', checkedItems: { Lök: true }, extraItems: [{ id: 'e1', name: 'Chips', category: 'snacks' }] })
    expect(startWeek(lastWeek, '2026-v53')).toMatchObject({ lastShoppingWeek: '2026-v53', checkedItems: {}, extraItems: [] })
    expect(startWeek(lastWeek, '2026-v52')).toBe(lastWeek)
  })

  it('keeps the list the first time a week is noted', () => {
    const fresh = makeState({ checkedItems: { Lök: true } })
    expect(startWeek(fresh, '2026-v53')).toMatchObject({ lastShoppingWeek: '2026-v53', checkedItems: { Lök: true } })
  })
})
