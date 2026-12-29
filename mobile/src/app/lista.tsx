import * as Haptics from 'expo-haptics'
import { SymbolView } from 'expo-symbols'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { ShoppingListItem } from '../../../src/types'
import { Card, Notice, Screen } from '@/components/ui'
import { buildShoppingList, toggleActivity, toggleItem } from '@/lib/shoppingList'
import { useColors, type Colors } from '@/lib/theme'
import { useApp } from '@/state/AppProvider'

export default function Handlingslista() {
  const c = useColors()
  const { state, update, refresh, saveError } = useApp()
  if (!state) return null

  const sections = buildShoppingList(state)
  const all = sections.flatMap(s => s.items)
  const done = all.filter(i => state.checkedItems[i.name]).length

  function toggle(item: ShoppingListItem, category: string) {
    void Haptics.selectionAsync()
    update(prev => toggleItem(prev, item.name, category), toggleActivity(state!, item.name))
  }

  return (
    <Screen title="Handlingslista" subtitle={all.length ? `${done} av ${all.length} i korgen` : undefined} onRefresh={refresh}>
      {saveError ? <View style={styles.banner}><Notice text={saveError} tone="error" /></View> : null}

      {all.length > 0 ? (
        <View style={[styles.track, { backgroundColor: c.separator }]} accessibilityLabel={`${done} av ${all.length} i korgen`}>
          <View style={[styles.fill, { backgroundColor: c.primary, width: `${(done / all.length) * 100}%` }]} />
        </View>
      ) : (
        <View style={styles.empty}><Notice text="Listan är tom. Lägg in middagar eller egna varor i webbappen, så fylls den på här." /></View>
      )}

      {sections.map(({ category, items }) => {
        const left = items.filter(i => !state.checkedItems[i.name]).length
        return (
          <View key={category.id}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: c.text }]}>{category.emoji} {category.name}</Text>
              <Text style={[styles.sectionCount, { color: c.muted }]}>{left === 0 ? 'Klart' : `${left} kvar`}</Text>
            </View>
            <Card>
              {items.map((item, i) => (
                <ItemRow
                  key={item.id ?? item.name}
                  item={item}
                  checked={!!state.checkedItems[item.name]}
                  first={i === 0}
                  colors={c}
                  onPress={() => toggle(item, category.id)}
                />
              ))}
            </Card>
          </View>
        )
      })}
    </Screen>
  )
}

function ItemRow({ item, checked, first, colors: c, onPress }: {
  item: ShoppingListItem
  checked: boolean
  first: boolean
  colors: Colors
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={`${item.name}${item.amount ? `, ${item.amount}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.item,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator },
        pressed && { backgroundColor: c.todayBackground },
      ]}
    >
      <SymbolView
        name={checked ? 'checkmark.circle.fill' : 'circle'}
        size={26}
        tintColor={checked ? c.primary : c.muted}
        fallback={<View style={[styles.fallbackBox, { borderColor: checked ? c.primary : c.muted, backgroundColor: checked ? c.primary : 'transparent' }]} />}
      />
      <Text style={[styles.itemName, { color: checked ? c.muted : c.text }, checked && styles.struck]} numberOfLines={2}>
        {item.name}
      </Text>
      {item.amount ? <Text style={[styles.amount, { color: c.muted }, checked && styles.struck]}>{item.amount}</Text> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  banner: { marginTop: 8 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 8 },
  fill: { height: 6, borderRadius: 3 },
  empty: { marginTop: 48, paddingHorizontal: 16 },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 24, marginBottom: 8, marginHorizontal: 4 },
  sectionTitle: { fontSize: 17, fontWeight: '600' },
  sectionCount: { fontSize: 13 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 52 },
  itemName: { flex: 1, fontSize: 17 },
  amount: { fontSize: 15, fontVariant: ['tabular-nums'] },
  struck: { textDecorationLine: 'line-through' },
  fallbackBox: { width: 24, height: 24, borderRadius: 12, borderWidth: 2 },
})
