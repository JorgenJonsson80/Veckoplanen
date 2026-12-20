import type { RoomState } from '../types'

interface Row { id: string; code: string; name: string | null; created_by?: string; state: unknown }
type Listener = (payload: { new: Row }) => void

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const revOf = (row: Row) => (row.state as RoomState | null)?.rev

/** In-memory stand-in for the rooms table, including conditional updates and realtime. */
class FakeServer {
  rooms: Row[] = []
  saves: { id: string; state: RoomState }[] = []
  offline = false
  realtime = true
  /** Runs when a save reaches the server, just before it's carried out */
  beforeSave: (() => void) | null = null
  /** Room lookups by code wait for this */
  lookupGate: Promise<void> | null = null
  private listeners = new Set<Listener>()

  reset() {
    Object.assign(this, { rooms: [], saves: [], offline: false, realtime: true, beforeSave: null, lookupGate: null })
    this.listeners.clear()
  }

  room(id = 'a') {
    return this.rooms.find(row => row.id === id)!.state as RoomState
  }

  /** Someone else's device changes the room */
  editFromOtherDevice(edit: (state: RoomState) => RoomState, { id = 'a', oldApp = false } = {}) {
    const row = this.rooms.find(r => r.id === id)!
    const next = edit(copy(row.state) as RoomState)
    if (oldApp) delete next.rev
    else next.rev = Math.max(Date.now(), (revOf(row) ?? 0) + 1)
    row.state = next
    this.broadcast(row)
  }

  save(id: string, state: RoomState, expectedRev: string | null) {
    this.beforeSave?.()
    const row = this.rooms.find(r => r.id === id)
    if (!row || String(revOf(row) ?? null) !== String(expectedRev)) return []
    row.state = copy(state)
    this.saves.push({ id, state: copy(state) })
    this.broadcast(row)
    return [{ id }]
  }

  listen(listener: Listener) { this.listeners.add(listener) }

  private broadcast(row: Row) {
    if (!this.realtime) return
    const payload = { new: copy(row) }
    this.listeners.forEach(listener => setTimeout(() => listener(payload), 5))
  }
}

export const server = new FakeServer()

const NETWORK_ERROR = { data: null, error: { message: 'Failed to fetch' } }
const reply = async <T,>(run: () => T) => {
  await Promise.resolve()
  return server.offline ? NETWORK_ERROR : { data: copy(run()), error: null }
}

export const fakeSupabase = {
  auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
  channel: () => {
    const channel = {
      on: (_type: string, _filter: unknown, listener: Listener) => { server.listen(listener); return channel },
      subscribe: (callback?: (status: string) => void) => {
        setTimeout(() => { if (!server.offline) callback?.('SUBSCRIBED') }, 0)
        return channel
      },
    }
    return channel
  },
  removeChannel: () => {},
  rpc: (_fn: string, args: { join_code: string }) => reply(() =>
    server.rooms.filter(r => r.code === args.join_code).map(r => ({ joined_room_id: r.id, room_state: r.state, room_name: r.name }))),
  from: () => ({
    select: () => ({
      eq: (column: 'id' | 'code', value: string) => ({
        maybeSingle: async () => {
          if (column === 'code' && server.lookupGate) await server.lookupGate
          return reply(() => server.rooms.find(r => r[column] === value) ?? null)
        },
      }),
    }),
    update: (values: { state: RoomState }) => ({
      eq: (_column: string, id: string) => {
        const save = (_path: string, rev: string | null) => ({ select: () => reply(() => server.save(id, values.state, rev)) })
        return { eq: save, is: save }
      },
    }),
    upsert: async () => ({ error: null }),
  }),
}
