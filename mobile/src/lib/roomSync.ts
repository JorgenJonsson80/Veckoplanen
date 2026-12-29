// Keeps one room in step with the server, by the same rules as the web app's
// useSharedState: a save only goes through if nobody else has saved since the
// version it builds on, otherwise theirs is merged in first and it tries again.
// Unlike the web app it keeps nothing on the device, so a change made without
// signal is lost if the app is closed before it has been saved.
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import { isSameContent, mergeRoomState } from '../../../src/utils/mergeRoomState'
import { parseRoomState } from '../../../src/utils/parseRoomState'
import type { RoomState } from '../../../src/types'

const TABLE = 'veckoplanen_rooms'
const SAVE_DELAY_MS = 500
const RETRY_MIN_MS = 4000
const RETRY_MAX_MS = 60_000
const MAX_SAVE_CONFLICTS = 8
const MAX_ACTIVITY_LOG = 50

export interface RoomSyncListener {
  onState: (state: RoomState, roomName: string | null) => void
  onSaveError: (message: string | null) => void
}

interface ServerRoom {
  id: string
  code: string
  base: RoomState // The room as last seen on the server
}

function nextRev(current?: number): number {
  return Math.max(Date.now(), (current ?? 0) + 1)
}

export class RoomSync {
  private room: ServerRoom | null = null
  private local: RoomState | null = null
  private roomName: string | null = null
  private needsRefresh = false
  private syncing = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private retryDelay = RETRY_MIN_MS
  private channel: RealtimeChannel | null = null
  private closed = false

  constructor(
    private supabase: SupabaseClient,
    private userName: string,
    private listener: RoomSyncListener,
  ) {}

  async open(code: string): Promise<void> {
    const { data, error } = await this.supabase.from(TABLE).select('id, name, state').eq('code', code).maybeSingle()
    if (this.closed) return
    if (error) throw new Error(error.message)
    if (!data) throw new Error('Rummet hittades inte.')
    const remote = parseRoomState(data.state)
    // An unreadable room is left alone instead of being saved over
    if (!remote) throw new Error('Rummets data kunde inte läsas.')
    this.room = { id: data.id as string, code, base: remote }
    this.show(remote, (data.name as string | null) ?? null)
    this.subscribe(code)
  }

  get state(): RoomState | null {
    return this.local
  }

  update(updater: (prev: RoomState) => RoomState, activity?: string): void {
    const prev = this.local
    if (!prev || !this.room) return
    let next = updater(prev)
    if (next === prev) return
    if (activity) {
      const entry = { user: this.userName, action: activity, time: new Date().toISOString() }
      next = { ...next, activityLog: [entry, ...(next.activityLog ?? [])].slice(0, MAX_ACTIVITY_LOG) }
    }
    // Keep only what survives being loaded again, or it would differ from the server forever
    next = parseRoomState(next) ?? prev
    this.show(next)
    this.schedule(SAVE_DELAY_MS)
  }

  /** Fetches what others have saved, e.g. when the app comes back to the foreground. */
  refresh(): void {
    if (!this.room) return
    this.needsRefresh = true
    this.schedule(0)
  }

  /** Saves right away, e.g. before the app goes to the background. */
  flush(): void {
    if (this.room && this.hasUnsaved()) this.schedule(0)
  }

  close(): void {
    this.closed = true
    this.room = null
    if (this.timer) clearTimeout(this.timer)
    if (this.channel) void this.supabase.removeChannel(this.channel)
    this.channel = null
  }

  private show(state: RoomState, roomName: string | null = this.roomName): void {
    this.local = state
    this.roomName = roomName
    this.listener.onState(state, roomName)
  }

  private hasUnsaved(): boolean {
    return !!this.local && !!this.room && !isSameContent(this.local, this.room.base)
  }

  private receive(room: ServerRoom, remote: RoomState, roomName: string | null): void {
    const merged = this.local ? mergeRoomState(room.base, this.local, remote) : remote
    room.base = remote
    this.show(merged, roomName)
  }

  private schedule(delay: number): void {
    if (this.closed) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => { this.timer = null; void this.sync() }, delay)
  }

  private async sync(): Promise<void> {
    const room = this.room
    if (!room || this.syncing) return
    const isCurrent = () => this.room === room
    this.syncing = true
    try {
      let conflicts = 0
      while (this.needsRefresh || this.hasUnsaved()) {
        if (this.needsRefresh) {
          const baseBefore = room.base
          const { data, error } = await this.supabase.from(TABLE).select('name, state').eq('id', room.id).maybeSingle()
          if (!isCurrent()) return
          if (error) throw new Error(error.message)
          if (!data) throw new Error('Rummet finns inte på servern.')
          // Something newer came over realtime meanwhile, so this may be outdated
          if (room.base !== baseBefore) continue
          const remote = parseRoomState(data.state)
          if (!remote) throw new Error('Rummets data kunde inte läsas.')
          this.needsRefresh = false
          this.receive(room, remote, (data.name as string | null) ?? null)
          continue
        }

        const saved: RoomState = { ...this.local!, rev: nextRev(room.base.rev) }
        const update = this.supabase.from(TABLE).update({ state: saved }).eq('id', room.id)
        const { data: rows, error } = await (room.base.rev == null
          ? update.is('state->>rev', null)
          : update.eq('state->>rev', String(room.base.rev))
        ).select('id')
        if (!isCurrent()) return
        if (error) throw new Error(error.message)
        if (!rows?.length) {
          conflicts += 1
          if (conflicts > MAX_SAVE_CONFLICTS) throw new Error('För många samtidiga ändringar.')
          this.needsRefresh = true
          continue
        }
        // Unless realtime already brought something that builds on this save
        if ((room.base.rev ?? 0) < saved.rev!) room.base = saved
      }
      this.retryDelay = RETRY_MIN_MS
      this.listener.onSaveError(null)
    } catch {
      if (!isCurrent()) return
      if (this.hasUnsaved()) this.listener.onSaveError('Kunde inte spara – försöker igen.')
      this.schedule(this.retryDelay)
      this.retryDelay = Math.min(this.retryDelay * 2, RETRY_MAX_MS)
    } finally {
      this.syncing = false
    }
  }

  private subscribe(code: string): void {
    this.channel = this.supabase
      .channel(`room_${code}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: TABLE, filter: `code=eq.${code}` },
        payload => {
          const row = payload.new as { state?: unknown; name?: string | null }
          const room = this.room
          if (!room || room.code !== code || !row.state) return
          const remote = parseRoomState(row.state)
          // Saved by an older version of the app: ask the server instead
          if (remote?.rev == null) { this.refresh(); return }
          // Our own save coming back, or one we've already seen
          if (room.base.rev != null && remote.rev <= room.base.rev) return
          this.receive(room, remote, 'name' in row ? row.name ?? null : this.roomName)
          if (this.hasUnsaved()) this.schedule(SAVE_DELAY_MS)
        },
      )
      // Also fires after a lost connection, when updates may have been missed
      .subscribe(status => { if (status === 'SUBSCRIBED') this.refresh() })
  }
}
