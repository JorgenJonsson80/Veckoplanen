import { useState } from 'react'
import { KeyboardAvoidingView, StyleSheet, Text, TextInput, View } from 'react-native'
import { Button, FullScreen, Notice } from '@/components/ui'
import { useColors } from '@/lib/theme'
import { useApp } from '@/state/AppProvider'

export function LoginScreen() {
  const c = useColors()
  const { signIn, signInWithGoogle } = useApp()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<'email' | 'google' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    if (!email.trim() || !password) { setError('Fyll i e-post och lösenord.'); return }
    setBusy('email')
    setError(null)
    const message = await signIn(email, password)
    setBusy(null)
    if (message) setError(message)
  }

  async function google() {
    setBusy('google')
    setError(null)
    const message = await signInWithGoogle()
    setBusy(null)
    if (message) setError(message)
  }

  const input = [styles.input, { backgroundColor: c.card, color: c.text, borderColor: c.border }]

  return (
    <FullScreen>
      <KeyboardAvoidingView behavior="padding" style={styles.wrap}>
        <Text style={styles.logo}>🍽️</Text>
        <Text style={[styles.title, { color: c.primary }]}>Veckoplanen</Text>
        <Text style={[styles.lead, { color: c.muted }]}>Logga in med samma konto som i webbappen.</Text>

        <View style={styles.form}>
          <Button title="Fortsätt med Google" kind="plain" onPress={google} loading={busy === 'google'} disabled={busy === 'email'} />
          <View style={styles.divider}>
            <View style={[styles.line, { backgroundColor: c.separator }]} />
            <Text style={[styles.or, { color: c.muted }]}>eller med e-post</Text>
            <View style={[styles.line, { backgroundColor: c.separator }]} />
          </View>
          <TextInput
            style={input}
            placeholder="E-post"
            placeholderTextColor={c.muted}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="username"
            returnKeyType="next"
            accessibilityLabel="E-post"
          />
          <TextInput
            style={input}
            placeholder="Lösenord"
            placeholderTextColor={c.muted}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            accessibilityLabel="Lösenord"
          />
          {error ? <Notice text={error} tone="error" /> : null}
          <Button title="Logga in" onPress={submit} loading={busy === 'email'} disabled={busy === 'google'} />
        </View>

        <Notice text="Konto skapar du i webbappen." />
      </KeyboardAvoidingView>
    </FullScreen>
  )
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 8 },
  logo: { fontSize: 56, textAlign: 'center' },
  title: { fontSize: 34, fontWeight: '700', textAlign: 'center' },
  lead: { fontSize: 16, textAlign: 'center', marginBottom: 16 },
  form: { gap: 12, marginBottom: 24 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 4 },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  or: { fontSize: 13 },
  input: { minHeight: 50, borderRadius: 14, borderCurve: 'continuous', borderWidth: 1, paddingHorizontal: 16, fontSize: 17 },
})
