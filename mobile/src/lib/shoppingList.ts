// The week's list, built the same way as in the web app so both show the same
// items. The building blocks come from ../src; what's here mirrors the parts of
// the web app's hooks that can't be imported because they're React hooks:
// allRecipes (useRecipes), allItemsGrouped (useAppState) and toggleItem
// (useShoppingList). Change them together.
import { DEFAULT_CATEGORIES } from '../../../src/constants/categories'
import { DEFAULT_RECIPES } from '../../../src/constants/recipes'
import { getDateForWeekday } from '../../../src/utils/date'
import { fallbackCategory, itemKey } from '../../../src/utils/guessCategory'
import { buildIngredientMap } from '../../../src/utils/ingredients'
import type { Category, Recipe, RoomState, ShoppingListItem } from '../../../src/types'

export const WEEKDAYS = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag']

export interface ListSection {
  category: Category
  items: ShoppingListItem[]
}

export function allRecipes(state: RoomState): Recipe[] {
  const overrides = state.recipeOverrides ?? {}
  const hidden = state.hiddenBuiltin ?? []
  const builtIn = DEFAULT_RECIPES
    .filter(r => !hidden.includes(r.id))
    .map(r => {
      const ov = overrides[r.id]
      return ov ? { ...r, ...ov, ingredients: ov.ingredients?.length ? ov.ingredients : r.ingredients } : r
    })
  return [...builtIn, ...(state.customRecipes ?? [])]
}

/** The list grouped by category, in the order of the chosen store. Empty categories are left out. */
export function buildShoppingList(state: RoomState): ListSection[] {
  const categories = state.categories ?? DEFAULT_CATEGORIES
  // An item can belong to a category that has been deleted
  const existing = (id: string) => categories.some(c => c.id === id) ? id : fallbackCategory(categories)

  // Nothing to buy for a dinner the family ate out instead
  const meals = { ...(state.meals ?? {}) }
  const ateOut = state.ateOut ?? []
  WEEKDAYS.forEach(day => {
    if (ateOut.some(e => e.date === getDateForWeekday(day))) delete meals[day]
  })

  const store = (state.stores ?? []).find(s => s.id === state.activeStoreId)
  const ordered = store
    ? store.categoryOrder
      .map(id => categories.find(c => c.id === id))
      .filter((c): c is Category => c !== undefined)
      .concat(categories.filter(c => !store.categoryOrder.includes(c.id)))
    : categories

  const grouped: Record<string, ShoppingListItem[]> = {}
  ordered.forEach(c => { grouped[c.id] = [] })

  const chosen = state.itemCategories ?? {}
  const hidden = state.hiddenIngredients ?? []
  const ingredients = buildIngredientMap(meals, allRecipes(state), state.householdSize ?? 4, state.mealPortions ?? {})
  Object.entries(ingredients).forEach(([name, info]) => {
    if (hidden.includes(name)) return
    const picked = chosen[itemKey(name)]
    const category = existing(picked && categories.some(c => c.id === picked) ? picked : info.category)
    ;(grouped[category] ??= []).push({ name, amount: info.amount, isExtra: false })
  })
  ;(state.extraItems ?? []).forEach(item => {
    ;(grouped[existing(item.category)] ??= []).push({ name: item.name, amount: item.amount ?? '', isExtra: true, id: item.id })
  })

  return ordered.map(category => ({ category, items: grouped[category.id] })).filter(s => s.items.length > 0)
}

function updatedAverageInterval(existing: number | undefined, lastBought: string | null | undefined, now: number): number | undefined {
  if (!lastBought) return existing
  const daysSince = (now - new Date(lastBought).getTime()) / 86400000
  if (!Number.isFinite(daysSince) || daysSince < 1) return existing
  return existing ? Math.round((existing * 0.7 + daysSince * 0.3) * 10) / 10 : Math.round(daysSince * 10) / 10
}

/** Ticks an item off, or back on, and keeps the purchase history that "köp igen" builds on. */
export function toggleItem(prev: RoomState, itemName: string, category: string, now = Date.now()): RoomState {
  const isChecked = !!prev.checkedItems?.[itemName]
  const next: RoomState = { ...prev, checkedItems: { ...prev.checkedItems, [itemName]: !isChecked } }
  const hist = prev.purchaseHistory ?? {}
  if (!isChecked) {
    const existing = hist[itemName] ?? { count: 0, lastBought: null }
    next.purchaseHistory = {
      ...hist,
      [itemName]: {
        lastBought: new Date(now).toISOString(),
        count: existing.count + 1,
        cat: category,
        averageIntervalDays: updatedAverageInterval(existing.averageIntervalDays, existing.lastBought, now),
      },
    }
  } else if (hist[itemName]) {
    next.purchaseHistory = { ...hist, [itemName]: { ...hist[itemName], count: Math.max(0, hist[itemName].count - 1) } }
  }
  return next
}

export function toggleActivity(state: RoomState, itemName: string): string {
  return state.checkedItems?.[itemName] ? `ångrade "${itemName}"` : `lade "${itemName}" i korgen`
}

/** A new week starts with an empty list, as in the web app. */
export function startWeek(prev: RoomState, week: string): RoomState {
  if (prev.lastShoppingWeek === week) return prev
  return {
    ...prev,
    lastShoppingWeek: week,
    ...(prev.lastShoppingWeek != null ? { checkedItems: {}, extraItems: [], hiddenIngredients: [], weeklySpend: null } : {}),
  }
}
