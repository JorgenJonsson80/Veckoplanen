import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router'
import { NativeTabs } from 'expo-router/native-tabs'
import { StatusBar } from 'expo-status-bar'
import { useColorScheme } from 'react-native'
import { LoginScreen } from '@/components/LoginScreen'
import { RoomPicker } from '@/components/RoomPicker'
import { Button, Centered, Notice } from '@/components/ui'
import { buildShoppingList } from '@/lib/shoppingList'
import { supabaseConfigured } from '@/lib/supabase'
import { useColors } from '@/lib/theme'
import { AppProvider, useApp } from '@/state/AppProvider'

export default function RootLayout() {
  const scheme = useColorScheme()
  const c = useColors()
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme
  const theme = { ...base, colors: { ...base.colors, primary: c.primary, background: c.background, card: c.card, text: c.text, border: c.separator } }
  return (
    <ThemeProvider value={theme}>
      <StatusBar style="auto" />
      <AppProvider>
        <Gate />
      </AppProvider>
    </ThemeProvider>
  )
}

function Gate() {
  const c = useColors()
  const app = useApp()

  if (!supabaseConfigured) return <Centered><Notice text="Supabase är inte inställt. Kopiera .env.example till .env i mobile och fyll i värdena." tone="error" /></Centered>
  if (!app.authReady) return <Centered />
  if (!app.user) return <LoginScreen />
  if (!app.room) return <RoomPicker />
  if (app.roomError) {
    return (
      <Centered>
        <Notice text={`Kunde inte öppna rummet: ${app.roomError}`} tone="error" />
        <Button title="Välj ett annat rum" kind="plain" onPress={app.leaveRoom} />
      </Centered>
    )
  }
  if (!app.state) return <Centered />

  const left = buildShoppingList(app.state).flatMap(s => s.items).filter(i => !app.state!.checkedItems[i.name]).length

  return (
    <NativeTabs tintColor={c.primary}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Matsedel</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'fork.knife', selected: 'fork.knife' }} md="restaurant" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="lista">
        <NativeTabs.Trigger.Label>Handla</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'cart', selected: 'cart.fill' }} md="shopping_cart" />
        <NativeTabs.Trigger.Badge hidden={left === 0}>{String(left)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="mer">
        <NativeTabs.Trigger.Label>Mer</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'ellipsis.circle', selected: 'ellipsis.circle.fill' }} md="more_horiz" />
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
