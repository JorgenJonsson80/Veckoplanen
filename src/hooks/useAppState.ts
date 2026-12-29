import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSharedState } from './useSharedState'
import { useRecipes } from './useRecipes'
import { useMealPlan } from './useMealPlan'
import { useShoppingList } from './useShoppingList'
import { DEFAULT_CATEGORIES } from '../constants/categories'
import { getISOWeek, getDateForWeekday } from '../utils/date'
import { WEEKDAYS } from './useSharedState'
import { buildIngredientMap } from '../utils/ingredients'
import { FALLBACK_CATEGORY, fallbackCategory, guessCategory, itemKey } from '../utils/guessCategory'
import type { User } from '@supabase/supabase-js'
import { errMsg } from '../utils/error'
import type { Session, Category, Store, ShoppingListItem, RecipeDraft } from '../types'

type StoreDraft = Omit<Store, 'id'> & { id: string | null }

const SESSION_KEY = 'veckoplanen_session'

function recentRoomsKey(userId: string): string {
  return `veckoplanen_recent_rooms_${userId}`
}

export function getRecentRooms(userId: string): Session[] {
  try { return JSON.parse(localStorage.getItem(recentRoomsKey(userId)) || '[]') }
  catch { return [] }
}

function saveRecentRoom(userId: string, sess: Session) {
  const key = recentRoomsKey(userId)
  const rooms = getRecentRooms(userId).filter(r => !(r.roomCode === sess.roomCode && r.mode === sess.mode))
  rooms.unshift({ ...sess, lastUsed: Date.now() })
  localStorage.setItem(key, JSON.stringify(rooms.slice(0, 5)))
}

