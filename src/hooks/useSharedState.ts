import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { compareWeeksDesc } from '../utils/date'
import { errMsg } from '../utils/error'
import { isSameContent, mergeRoomState } from '../utils/mergeRoomState'
import { parseRoomState } from '../utils/parseRoomState'
import type { RoomState, Category, UpdateStateFn } from '../types'

const WEEKDAYS = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag']

const SYNC_DEBOUNCE_MS = 500
const SYNC_RETRY_MIN_MS = 4000
const SYNC_RETRY_MAX_MS = 60_000
const MAX_SAVE_CONFLICTS = 8
const ROOM_GONE = 'Rummet finns inte på servern'
const MAX_ACTIVITY_LOG = 50
const MAX_STATE_BYTES = 500_000
const MAX_SAVED_WEEKS = 20
const MAX_BUDGET_WEEKS = 52
const PURCHASE_HISTORY_DAYS_COMMON = 730   // 2 years for items bought 3+ times
const PURCHASE_HISTORY_DAYS_RARE = 365    // 1 year for items bought fewer times

function pruneState(state: RoomState): RoomState {
  const now = Date.now()
  const result = { ...state }

  if (result.savedMeals) {
    const entries = Object.entries(result.savedMeals).sort(([a], [b]) => compareWeeksDesc(a, b))
    if (entries.length > MAX_SAVED_WEEKS)
      result.savedMeals = Object.fromEntries(entries.slice(0, MAX_SAVED_WEEKS))
  }

  if (result.savedLists) {
    const entries = Object.entries(result.savedLists).sort(([a], [b]) => compareWeeksDesc(a, b))
    if (entries.length > MAX_SAVED_WEEKS)
      result.savedLists = Object.fromEntries(entries.slice(0, MAX_SAVED_WEEKS))
  }

  if (result.purchaseHistory) {
    const cutoffCommon = now - PURCHASE_HISTORY_DAYS_COMMON * 86400000
    const cutoffRare = now - PURCHASE_HISTORY_DAYS_RARE * 86400000
    const pruned: typeof result.purchaseHistory = {}
    for (const [name, record] of Object.entries(result.purchaseHistory)) {
      if (!record.lastBought) continue
      const ms = new Date(record.lastBought).getTime()
      if ((record.count ?? 0) >= 3 ? ms > cutoffCommon : ms > cutoffRare)
        pruned[name] = record
    }
    result.purchaseHistory = pruned
  }

  if (result.budgetHistory) {
    const entries = Object.entries(result.budgetHistory).sort(([a], [b]) => compareWeeksDesc(a, b))
    if (entries.length > MAX_BUDGET_WEEKS)
      result.budgetHistory = Object.fromEntries(entries.slice(0, MAX_BUDGET_WEEKS))
  }

  if (result.ateOut?.length) {
    const cutoff = now - 365 * 86400000
    result.ateOut = result.ateOut.filter(e => new Date(e.date).getTime() > cutoff)
  }

  if (result.activityLog?.length > MAX_ACTIVITY_LOG)
    result.activityLog = result.activityLog.slice(0, MAX_ACTIVITY_LOG)

  return result
}

function cacheKey(roomCode: string): string {
  return `veckoplanen_cache_${roomCode}`
}

// Holds the server's version while this device has changes that aren't saved
// yet. Together with the cache it tells what those changes are, so they can
// still be saved after the app has been closed, e.g. in a store without signal.
function unsavedBaseKey(roomCode: string): string {
  return `veckoplanen_unsaved_base_${roomCode}`
}

function readStored(key: string): RoomState | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    return parseRoomState(JSON.parse(raw))
  } catch { return null }
}

function writeStored(key: string, state: RoomState): void {
  try {
    localStorage.setItem(key, JSON.stringify(state))
  } catch { /* fullt localStorage – ignorera */ }
}

function readCache(roomCode: string): RoomState | null {
  return readStored(cacheKey(roomCode))
}

function writeCache(roomCode: string, state: RoomState): void {
  writeStored(cacheKey(roomCode), state)
}

function nextRev(current?: number): number {
  return Math.max(Date.now(), (current ?? 0) + 1)
}

interface ServerRoom {
  id: string
  code: string
  base: RoomState        // The room as last seen on the server
  needsRefresh: boolean  // The server may have something newer than `base`
  syncing: boolean
  retryDelay: number
}

const STARTER_MEALS: Record<string, string> = {
  måndag: 'Tacos',
  tisdag: 'Spagetti Bolognese',
  onsdag: 'Kycklinggryta',
  torsdag: 'Pannkakor',
  fredag: 'Laxpasta',
  lördag: '',
  söndag: '',
}

function defaultState(categories: Category[]): RoomState {
  return {
    meals: { ...STARTER_MEALS },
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
  }
}

