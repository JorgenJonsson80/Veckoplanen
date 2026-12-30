import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import type { User } from '@supabase/supabase-js'
import { isValidRoomCode, normalizeRoomCode } from '../../../src/utils/roomCode'
import { Button, Card, FullScreen, Notice, SectionTitle } from '@/components/ui'
import { supabase } from '@/lib/supabase'
import { useColors } from '@/lib/theme'
import { useApp } from '@/state/AppProvider'

interface RoomRow {
  code: string
  name: string | null
  displayName: string
}

function nameFor(user: User): string {
  return user.user_metadata?.full_name || user.email?.split('@')[0] || 'Användare'
}

async function fetchRooms(user: User): Promise<{ rooms: RoomRow[] | null; error: string | null }> {
  // Row level security only returns the rooms this account created or belongs to
  const [roomsRes, membersRes] = await Promise.all([
    supabase.from('veckoplanen_rooms').select('id, code, name, created_at').order('created_at'),
    supabase.from('veckoplanen_room_members').select('room_id, display_name').eq('user_id', user.id),
  ])
  if (roomsRes.error) return { rooms: null, error: 'Kunde inte hämta dina rum: ' + roomsRes.error.message }
  const names = new Map((membersRes.data ?? []).map(m => [m.room_id as string, m.display_name as string | null]))
  const fallbackName = nameFor(user)
  const rooms = (roomsRes.data ?? []).map(r => ({
    code: r.code as string,
    name: (r.name as string | null) ?? null,
    displayName: names.get(r.id as string) || fallbackName,
  }))
  return { rooms, error: null }
}

export function RoomPicker() {
  const c = useColors()
  const { user, chooseRoom, signOut } = useApp()
  const [rooms, setRooms] = useState<RoomRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [joinCode, setJoinCode] = useState('')
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    void fetchRooms(user).then(result => {
      if (cancelled) return
      setRooms(result.rooms)
      setError(result.error)
    })
    return () => { cancelled = true }
  }, [user])

  // The same server function as the web app's invite links
  async function join() {
    if (!user) return
    const code = normalizeRoomCode(joinCode)
    if (!isValidRoomCode(code)) { setJoinError('En rumskod har 8 tecken, till exempel ABCD2345.'); return }
    setJoining(true)
    setJoinError(null)
    const displayName = nameFor(user)
    const { data, error: joinFailure } = await supabase.rpc('veckoplanen_join_room_by_code', { join_code: code, display_name: displayName })
    setJoining(false)
    if (joinFailure) { setJoinError('Kunde inte gå med: ' + joinFailure.message); return }
    const joined = Array.isArray(data) ? data[0] as { room_name: string | null } | undefined : undefined
    if (!joined) { setJoinError('Hittade inget rum med den koden.'); return }
    chooseRoom({ code, name: joined.room_name ?? null, displayName })
  }

  return (
    <FullScreen>
      <ScrollView contentContainerStyle={styles.wrap}>
        <Text style={[styles.title, { color: c.text }]}>Välj rum</Text>
        <Text style={[styles.lead, { color: c.muted }]}>Inloggad som {user?.email}</Text>

        {error ? <Notice text={error} tone="error" /> : null}
        {!rooms && !error ? <ActivityIndicator style={styles.spinner} color={c.primary} /> : null}

        {rooms && rooms.length === 0 ? (
          <Notice text="Du är inte med i något rum än. Gå med med rumskoden nedan, eller skapa ett rum i webbappen." />
        ) : null}

        {rooms && rooms.length > 0 ? (
          <>
            <SectionTitle>Dina rum</SectionTitle>
            <Card>
              {rooms.map((room, i) => (
                <Pressable
                  key={room.code}
                  accessibilityRole="button"
                  accessibilityLabel={`Öppna ${room.name ?? `rum ${room.code}`}`}
                  onPress={() => chooseRoom(room)}
                  style={({ pressed }) => [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator }, pressed && { opacity: 0.6 }]}
                >
                  <View style={styles.rowText}>
                    <Text style={[styles.roomName, { color: c.text }]}>{room.name ?? 'Namnlöst rum'}</Text>
                    <Text style={[styles.code, { color: c.muted }]}>{room.code}</Text>
                  </View>
                  <Text style={[styles.chevron, { color: c.muted }]}>›</Text>
                </Pressable>
              ))}
            </Card>
          </>
        ) : null}

        <SectionTitle>Gå med i ett rum</SectionTitle>
        <Card style={styles.joinCard}>
          <TextInput
            style={[styles.codeInput, { color: c.text, borderColor: c.border }]}
            placeholder="Rumskod"
            placeholderTextColor={c.muted}
            value={joinCode}
            onChangeText={text => setJoinCode(text.toUpperCase())}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={12}
            returnKeyType="go"
            onSubmitEditing={() => void join()}
            accessibilityLabel="Rumskod"
          />
          {joinError ? <Notice text={joinError} tone="error" /> : null}
          <Button title="Gå med" onPress={() => void join()} loading={joining} disabled={!joinCode.trim()} />
          <Text style={[styles.hint, { color: c.muted }]}>Koden står under Inställningar i webbappen, hos den som redan är med i rummet.</Text>
        </Card>

        <View style={styles.footer}>
          <Button title="Logga ut" kind="plain" onPress={() => void signOut()} />
        </View>
      </ScrollView>
    </FullScreen>
  )
}

const styles = StyleSheet.create({
  wrap: { padding: 16, paddingTop: 24 },
  title: { fontSize: 34, fontWeight: '700' },
  lead: { fontSize: 15, marginTop: 2, marginBottom: 8 },
  spinner: { marginTop: 32 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 60 },
  rowText: { flex: 1, paddingVertical: 10 },
  roomName: { fontSize: 17, fontWeight: '500' },
  code: { fontSize: 13, marginTop: 2, fontVariant: ['tabular-nums'], letterSpacing: 1 },
  chevron: { fontSize: 24, marginLeft: 8 },
  footer: { marginTop: 32 },
  joinCard: { padding: 16, gap: 12 },
  codeInput: { minHeight: 50, borderRadius: 12, borderCurve: 'continuous', borderWidth: 1, paddingHorizontal: 16, fontSize: 20, letterSpacing: 3, fontVariant: ['tabular-nums'] },
  hint: { fontSize: 13, lineHeight: 18 },
})
