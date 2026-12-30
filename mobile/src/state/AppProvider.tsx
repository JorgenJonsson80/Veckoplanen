import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AppState } from 'react-native'
import * as AppleAuthentication from 'expo-apple-authentication'
import * as Crypto from 'expo-crypto'
import * as Linking from 'expo-linking'
import * as WebBrowser from 'expo-web-browser'
import type { User } from '@supabase/supabase-js'
import { getISOWeek } from '../../../src/utils/date'
import type { RoomState } from '../../../src/types'
import { RoomSync } from '@/lib/roomSync'
import { startWeek } from '@/lib/shoppingList'
import { supabase } from '@/lib/supabase'

const ROOM_KEY = 'veckoplanen_mobile_room'

export interface ChosenRoom {
  code: string
  name: string | null
  displayName: string
}

interface AppContextValue {
  authReady: boolean
  user: User | null
  room: ChosenRoom | null
  roomName: string | null
  state: RoomState | null
  roomError: string | null
  saveError: string | null
  signIn: (email: string, password: string) => Promise<string | null>
  signInWithGoogle: () => Promise<string | null>
  signInWithApple: () => Promise<string | null>
  signOut: () => Promise<void>
  chooseRoom: (room: ChosenRoom) => void
  leaveRoom: () => void
  update: (updater: (prev: RoomState) => RoomState, activity?: string) => void
  refresh: () => void
}

interface RoomView {
  code: string
  state: RoomState | null
  name: string | null
  error: string | null
  saveError: string | null
}

function emptyView(code: string): RoomView {
  return { code, state: null, name: null, error: null, saveError: null }
}

const AppContext = createContext<AppContextValue | null>(null)

function readRoom(): ChosenRoom | null {
  try { return JSON.parse(localStorage.getItem(ROOM_KEY) ?? 'null') } catch { return null }
}

function signInMessage(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Fel e-post eller lösenord.'
  if (/email not confirmed/i.test(message)) return 'Bekräfta din e-post först, via länken du fick.'
  if (/network|fetch/i.test(message)) return 'Ingen kontakt med servern. Kolla att telefonen är uppkopplad.'
  if (/provider.*not enabled|unsupported provider/i.test(message)) return 'Inloggning med Apple är inte påslagen i Supabase än.'
  const audience = /audience in id_token:\s*\[?([^\]]*)\]?/i.exec(message)
  if (audience) return `Supabase godkänner inte app-id:t ${audience[1].trim()} för Apple-inloggning. Lägg till exakt det under Client IDs.`
  if (/audience/i.test(message)) return `Supabase godkänner inte appen för Apple-inloggning: ${message}`
  return message
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [room, setRoom] = useState<ChosenRoom | null>(readRoom)
  // Tagged with the room it shows, so a room switched away from is never shown
  const [view, setView] = useState<RoomView | null>(null)
  const syncRef = useRef<RoomSync | null>(null)

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null)
      setAuthReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = user?.id ?? null
  const code = room?.code ?? null
  const displayName = room?.displayName ?? ''

  useEffect(() => {
    if (!userId || !code) return
    const change = (patch: Partial<RoomView>) =>
      setView(prev => ({ ...(prev?.code === code ? prev : emptyView(code)), ...patch }))
    const sync = new RoomSync(supabase, displayName, {
      onState: (state, name) => change({ state, name }),
      onSaveError: saveError => change({ saveError }),
    })
    syncRef.current = sync
    sync.open(code)
      // A new week starts with an empty list, just as when the web app opens
      .then(() => sync.update(prev => startWeek(prev, getISOWeek())))
      .catch((err: Error) => change({ error: err.message }))
    return () => {
      sync.close()
      if (syncRef.current === sync) syncRef.current = null
    }
  }, [userId, code, displayName])

  // Catch up on what others did while the phone was in a pocket, and don't
  // leave a tick unsaved when the app goes away
  useEffect(() => {
    const sub = AppState.addEventListener('change', next => {
      if (next === 'active') syncRef.current?.refresh()
      else syncRef.current?.flush()
    })
    return () => sub.remove()
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    return error ? signInMessage(error.message) : null
  }, [])

  const signInWithGoogle = useCallback(async () => {
    // exp://<computer>:8081/--/auth in Expo Go, veckoplanen://auth in a built app.
    // Supabase only sends people back to addresses listed under Redirect URLs.
    const redirectTo = Linking.createURL('auth')
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true },
    })
    if (error || !data.url) return signInMessage(error?.message ?? 'Kunde inte starta inloggningen med Google.')
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo)
    if (result.type !== 'success') return null // Closed by the user
    const { queryParams } = Linking.parse(result.url)
    const failure = queryParams?.error_description ?? queryParams?.error
    if (failure) return signInMessage(String(failure))
    const code = queryParams?.code
    if (!code) return 'Inloggningen med Google kom inte tillbaka till appen. Försök igen.'
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(String(code))
    return exchangeError ? signInMessage(exchangeError.message) : null
  }, [])

  const signInWithApple = useCallback(async () => {
    // Apple gets a hash of the nonce and Supabase the nonce itself, so a token can't be replayed
    const nonce = Crypto.randomUUID()
    const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce)
    let credential: AppleAuthentication.AppleAuthenticationCredential
    try {
      credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
        nonce: hashedNonce,
      })
    } catch (err) {
      if ((err as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null
      return 'Kunde inte logga in med Apple. Försök igen.'
    }
    if (!credential.identityToken) return 'Apple skickade ingen inloggning tillbaka. Försök igen.'
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce })
    if (error) {
      console.warn('Apple sign-in failed:', error.message)
      return signInMessage(error.message)
    }
    // Apple only gives the name the first time someone signs in to the app
    const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ')
    if (name) await supabase.auth.updateUser({ data: { full_name: name } })
    return null
  }, [])

  const leaveRoom = useCallback(() => {
    localStorage.removeItem(ROOM_KEY)
    setRoom(null)
    setView(null)
  }, [])

  const signOut = useCallback(async () => {
    leaveRoom()
    await supabase.auth.signOut()
  }, [leaveRoom])

  const chooseRoom = useCallback((chosen: ChosenRoom) => {
    localStorage.setItem(ROOM_KEY, JSON.stringify(chosen))
    setRoom(chosen)
    setView(null)
  }, [])

  const update = useCallback<AppContextValue['update']>((updater, activity) => syncRef.current?.update(updater, activity), [])
  const refresh = useCallback(() => syncRef.current?.refresh(), [])

  const shown = user && view && view.code === code ? view : null

  const value = useMemo<AppContextValue>(() => ({
    authReady, user, room,
    roomName: shown?.name ?? room?.name ?? null,
    state: shown?.state ?? null,
    roomError: shown?.error ?? null,
    saveError: shown?.saveError ?? null,
    signIn, signInWithGoogle, signInWithApple, signOut, chooseRoom, leaveRoom, update, refresh,
  }), [authReady, user, room, shown, signIn, signInWithGoogle, signInWithApple, signOut, chooseRoom, leaveRoom, update, refresh])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside AppProvider')
  return value
}