export function useAppState(user: User | null, authLoading = false) {
  const [session, setSession] = useState<Session | null>(() => {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') }
    catch { return null }
  })

  const [appError, setAppError] = useState<string | null>(null)
  const [switchingRoom, setSwitchingRoom] = useState(false)

  const { state, loading, synced, error, syncError, clearSyncError, roomNotFound, roomName, renameRoom, updateState, deleteRoom } = useSharedState(
    session?.roomCode ?? null,
    session?.name ?? 'Användare',
    DEFAULT_CATEGORIES,
    user?.id ?? null,
    session?.mode !== 'join',
    session?.roomName ?? null,
    authLoading
  )

  function handleStart(sess: Session) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(sess))
    if (user?.id) saveRecentRoom(user.id, sess)
    setSession(sess)
    setSwitchingRoom(false)
  }

  function handleSwitchRoom() {
    setSwitchingRoom(true)
  }

  function cancelSwitchRoom() {
    setSwitchingRoom(false)
  }

  function convertToFamilyRoom() {
    if (session && session.mode === 'solo') handleStart({ ...session, mode: 'create' })
  }

  async function handleDeleteRoom(signOut: () => Promise<void>) {
    const { error: delErr } = await deleteRoom()
    if (delErr) { setAppError('Kunde inte radera rummet: ' + errMsg(delErr)); return }
    if (user?.id && session?.roomCode) {
      const updated = getRecentRooms(user.id).filter(r => r.roomCode !== session.roomCode)
      localStorage.setItem(recentRoomsKey(user.id), JSON.stringify(updated))
    }
    localStorage.removeItem(SESSION_KEY)
    setSession(null)
  }

  function handleSignOut(signOut: () => Promise<void>) {
    localStorage.removeItem(SESSION_KEY)
    setSession(null)
    signOut()
  }

  function clearRoomNotFound() {
    if (user?.id && session?.roomCode) {
      const updated = getRecentRooms(user.id).filter(r => r.roomCode !== session.roomCode)
      localStorage.setItem(recentRoomsKey(user.id), JSON.stringify(updated))
    }
    localStorage.removeItem(SESSION_KEY)
    setSession(null)
  }

  const { allRecipes, favoriteRecipes, saveRecipe: saveRecipeData, deleteRecipe, toggleFavoriteRecipe } = useRecipes(state, updateState)
  const categories = useMemo((): Category[] => state?.categories ?? DEFAULT_CATEGORIES, [state])

  const householdSize = state?.householdSize ?? 4

  const mealsForShopping = useMemo(() => {
    const ateOut = state?.ateOut ?? []
    if (ateOut.length === 0) return state?.meals ?? {}
    const result = { ...(state?.meals ?? {}) }
    WEEKDAYS.forEach(day => {
      if (ateOut.some(e => e.date === getDateForWeekday(day))) delete result[day]
    })
    return result
  }, [state?.meals, state?.ateOut])

  const mealPortions = state?.mealPortions ?? {}

  // Items can belong to a category that has been deleted. Without this they
  // would be counted but never shown.
  const existingCategory = useCallback(
    (id: string) => categories.some(c => c.id === id) ? id : fallbackCategory(categories),
    [categories]
  )

  const itemCategories = useMemo(() => state?.itemCategories ?? {}, [state?.itemCategories])

  const ingredientMap = useMemo(() => {
    const map = buildIngredientMap(mealsForShopping, allRecipes, householdSize, mealPortions)
    return Object.fromEntries(Object.entries(map).map(([name, info]) => {
      const chosen = itemCategories[itemKey(name)]
      const category = chosen && categories.some(c => c.id === chosen) ? chosen : info.category
      return [name, { ...info, category: existingCategory(category) }]
    }))
  }, [mealsForShopping, allRecipes, householdSize, mealPortions, existingCategory, itemCategories, categories])

  const {
    meals,
    savedMeals,
    favoriteWeeks,
    setMeal,
    mealWishes,
    wishMeal,
    removeMealWish,
    acceptMealWish,
    saveMealPlan,
    loadMealPlan,
    saveFavoriteWeek,
    loadFavoriteWeek,
    deleteFavoriteWeek,
    generateWeekFromMeals,
    clearMeals,
    mealRotationSuggestions,
  } = useMealPlan(state, updateState)

  function setMealPortion(day: string, portions: number) {
    updateState(prev => ({
      ...prev,
      mealPortions: { ...(prev.mealPortions ?? {}), [day]: Math.max(1, portions) },
    }))
  }

  function resetMealPortion(day: string) {
    updateState(prev => {
      const next = { ...(prev.mealPortions ?? {}) }
      delete next[day]
      return { ...prev, mealPortions: next }
    })
  }

  // Start each week with an empty shopping list. Wait for the server's version
  // of the room: clearing the local cache isn't saved and gets overwritten as
  // soon as the room has loaded.
  useEffect(() => {
    if (!synced || !state) return
    const lastWeek = state.lastShoppingWeek
    if (lastWeek !== currentWeek) {
      updateState(prev => prev.lastShoppingWeek === currentWeek ? prev : ({
        ...prev,
        lastShoppingWeek: currentWeek,
        ...(lastWeek != null ? { checkedItems: {}, extraItems: [], hiddenIngredients: [], weeklySpend: null } : {}),
      }))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.lastShoppingWeek, synced])

  const checkedItems = state?.checkedItems ?? {}
  const extraItems = state?.extraItems ?? []
  const hiddenIngredients = state?.hiddenIngredients ?? []
  const stores = state?.stores ?? []
  const savedLists = state?.savedLists ?? {}
  const activeStoreId = state?.activeStoreId ?? null
  const activeStore = stores.find(s => s.id === activeStoreId) ?? null
  const currentWeek = getISOWeek()

  const orderedCategories = useMemo((): Category[] => {
    if (!activeStore) return categories
    return activeStore.categoryOrder
      .map(id => categories.find(c => c.id === id))
      .filter((c): c is Category => c !== undefined)
      .concat(categories.filter(c => !activeStore.categoryOrder.includes(c.id)))
  }, [activeStore, categories])

  const allItemsGrouped = useMemo((): Record<string, ShoppingListItem[]> => {
    const grouped: Record<string, ShoppingListItem[]> = {}
    orderedCategories.forEach(cat => { grouped[cat.id] = [] })
    Object.entries(ingredientMap).forEach(([name, info]) => {
      if (hiddenIngredients.includes(name)) return
      ;(grouped[info.category] ??= []).push({ name, amount: info.amount, isExtra: false })
    })
    extraItems.forEach(item => {
      ;(grouped[existingCategory(item.category)] ??= []).push({ name: item.name, amount: item.amount ?? '', isExtra: true, id: item.id })
    })
    return grouped
  }, [orderedCategories, ingredientMap, extraItems, hiddenIngredients, existingCategory])

  const totalItems = useMemo(() => Object.values(allItemsGrouped).flat().length, [allItemsGrouped])
  const checkedCount = useMemo(
    () => Object.values(allItemsGrouped).flat().filter(i => checkedItems[i.name]).length,
    [allItemsGrouped, checkedItems]
  )

  const { likelyEmptyItems, suggestedRebuys, budgetHistory, budgetSummary, monthlySummary, toggleItem, saveWeeklyList, addExtraItem, removeExtraItem, updateExtraItem, setIngredientCategory, hideIngredient, restoreIngredients, clearChecked, setBudget, setWeeklySpend, logAteOut, removeAteOut } = useShoppingList(state, updateState, ingredientMap, categories)

  function saveRecipe(updatedRecipe: RecipeDraft) {
    return saveRecipeData(updatedRecipe)
  }

  function handleDeleteRecipe(recipeId: string) {
    deleteRecipe(recipeId)
  }

  function handleCatReorder(newCategories: Category[]) {
    updateState(prev => ({ ...prev, categories: newCategories }))
  }

  function addCategory(cat: Category) {
    updateState(prev => {
      const existing = prev.categories ?? DEFAULT_CATEGORIES
      // Adding back a deleted built-in category makes items find their way to it again
      const builtIn = DEFAULT_CATEGORIES.find(c => c.name.toLowerCase() === cat.name.toLowerCase() && !existing.some(e => e.id === c.id))
      return { ...prev, categories: [...existing, builtIn ? { ...builtIn, emoji: cat.emoji } : cat] }
    })
  }

  function updateCategory({ id, name, emoji }: Category) {
    updateState(prev => ({ ...prev, categories: (prev.categories ?? DEFAULT_CATEGORIES).map(c => c.id === id ? { ...c, name, emoji } : c) }))
  }

  function removeCategory(catId: string) {
    if (catId === FALLBACK_CATEGORY) return
    updateState(prev => ({ ...prev, categories: (prev.categories ?? DEFAULT_CATEGORIES).filter(c => c.id !== catId) }))
  }

  function saveStore(store: Store) {
    updateState(prev => {
      const existing = prev.stores ?? []
      const exists = existing.some(s => s.id === store.id)
      return { ...prev, stores: exists ? existing.map(s => s.id === store.id ? store : s) : [...existing, store], activeStoreId: prev.activeStoreId ?? store.id }
    }, `sparade butiken "${store.name}"`)
  }

  function deleteStore(storeId: string) {
    updateState(prev => ({ ...prev, stores: (prev.stores ?? []).filter(s => s.id !== storeId), activeStoreId: prev.activeStoreId === storeId ? null : prev.activeStoreId }))
  }

  function setActiveStore(storeId: string | null) {
    updateState(prev => ({ ...prev, activeStoreId: storeId }))
  }

  function setHouseholdSize(size: number) {
    updateState(prev => ({ ...prev, householdSize: size }))
  }

  return {
    session,
    state,
    loading,
    error,
    syncError,
    clearSyncError,
    appError,
    clearAppError: () => setAppError(null),
    roomNotFound,
    roomName,
    renameRoom,
    switchingRoom,
    handleStart,
    handleSwitchRoom,
    cancelSwitchRoom,
    convertToFamilyRoom,
    handleDeleteRoom,
    handleSignOut,
    clearRoomNotFound,
    allRecipes,
    favoriteRecipes,
    toggleFavoriteRecipe,
    deleteRecipe: handleDeleteRecipe,
    categories,
    guessCategory: (name: string) => guessCategory(name, categories, state?.purchaseHistory, itemCategories),
    ingredientMap,
    meals,
    savedMeals,
    favoriteWeeks,
    setMeal,
    mealWishes,
    wishMeal: (day: string, meal: string) => wishMeal(day, meal, session?.name ?? ''),
    removeMealWish,
    acceptMealWish,
    saveMealPlan,
    loadMealPlan,
    saveFavoriteWeek,
    loadFavoriteWeek,
    deleteFavoriteWeek,
    generateWeekFromMeals,
    clearMeals,
    mealRotationSuggestions,
    mealPortions,
    setMealPortion,
    resetMealPortion,
    checkedItems,
    extraItems,
    hiddenIngredients,
    stores,
    savedLists,
    activeStoreId,
    currentWeek,
    orderedCategories,
    allItemsGrouped,
    totalItems,
    checkedCount,
    likelyEmptyItems,
    suggestedRebuys,
    budgetHistory,
    budgetSummary,
    monthlySummary,
    toggleItem,
    saveWeeklyList,
    addExtraItem,
    removeExtraItem,
    updateExtraItem,
    setIngredientCategory,
    hideIngredient,
    restoreIngredients,
    clearChecked,
    setBudget,
    setWeeklySpend,
    logAteOut,
    removeAteOut,
    ateOut: state?.ateOut ?? [],
    saveRecipe,
    handleCatReorder,
    addCategory,
    updateCategory,
    removeCategory,
    saveStore,
    deleteStore,
    setActiveStore,
    householdSize,
    setHouseholdSize,
    budget: state?.budget ?? null,
    weeklySpend: state?.weeklySpend ?? null,
    purchaseHistory: state?.purchaseHistory ?? {},
    activityLog: state?.activityLog ?? [],
  }
}

export type { StoreDraft }
