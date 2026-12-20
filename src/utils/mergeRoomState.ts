import type { ActivityLogEntry, RoomState } from '../types'

type PlainObject = Record<string, unknown>

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, i) => isEqual(value, b[i]))
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(key => isEqual(a[key], b[key]))
  }
  return false
}

/** Same room content, regardless of which revision it was saved as. */
export function isSameContent(a: RoomState, b: RoomState): boolean {
  return isEqual({ ...a, rev: undefined }, { ...b, rev: undefined })
}

// How to tell the entries of each list apart. Lists that aren't mentioned here
// (e.g. the ingredients of a recipe) are treated as one value.
const LIST_KEYS: Partial<Record<keyof RoomState, (entry: never) => string>> = {
  extraItems: (e: { id: string }) => e.id,
  categories: (e: { id: string }) => e.id,
  customRecipes: (e: { id: string }) => e.id,
  favoriteWeeks: (e: { id: string }) => e.id,
  stores: (e: { id: string }) => e.id,
  ateOut: (e: { date: string }) => e.date,
  mealWishes: (e: { id: string }) => e.id,
  activityLog: (e: ActivityLogEntry) => `${e.time}|${e.user}|${e.action}`,
  hiddenBuiltin: (e: string) => e,
  favoriteRecipes: (e: string) => e,
  hiddenIngredients: (e: string) => e,
}

// `undefined` stands for "doesn't exist", both as input and as result.
function mergeValue(base: unknown, local: unknown, remote: unknown): unknown {
  if (isEqual(local, base)) return remote
  if (isPlainObject(local) && isPlainObject(remote)) {
    return mergeObject(isPlainObject(base) ? base : {}, local, remote)
  }
  return local
}

function mergeObject(base: PlainObject, local: PlainObject, remote: PlainObject): PlainObject {
  const merged: PlainObject = {}
  for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const value = mergeValue(base[key], local[key], remote[key])
    if (value !== undefined) merged[key] = value
  }
  return merged
}

function mergeList(base: unknown[], local: unknown[], remote: unknown[], keyOf: (entry: never) => string): unknown[] {
  if (isEqual(local, base)) return remote
  const key = keyOf as (entry: unknown) => string
  const toMap = (list: unknown[]) => new Map(list.map(entry => [key(entry), entry]))
  const [baseMap, localMap, remoteMap] = [toMap(base), toMap(local), toMap(remote)]

  const merged = new Map<string, unknown>()
  for (const id of new Set([...remoteMap.keys(), ...localMap.keys()])) {
    const value = mergeValue(baseMap.get(id), localMap.get(id), remoteMap.get(id))
    if (value !== undefined) merged.set(id, value)
  }

  const localOrder = [...localMap.keys()].filter(id => baseMap.has(id))
  const baseOrder = [...baseMap.keys()].filter(id => localMap.has(id))
  if (isEqual(localOrder, baseOrder)) return [...merged.values()]
  // Reordered on this device: keep that order, with the others' additions last
  const order = new Set([...localMap.keys(), ...merged.keys()])
  return [...order].filter(id => merged.has(id)).map(id => merged.get(id))
}

/**
 * Three-way merge: applies what changed on this device (`base` → `local`) on
 * top of `remote`, so that people editing at the same time keep each other's
 * changes. Only if both changed the very same value does this device win.
 */
export function mergeRoomState(base: RoomState, local: RoomState, remote: RoomState): RoomState {
  if (isSameContent(base, local)) return remote

  // Someone else started a new week's list, so ticks belonging to the old list
  // must not carry over to it.
  const listRestarted = base.lastShoppingWeek != null && remote.lastShoppingWeek !== base.lastShoppingWeek
  if (listRestarted) {
    const stillOnOldList = local.lastShoppingWeek === base.lastShoppingWeek
    local = { ...local, checkedItems: stillOnOldList ? {} : local.checkedItems }
    base = { ...base, checkedItems: {} }
  }

  const merged: PlainObject = {}
  for (const field of new Set([...Object.keys(remote), ...Object.keys(local)]) as Set<keyof RoomState>) {
    const keyOf = LIST_KEYS[field]
    const value = keyOf && Array.isArray(local[field]) && Array.isArray(remote[field])
      ? mergeList((base[field] as unknown[]) ?? [], local[field] as unknown[], remote[field] as unknown[], keyOf)
      : mergeValue(base[field], local[field], remote[field])
    if (value !== undefined) merged[field] = value
  }

  const result = { ...merged, rev: remote.rev } as unknown as RoomState
  result.activityLog = [...result.activityLog].sort((a, b) => b.time.localeCompare(a.time))
  return result
}
