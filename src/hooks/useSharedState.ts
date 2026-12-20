import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { compareWeeksDesc } from '../utils/date'
import { errMsg } from '../utils/error'
import { parseRoomState } from '../utils/parseRoomState'
import type { RoomState, Category, UpdateStateFn } from '../types'

const WEEKDAYS = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag']

const SYNC_DEBOUNCE_MS = 500
const SYNC_RETRY_DELAY_MS = 4000
// Ignore realtime echoes of our own writes for a bit after each keystroke —
// otherwise a write we just made can come back over postgres_changes and
// clobber characters typed after that write was sent but before it returned.
const SELF_ECHO_SUPPRESS_MS = 2500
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

  return result
}

function cacheKey(roomCode: string): string {
  return `veckoplanen_cache_${roomCode}`
}

function readCache(roomCode: string): RoomState | null {
  try {
    const raw = localStorage.getItem(cacheKey(roomCode))
    if (!raw) return null
    return parseRoomState(JSON.parse(raw))
  } catch { return null }
}

function writeCache(roomCode: string, state: RoomState): void {
  try {
    localStorage.setItem(cacheKey(roomCode), JSON.stringify(state))
  } catch { /* fullt localStorage – ignorera */ }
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
  const roomIdRef = useRef<string | null>(null)
  const retryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const writeDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestStateRef = useRef<RoomState | null>(null)
  const lastLocalEditRef = useRef(0)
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

  function applyState(newState: RoomState, code = roomCode): void {
    if (code) writeCache(code, newState)
    latestStateRef.current = newState
    setState(newState)
  }

  function applyServerRoom(id: string, name: string | null, rawState: unknown): void {
    const parsed = parseRoomState(rawState)
    // Without a room id nothing is written back, so an unreadable room is left
    // untouched on the server instead of being overwritten with defaults.
    if (!parsed) throw new Error('Rummets sparade data kunde inte läsas. Ändringar sparas inte till servern.')
    roomIdRef.current = id
    setRoomName(name)
    applyState(parsed)
    setSynced(true)
  }

  useEffect(() => {
    // Start clean: anything left from the previous room would otherwise leak into
    // this one — most importantly its id, which decides where changes are written.
    roomIdRef.current = null
    setSynced(false)
    setRoomNotFound(false)
    setError(null)
    setSyncError(null)
    setRoomName(initialRoomNameRef.current)

    if (!roomCode) {
      setState(defaultState(defaultCategoriesRef.current))
      setLoading(false)
      return
    }

    const cached = readCache(roomCode)
    latestStateRef.current = cached
    setState(cached ?? null)
    setLoading(!cached)

    if (!supabase) {
      setState(cached ?? defaultState(defaultCategoriesRef.current))
      setLoading(false)
      return
    }

    // Wait for the Supabase auth session to finish resolving (e.g. right
    // after an OAuth redirect) before touching RLS-protected tables —
    // otherwise requests race ahead as the `anon` role and get rejected.
    if (authLoading) return

    let cancelled = false

    async function initRoom() {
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

          applyServerRoom(joined.joined_room_id as string, (joined.room_name as string | null) ?? null, joined.room_state)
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
          applyServerRoom(data.id as string, (data.name as string | null) ?? null, data.state)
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
          const fresh = readCache(roomCode!) ?? defaultState(defaultCategoriesRef.current)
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
          roomIdRef.current = (created as { id: string }).id
          setRoomName((created as { name: string | null }).name ?? null)
          applyState(fresh)
          setSynced(true)
          ensureMembership((created as { id: string }).id)
        } else {
          setRoomNotFound(true)
        }
      } catch (err) {
        if (cancelled) return
        if (!readCache(roomCode!)) {
          setState(defaultState(defaultCategoriesRef.current))
        }
        setError(errMsg(err))
        console.error('Supabase-fel vid ruminit:', errMsg(err))
      } finally {
        if (!cancelled) {
          setLoading(false)
          subscribeToRoom(roomCode!)
        }
      }
    }

    initRoom()
    return () => {
      cancelled = true
      if (channelRef.current) supabase!.removeChannel(channelRef.current)
      if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current)
      if (writeDebounceRef.current) clearTimeout(writeDebounceRef.current)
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
          if (Date.now() - lastLocalEditRef.current < SELF_ECHO_SUPPRESS_MS) return
          const row = payload.new as { state: unknown; name?: string | null }
          const parsed = parseRoomState(row.state)
          if (parsed) applyState(parsed, code)
          if ('name' in row) setRoomName(row.name ?? null)
        }
      )
      .subscribe()
    channelRef.current = channel
  }

  const updateState: UpdateStateFn = useCallback((updater, activityEntry) => {
    lastLocalEditRef.current = Date.now()
    setState(prev => {
      let next = typeof updater === 'function' ? updater(prev!) : updater

      if (activityEntry && userName) {
        const log = next.activityLog ?? []
        next.activityLog = [
          { user: userName, action: activityEntry, time: new Date().toISOString() },
          ...log,
        ].slice(0, MAX_ACTIVITY_LOG)
      }

      next = pruneState(next)

      const serialized = JSON.stringify(next)
      if (serialized.length > MAX_STATE_BYTES) {
        setSyncError('Rummet har för mycket data. Ta bort gamla recept eller varor.')
        return prev
      }

      if (roomCode) writeCache(roomCode, next)

      if (supabase && roomIdRef.current) {
        const roomId = roomIdRef.current
        latestStateRef.current = next

        const attemptWrite = (isRetry: boolean) => {
          const current = latestStateRef.current
          if (!current) return
          supabase!.from('veckoplanen_rooms')
            .update({ state: current })
            .eq('id', roomId)
            .then(({ error: writeError }) => {
              if (!writeError) {
                if (retryTimeoutRef.current) {
                  clearTimeout(retryTimeoutRef.current)
                  retryTimeoutRef.current = null
                }
                setSyncError(null)
                return
              }
              console.error('Supabase-uppdateringsfel:', writeError)
              if (isRetry) {
                setSyncError(writeError.message || 'Okänt synkfel')
              } else {
                setSyncError('Synkfel – försöker igen…')
                if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current)
                retryTimeoutRef.current = setTimeout(() => attemptWrite(true), SYNC_RETRY_DELAY_MS)
              }
            })
        }

        if (writeDebounceRef.current) clearTimeout(writeDebounceRef.current)
        writeDebounceRef.current = setTimeout(() => {
          writeDebounceRef.current = null
          attemptWrite(false)
        }, SYNC_DEBOUNCE_MS)
      }

      return next
    })
  }, [roomCode, userName])

  async function renameRoom(newName: string): Promise<{ error: unknown }> {
    const trimmed = newName.trim() || null
    setRoomName(trimmed)
    if (!supabase || !roomIdRef.current) return { error: null }
    const { error: renameError } = await supabase.from('veckoplanen_rooms').update({ name: trimmed }).eq('id', roomIdRef.current)
    return { error: renameError }
  }

  async function deleteRoom(): Promise<{ error: unknown }> {
    if (roomCode) localStorage.removeItem(cacheKey(roomCode))
    if (!supabase || !roomIdRef.current) return { error: null }
    try {
      await supabase.from('veckoplanen_room_members').delete().eq('room_id', roomIdRef.current)
      const { error: delErr } = await supabase.from('veckoplanen_rooms').delete().eq('id', roomIdRef.current)
      if (delErr) throw delErr
      return { error: null }
    } catch (err) {
      return { error: err }
    }
  }

  return { state, loading, synced, error, syncError, clearSyncError: () => setSyncError(null), roomNotFound, roomName, renameRoom, updateState, deleteRoom }
}

export { WEEKDAYS }
