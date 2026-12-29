import { StyleSheet, Text, View } from 'react-native'
import { getDateForWeekday, getISOWeek, getWeekLabel } from '../../../src/utils/date'
import { Card, Screen, SectionTitle } from '@/components/ui'
import { WEEKDAYS } from '@/lib/shoppingList'
import { useColors } from '@/lib/theme'
import { useApp } from '@/state/AppProvider'

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

function shortDate(iso: string): string {
  const [, month, day] = iso.split('-').map(Number)
  return `${day} ${MONTHS[month - 1]}`
}

export default function Matsedel() {
  const c = useColors()
  const { state, roomName, refresh } = useApp()
  if (!state) return null

  const today = WEEKDAYS[(new Date().getDay() + 6) % 7]
  const ateOut = new Set((state.ateOut ?? []).map(e => e.date))
  const wishes = state.mealWishes ?? []

  return (
    <Screen title="Matsedel" subtitle={`${getWeekLabel(getISOWeek())}${roomName ? ` · ${roomName}` : ''}`} onRefresh={refresh}>
      <SectionTitle>Veckans middagar</SectionTitle>
      <Card>
        {WEEKDAYS.map((day, i) => {
          const date = getDateForWeekday(day)
          const meal = state.meals[day]
          const isToday = day === today
          const wish = wishes.find(w => w.day === day)
          return (
            <View
              key={day}
              accessible
              accessibilityLabel={`${day}${isToday ? ', idag' : ''}: ${meal || 'inget planerat'}`}
              style={[
                styles.row,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator },
                isToday && { backgroundColor: c.todayBackground },
              ]}
            >
              <View style={styles.day}>
                <Text style={[styles.dayName, { color: isToday ? c.primary : c.text }]}>{day[0].toUpperCase() + day.slice(1)}</Text>
                <Text style={[styles.date, { color: c.muted }]}>{isToday ? 'Idag' : shortDate(date)}</Text>
              </View>
              <View style={styles.mealWrap}>
                <Text style={[styles.meal, { color: meal ? c.text : c.muted }]} numberOfLines={2}>
                  {meal || 'Inget planerat'}
                </Text>
                {ateOut.has(date) ? <Text style={[styles.note, { color: c.secondary }]}>Åt ute</Text> : null}
                {!meal && wish ? <Text style={[styles.note, { color: c.secondary }]}>Önskar: {wish.meal} ({wish.by})</Text> : null}
              </View>
            </View>
          )
        })}
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, minHeight: 60, gap: 12 },
  day: { width: 82 },
  dayName: { fontSize: 15, fontWeight: '600' },
  date: { fontSize: 13, marginTop: 1 },
  mealWrap: { flex: 1 },
  meal: { fontSize: 17 },
  note: { fontSize: 13, marginTop: 2 },
})
