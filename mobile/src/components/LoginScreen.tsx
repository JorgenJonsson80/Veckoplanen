import { useEffect, useState } from 'react'
import { KeyboardAvoidingView, StyleSheet, Text, TextInput, View, useColorScheme } from 'react-native'
import * as AppleAuthentication from 'expo-apple-authentication'
import { Button, FullScreen, Notice } from '@/components/ui'
import { useColors } from '@/lib/theme'
import { useApp } from '@/state/AppProvider'

export function LoginScreen() {
  const c = useColors()
  const scheme = useColorScheme()
  const { signIn, signInWithGoogle, signInWithApple } = useApp()
  const [appleAvailable, setAppleAvailable] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<'email' | 'google' | 'apple' | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Only on iPhone and iPad
  useEffect(() => {
    void AppleAuthentication.isAvailableAsync().then(setAppleAvailable)
  }, [])

  async function submit() {
    if (!email.trim() || !password) { setError('Fyll i e-post och lösenord.'); return }
    setBusy('email')
    setError(null)
    const message = await signIn(email, password)
    setBusy(null)
    if (message) setError(message)
  }

  async function withProvider(provider: 'google' | 'apple') {
    if (busy) return
    setBusy(provider)
    setError(null)
    const message = await (provider === 'apple' ? signInWithApple() : signInWithGoogle())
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
          {appleAvailable ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={scheme === 'dark' ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={14}
              style={styles.appleButton}
              onPress={() => void withProvider('apple')}
            />
          ) : null}
          <Button title="Fortsätt med Google" kind="plain" onPress={() => void withProvider('google')} loading={busy === 'google'} disabled={busy !== null && busy !== 'google'} />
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
          <Button title="Logga in" onPress={submit} loading={busy === 'email'} disabled={busy !== null && busy !== 'email'} />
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
  appleButton: { height: 50 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 4 },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  or: { fontSize: 13 },
  input: { minHeight: 50, borderRadius: 14, borderCurve: 'continuous', borderWidth: 1, paddingHorizontal: 16, fontSize: 17 },
})