export function useSharedState(
  roomCode: string | null,
  userName: string,
  defaultCategories: Category[],
  userId: string | null | undefined,
  shouldCreate = true,
  initialRoomName: string | null = null,
  authLoading = false
) {
  const [state, setState] = useState<RoomState | null>(() => {
    if (!roomCode) return null
    return readCache(roomCode) ?? null
  })

  const [loading, setLoading] = useState(() => !roomCode || !readCache(roomCode as string))
  const [error, setError] = useState<string | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)
  // True once `state` is the room as stored on the server, not just a local cache
  const [synced, setSynced] = useState(false)
  const [roomNotFound, setRoomNotFound] = useState(false)
  const [roomName, setRoomName] = useState<string | null>(initialRoomName)
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null)
  // Null until the room has been loaded from the server; nothing is saved before that
  const serverRoomRef = useRef<ServerRoom | null>(null)
  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestStateRef = useRef<RoomState | null>(null)
  const userNameRef = useRef(userName)
  const defaultCategoriesRef = useRef(defaultCategories)
  const userIdRef = useRef(userId)
  const shouldCreateRef = useRef(shouldCreate)
  const initialRoomNameRef = useRef(initialRoomName)
  userNameRef.current = userName
  defaultCategoriesRef.current = defaultCategories
  userIdRef.current = userId
  shouldCreateRef.current = shouldCreate
  initialRoomNameRef.current = initialRoomName

  function showState(newState: RoomState | null): void {
    latestStateRef.current = newState
    setState(newState)
  }

  function applyState(newState: RoomState, code: string): void {
    writeCache(code, newState)
    showState(newState)
  }

  function hasUnsavedChanges(room: ServerRoom): boolean {
    return !!latestStateRef.current && !isSameContent(latestStateRef.current, room.base)
  }

  // Takes in the server's version while keeping what's been changed here
  function receiveServerState(room: ServerRoom, remote: RoomState): void {
    const local = latestStateRef.current
    const merged = local ? mergeRoomState(room.base, local, remote) : remote
    room.base = remote
    applyState(merged === remote ? remote : pruneState(merged), room.code)
    rememberUnsaved(room)
  }

  function rememberUnsaved(room: ServerRoom): void {
    if (hasUnsavedChanges(room)) writeStored(unsavedBaseKey(room.code), room.base)
    else localStorage.removeItem(unsavedBaseKey(room.code))
  }

  function openServerRoom(id: string, code: string, name: string | null, rawState: unknown): void {
    const remote = parseRoomState(rawState)
    // An unreadable room is left untouched on the server instead of being
    // overwritten with defaults.
    if (!remote) throw new Error('Rummets sparade data kunde inte läsas. Ändringar sparas inte till servern.')
    const room: ServerRoom = {
      id, code, needsRefresh: false, syncing: false, retryDelay: SYNC_RETRY_MIN_MS,
      // Without unsaved changes the cache is the server's version as of last time
      base: readStored(unsavedBaseKey(code)) ?? latestStateRef.current ?? remote,
    }
    serverRoomRef.current = room
    setRoomName(name)
    setError(null)
    receiveServerState(room, remote)
    setSynced(true)
    scheduleSync(0)
  }

  function scheduleSync(delay: number): void {
    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current)
    syncTimeoutRef.current = setTimeout(() => { syncTimeoutRef.current = null; void sync() }, delay)
  }

  // Saves local changes and fetches others'. A save only goes through if nobody
  // else has saved since `base`; otherwise their version is merged in first.
  async function sync(): Promise<void> {
    const room = serverRoomRef.current
    if (!supabase || !room || room.syncing) return
    const isCurrent = () => serverRoomRef.current === room
    room.syncing = true
    try {
      let conflicts = 0
      while (room.needsRefresh || hasUnsavedChanges(room)) {
        if (room.needsRefresh) {
          const baseBefore = room.base
          const { data, error: fetchError } = await supabase
            .from('veckoplanen_rooms').select('name, state').eq('id', room.id).maybeSingle()
          if (!isCurrent()) return
          if (fetchError) throw fetchError
          if (!data) throw new Error(ROOM_GONE)
          // Something newer arrived over realtime meanwhile, so this may be outdated
          if (room.base !== baseBefore) continue
          const remote = parseRoomState(data.state)
          if (!remote) throw new Error('Rummets sparade data kunde inte läsas.')
          room.needsRefresh = false
          setRoomName((data.name as string | null) ?? null)
          receiveServerState(room, remote)
          continue
        }

        const saved: RoomState = { ...latestStateRef.current!, rev: nextRev(room.base.rev) }
        const update = supabase.from('veckoplanen_rooms').update({ state: saved }).eq('id', room.id)
        const { data: updatedRows, error: writeError } = await (room.base.rev == null
          ? update.is('state->>rev', null)
          : update.eq('state->>rev', String(room.base.rev))
        ).select('id')
        if (!isCurrent()) return
        if (writeError) throw writeError
        if (!updatedRows?.length) {
          conflicts += 1
          if (conflicts > MAX_SAVE_CONFLICTS) throw new Error('För många samtidiga ändringar')
          room.needsRefresh = true
          continue
        }
        // Unless realtime already brought something that builds on this save
        if ((room.base.rev ?? 0) < saved.rev!) room.base = saved
        rememberUnsaved(room)
      }
      room.retryDelay = SYNC_RETRY_MIN_MS
      setSyncError(null)
    } catch (err) {
      if (!isCurrent()) return
      console.error('Supabase-synkfel:', errMsg(err))
      if (hasUnsavedChanges(room)) {
        setSyncError(errMsg(err) === ROOM_GONE
          ? 'Rummet verkar inte finnas kvar på servern. Ändringarna sparas bara på den här enheten.'
          : 'Kunde inte spara till servern – försöker igen. Ändringarna finns kvar på enheten.')
      }
      scheduleSync(room.retryDelay)
      room.retryDelay = Math.min(room.retryDelay * 2, SYNC_RETRY_MAX_MS)
    } finally {
      room.syncing = false
    }
  }

  function refreshFromServer(): void {
    if (!serverRoomRef.current) return
    serverRoomRef.current.needsRefresh = true
    scheduleSync(0)
  }

  useEffect(() => {
    // Start clean: anything left from the previous room would otherwise leak into
    // this one — most importantly where changes are saved.
    serverRoomRef.current = null
    setSynced(false)
    setRoomNotFound(false)
    setError(null)
    setSyncError(null)
    setRoomName(initialRoomNameRef.current)

    if (!roomCode) {
      showState(defaultState(defaultCategoriesRef.current))
      setLoading(false)
      return
    }

    const cached = readCache(roomCode)
    showState(cached)
    setLoading(!cached)

    if (!supabase) {
      showState(cached ?? defaultState(defaultCategoriesRef.current))
      setLoading(false)
      return
    }

    // Wait for the Supabase auth session to finish resolving (e.g. right
    // after an OAuth redirect) before touching RLS-protected tables —
    // otherwise requests race ahead as the `anon` role and get rejected.
    if (authLoading) return

    let cancelled = false
    let initializing = false

    async function initRoom() {
      initializing = true
      try {
        if (!shouldCreateRef.current) {
          const { data: joinedRows, error: joinError } = await supabase!
            .rpc('veckoplanen_join_room_by_code', { join_code: roomCode, display_name: userNameRef.current })

          if (cancelled) return
          if (joinError) throw joinError

          const joined = Array.isArray(joinedRows) ? joinedRows[0] : null
          if (!joined) {
            setRoomNotFound(true)
            return
          }

          openServerRoom(joined.joined_room_id as string, roomCode!, (joined.room_name as string | null) ?? null, joined.room_state)
          return
        }

        const { data, error: fetchError } = await supabase!
          .from('veckoplanen_rooms')
          .select('*')
          .eq('code', roomCode)
          .maybeSingle()

        if (cancelled) return
        if (fetchError && fetchError.code !== 'PGRST116') throw fetchError

        if (data) {
          openServerRoom(data.id as string, roomCode!, (data.name as string | null) ?? null, data.state)
          ensureMembership(data.id as string)
        } else if (shouldCreateRef.current) {
          // Use the server-verified session here instead of the userId prop —
          // that prop can still reflect a stale render when this fires right
          // after a redirect (e.g. Google OAuth), and a created_by that
          // doesn't match the live session gets rejected by RLS.
          const { data: { user: authUser } } = await supabase!.auth.getUser()
          if (cancelled) return
          if (!authUser) {
            setError('Du verkar inte vara inloggad längre. Ladda om sidan och logga in igen.')
            setLoading(false)
            return
          }
          const fresh = { ...(latestStateRef.current ?? defaultState(defaultCategoriesRef.current)), rev: nextRev() }
          const { data: created, error: createError } = await supabase!
            .from('veckoplanen_rooms')
            .insert({ code: roomCode, state: fresh, created_by: authUser?.id ?? null, name: initialRoomNameRef.current })
            .select()
            .single()
          if (cancelled) return
          if (createError) {
            if (createError.message?.includes('Max 5')) {
              setError('Du har skapat för många rum. Ta bort ett gammalt rum och försök igen.')
              setLoading(false)
              return
            }
            throw createError
          }
          openServerRoom((created as { id: string }).id, roomCode!, (created as { name: string | null }).name ?? null, fresh)
          ensureMembership((created as { id: string }).id)
        } else {
          setRoomNotFound(true)
        }
      } catch (err) {
        if (cancelled) return
        if (!readCache(roomCode!)) {
          showState(defaultState(defaultCategoriesRef.current))
        }
        setError(errMsg(err))
        console.error('Supabase-fel vid ruminit:', errMsg(err))
      } finally {
        initializing = false
        if (!cancelled) {
          setLoading(false)
          subscribeToRoom(roomCode!)
        }
      }
    }

    // A phone that's been in a pocket has missed updates, and one that's about
    // to go there shouldn't sit on unsaved ticks.
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') reconnect()
      else void sync()
    }

    function reconnect() {
      if (serverRoomRef.current) refreshFromServer()
      else if (!initializing) void initRoom() // Opened without signal
    }

    initRoom()
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('online', reconnect)
    return () => {
      cancelled = true
      serverRoomRef.current = null
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('online', reconnect)
      if (channelRef.current) supabase!.removeChannel(channelRef.current)
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current)
    }
  }, [roomCode, authLoading])

  async function ensureMembership(roomId: string): Promise<void> {
    if (!supabase) return
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      await supabase
        .from('veckoplanen_room_members')
        .upsert(
          { room_id: roomId, user_id: user.id, display_name: userNameRef.current },
          { onConflict: 'room_id,user_id', ignoreDuplicates: true }
        )
    } catch { /* room_members kanske inte skapats ännu – ignorera */ }
  }

  function subscribeToRoom(code: string): void {
    if (!supabase) return
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current)
      channelRef.current = null
    }
    const channel = supabase
      .channel(`room_${code}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'veckoplanen_rooms', filter: `code=eq.${code}` },
        (payload) => {
          const row = payload.new as { state?: unknown; name?: string | null }
          if ('name' in row) setRoomName(row.name ?? null)
          const room = serverRoomRef.current
          if (!room || room.code !== code || !row.state) return
          const remote = parseRoomState(row.state)
          // Saved by an older version of the app: no telling how it relates to
          // what we have, so ask the server for the current state instead.
          if (remote?.rev == null) { refreshFromServer(); return }
          // Our own save coming back, or one we've already seen the result of
          if (room.base.rev != null && remote.rev <= room.base.rev) return
          receiveServerState(room, remote)
          if (hasUnsavedChanges(room)) scheduleSync(SYNC_DEBOUNCE_MS)
        }
      )
      // Also fires after a lost connection, when updates may have been missed
      .subscribe(status => { if (status === 'SUBSCRIBED') refreshFromServer() })
    channelRef.current = channel
  }

  const updateState: UpdateStateFn = useCallback((updater, activityEntry) => {
    const prev = latestStateRef.current
    if (!prev) return
    let next = updater(prev)

    if (activityEntry && userName) {
      next = {
        ...next,
        activityLog: [{ user: userName, action: activityEntry, time: new Date().toISOString() }, ...(next.activityLog ?? [])],
      }
    }
    if (next === prev) return

    next = pruneState(next)
    if (JSON.stringify(next).length > MAX_STATE_BYTES) {
      setSyncError('Rummet har för mycket data. Ta bort gamla recept eller varor.')
      return
    }
    // Keep only what survives being loaded again. Otherwise the server's version
    // would always differ from ours and be saved over and over.
    next = parseRoomState(next) ?? prev

    if (!roomCode) { showState(next); return }
    if (supabase && !localStorage.getItem(unsavedBaseKey(roomCode)))
      writeStored(unsavedBaseKey(roomCode), serverRoomRef.current?.base ?? prev)
    applyState(next, roomCode)
    if (serverRoomRef.current) scheduleSync(SYNC_DEBOUNCE_MS)
  // The helpers only touch refs and state setters, so any render's copy will do
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode, userName])

  async function renameRoom(newName: string): Promise<{ error: unknown }> {
    const trimmed = newName.trim() || null
    setRoomName(trimmed)
    if (!supabase || !serverRoomRef.current) return { error: null }
    const { error: renameError } = await supabase.from('veckoplanen_rooms').update({ name: trimmed }).eq('id', serverRoomRef.current.id)
    return { error: renameError }
  }

  async function deleteRoom(): Promise<{ error: unknown }> {
    if (roomCode) {
      localStorage.removeItem(cacheKey(roomCode))
      localStorage.removeItem(unsavedBaseKey(roomCode))
    }
    const room = serverRoomRef.current
    if (!supabase || !room) return { error: null }
    try {
      await supabase.from('veckoplanen_room_members').delete().eq('room_id', room.id)
      const { error: delErr } = await supabase.from('veckoplanen_rooms').delete().eq('id', room.id)
      if (delErr) throw delErr
      return { error: null }
    } catch (err) {
      return { error: err }
    }
  }

  return { state, loading, synced, error, syncError, clearSyncError: () => setSyncError(null), roomNotFound, roomName, renameRoom, updateState, deleteRoom }
}

export { WEEKDAYS }
