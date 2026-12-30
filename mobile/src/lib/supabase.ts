// As in Expo's Supabase guide for SDK 58: expo-sqlite keeps the sign-in on the
// phone, and Expo already has a URL global, so no polyfill is needed.
import 'expo-sqlite/localStorage/install'
import './webCrypto'
import { AppState } from 'react-native'
import { createClient } from '@supabase/supabase-js'

const url = process.env.EXPO_PUBLIC_SUPABASE_URL
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY

/** False when mobile/.env is missing, see .env.example */
export const supabaseConfigured = !!url && !!key

export const supabase = createClient(url || 'https://saknas.supabase.co', key || 'saknas', {
  auth: {
    storage: localStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    // Google sends back a one-time code that only this phone can redeem, not the session itself
    flowType: 'pkce',
  },
})

// Only keep the sign-in fresh while the app is open
AppState.addEventListener('change', state => {
  if (state === 'active') supabase.auth.startAutoRefresh()
  else supabase.auth.stopAutoRefresh()
})
