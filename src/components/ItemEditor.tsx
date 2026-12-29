import { useState, type KeyboardEvent } from 'react'
import { EyeOff, Trash2, TriangleAlert } from 'lucide-react'
import type { ItemChanges } from '../hooks/useShoppingList'
import type { Category, ShoppingListItem } from '../types'

interface Props {
  item: ShoppingListItem
  category: string
  categories: Category[]
  /** Whether some item on the list already has this name, in any case */
  isTaken: (name: string) => boolean
  onChange: (changes: ItemChanges) => void
  onRemove: () => void
}

const inputCls = 'min-w-0 px-2.5 py-2 border rounded-lg text-[15px] font-[inherit] box-border bg-surface'

function blurOnEnter(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key === 'Enter') e.currentTarget.blur()
}

// One item on the shopping list, while its category is being edited. Text is
// saved when leaving the field, so typing doesn't sync a half-written name.
export default function ItemEditor({ item, category, categories, isTaken, onChange, onRemove }: Props) {
  const [name, setName] = useState(item.name)
  const [amount, setAmount] = useState(item.amount)
  const trimmed = name.trim()
  const taken = trimmed.toLowerCase() !== item.name.toLowerCase() && isTaken(trimmed)

  function saveName() {
    if (!trimmed) { setName(item.name); return }
    if (!taken && trimmed !== item.name) onChange({ name: trimmed })
  }

  function saveAmount() {
    if (amount.trim() !== item.amount) onChange({ amount })
  }

  return (
    <div className="bg-surface rounded-lg mb-1.5 p-2.5 shadow-[0_1px_3px_rgba(0,0,0,0.06)] flex flex-col gap-2">
      {item.isExtra ? (
        <div className="flex gap-2">
          <input
            aria-label={`Namn på ${item.name}`}
            value={name}
            maxLength={100}
            onChange={e => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={blurOnEnter}
            className={`${inputCls} flex-1 ${taken ? 'border-warning/60' : 'border-border'}`}
          />
          <input
            aria-label={`Mängd för ${item.name}`}
            placeholder="Mängd"
            value={amount}
            maxLength={50}
            onChange={e => setAmount(e.target.value)}
            onBlur={saveAmount}
            onKeyDown={blurOnEnter}
            className={`${inputCls} w-24 border-border`}
          />
        </div>
      ) : (
        <div className="flex items-baseline gap-2 px-0.5 pt-0.5">
          <span className="flex-1 min-w-0 text-[15px] text-text">{item.name}</span>
          {item.amount && <span className="text-xs text-text-muted shrink-0">{item.amount}</span>}
        </div>
      )}
      {taken && <p className="m-0 -mt-1 text-xs text-warning flex items-center gap-1"><TriangleAlert size={12} /> Finns redan i listan</p>}
      <div className="flex gap-2 items-center">
        <select
          aria-label={`Kategori för ${item.name}`}
          value={category}
          onChange={e => onChange({ category: e.target.value })}
          className="flex-1 min-w-0 h-11 px-1.5 border border-border rounded-lg text-sm bg-surface font-[inherit]"
        >
          {categories.map(c => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
        </select>
        <button
          type="button"
          onClick={onRemove}
          aria-label={item.isExtra ? `Ta bort ${item.name}` : `Har hemma, dölj ${item.name}`}
          className={`shrink-0 h-11 px-3 rounded-lg border border-border bg-surface text-sm cursor-pointer font-[inherit] flex items-center gap-1.5 ${item.isExtra ? 'text-error' : 'text-text-muted'}`}
        >
          {item.isExtra ? <><Trash2 size={16} /> Ta bort</> : <><EyeOff size={16} /> Har hemma</>}
        </button>
      </div>
      {!item.isExtra && <p className="m-0 text-xs text-text-muted">Från matsedeln. Namn och mängd ändrar du i receptet.</p>}
    </div>
  )
}
