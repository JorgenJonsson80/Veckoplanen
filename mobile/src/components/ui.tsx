import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useColors } from '@/lib/theme'

/** A tab's page: scrolls under the status bar and tab bar, with an iOS style large title */
export function Screen({ title, subtitle, children, onRefresh, refreshing = false }: {
  title: string
  subtitle?: string
  children: ReactNode
  onRefresh?: () => void
  refreshing?: boolean
}) {
  const c = useColors()
  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.screen}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} /> : undefined}
    >
      <Text style={[styles.largeTitle, { color: c.text }]} accessibilityRole="header">{title}</Text>
      {subtitle ? <Text style={[styles.subtitle, { color: c.muted }]}>{subtitle}</Text> : null}
      {children}
    </ScrollView>
  )
}

/** A whole screen outside the tabs, such as sign-in */
export function FullScreen({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors()
  return <SafeAreaView style={[{ flex: 1, backgroundColor: c.background }, style]}>{children}</SafeAreaView>
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors()
  return <View style={[styles.card, { backgroundColor: c.card }, style]}>{children}</View>
}

export function SectionTitle({ children }: { children: ReactNode }) {
  const c = useColors()
  return <Text style={[styles.sectionTitle, { color: c.muted }]}>{children}</Text>
}

export function Button({ title, onPress, kind = 'primary', disabled = false, loading = false }: {
  title: string
  onPress: () => void
  kind?: 'primary' | 'plain' | 'danger'
  disabled?: boolean
  loading?: boolean
}) {
  const c = useColors()
  const primary = kind === 'primary'
  const color = primary ? c.onPrimary : kind === 'danger' ? c.error : c.primary
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        primary ? { backgroundColor: c.primary } : { backgroundColor: c.card },
        (pressed || disabled) && { opacity: 0.6 },
      ]}
    >
      {loading ? <ActivityIndicator color={color} /> : <Text style={[styles.buttonText, { color }]}>{title}</Text>}
    </Pressable>
  )
}

export function Centered({ children }: { children?: ReactNode }) {
  const c = useColors()
  return (
    <View style={[styles.centered, { backgroundColor: c.background }]}>
      {children ?? <ActivityIndicator size="large" color={c.primary} />}
    </View>
  )
}

export function Notice({ text, tone = 'muted' }: { text: string; tone?: 'muted' | 'error' }) {
  const c = useColors()
  return <Text style={[styles.notice, { color: tone === 'error' ? c.error : c.muted }]}>{text}</Text>
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: 16, paddingBottom: 32 },
  largeTitle: { fontSize: 34, fontWeight: '700', letterSpacing: 0.4, marginTop: 8 },
  subtitle: { fontSize: 15, marginTop: 2, marginBottom: 8 },
  card: { borderRadius: 14, overflow: 'hidden', borderCurve: 'continuous' },
  sectionTitle: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.3, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  button: { minHeight: 50, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonText: { fontSize: 17, fontWeight: '600' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  notice: { fontSize: 15, textAlign: 'center', lineHeight: 21 },
})
