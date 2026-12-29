import { Linking, StyleSheet, Text, View } from 'react-native'
import { Button, Card, Notice, Screen, SectionTitle } from '@/components/ui'
import { useColors } from '@/lib/theme'
import { useApp } from '@/state/AppProvider'

const WEB_APP = 'https://veckoplanen-nine.vercel.app'

export default function Mer() {
  const c = useColors()
  const { user, room, roomName, leaveRoom, signOut } = useApp()

  const row = (label: string, value: string, first = false) => (
    <View style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator }]}>
      <Text style={[styles.label, { color: c.text }]}>{label}</Text>
      <Text style={[styles.value, { color: c.muted }]} numberOfLines={1}>{value}</Text>
    </View>
  )

  return (
    <Screen title="Mer">
      <SectionTitle>Rum</SectionTitle>
      <Card>
        {row('Namn', roomName ?? 'Namnlöst rum', true)}
        {row('Rumskod', room?.code ?? '')}
        {row('Du heter', room?.displayName ?? '')}
      </Card>

      <SectionTitle>Konto</SectionTitle>
      <Card>{row('Inloggad som', user?.email ?? '', true)}</Card>

      <View style={styles.actions}>
        <Button title="Öppna webbappen" kind="plain" onPress={() => void Linking.openURL(WEB_APP)} />
        <Button title="Byt rum" kind="plain" onPress={leaveRoom} />
        <Button title="Logga ut" kind="danger" onPress={() => void signOut()} />
      </View>

      <View style={styles.footnote}>
        <Notice text="Det här är en prototyp. Recept, kategorier, notiser och egna varor ändrar du i webbappen." />
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, minHeight: 48, gap: 12 },
  label: { fontSize: 17 },
  value: { fontSize: 17, flexShrink: 1, textAlign: 'right' },
  actions: { gap: 12, marginTop: 32 },
  footnote: { marginTop: 24, paddingHorizontal: 8 },
})
