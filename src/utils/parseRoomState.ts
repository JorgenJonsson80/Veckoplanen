import { RoomStateSchema } from '../schemas'
import type { RoomState } from '../types'

type Container = Record<PropertyKey, unknown>

function truncate(value: unknown, max: number): unknown {
  if (Array.isArray(value)) return value.slice(0, max)
  // Never cut an emoji in half — Postgres rejects lone surrogates in jsonb
  if (typeof value === 'string') return value.slice(0, max).replace(/[\uD800-\uDBFF]$/, '')
  return value
}

/**
 * Validates a stored room. A room that breaks a single rule (e.g. an imported
 * ingredient with a too long name) must not be discarded as a whole, since the
 * caller would then replace it with an empty one. So too long values are
 * shortened, and anything else that's invalid is dropped entry by entry.
 */
export function parseRoomState(raw: unknown): RoomState | null {
  const result = RoomStateSchema.safeParse(raw)
  if (result.success) return result.data as RoomState
  console.warn('RoomState-validering misslyckades:', result.error.issues)
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null

  const repaired = structuredClone(raw) as Container
  const invalidEntries: { field: PropertyKey; entry: PropertyKey }[] = []

  for (const issue of result.error.issues) {
    const [field, entry] = issue.path
    if (issue.code === 'too_big' && (issue.origin === 'string' || issue.origin === 'array')) {
      const parent = issue.path.slice(0, -1).reduce<Container>((node, key) => node[key] as Container, repaired)
      const key = issue.path[issue.path.length - 1]
      parent[key] = truncate(parent[key], Number(issue.maximum))
    } else if (entry === undefined) {
      delete repaired[field]
    } else {
      invalidEntries.push({ field, entry })
    }
  }

  for (const { field, entry } of invalidEntries) delete (repaired[field] as Container)[entry]
  for (const field of new Set(invalidEntries.map(e => e.field))) {
    const value = repaired[field]
    // `delete` leaves holes in arrays, which filter() skips
    if (Array.isArray(value)) repaired[field] = value.filter(() => true)
  }

  const retry = RoomStateSchema.safeParse(repaired)
  return retry.success ? (retry.data as RoomState) : null
}
