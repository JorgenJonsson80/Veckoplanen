import { useEffect, useState } from 'react'
import { Trash2, TriangleAlert } from 'lucide-react'
import type { Category } from '../types'

interface Props {
  /** The category to edit. Leave out to create a new one. */
  category?: Category
  onSave: (cat: Category) => void
  onCancel?: () => void
  onDelete?: () => void
  /** Where the items go if the category is deleted */
  itemsMoveTo?: string
}

const EMOJI_OPTIONS = [
  '🥬','🥕','🍎','🍋','🌽','🫑','🧅','🥒','🍅',
  '🥛','🥚','🧀','🥩','🐟','🍗','🥦','🧄','🌿',
  '🍞','🥐','🥣','🧁','🍰','🎂','🥧','🍪','🌾','🍯',
  '🍝','🍜','🍚','🥗','🫙','🥫','🧂','🫒',
  '🧊','🍦','🧃','🥤','🍷','🫖',
  '🍫','🍬','🍭','🥜','🍿',
  '🧴','🧹','🧼','🪥','🛒','📦',
]

export default function CategoryForm({ category, onSave, onCancel, onDelete, itemsMoveTo }: Props) {
  const [selectedEmoji, setSelectedEmoji] = useState(category?.emoji ?? '🛒')
  const [catName, setCatName] = useState(category?.name ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const emojis = category && !EMOJI_OPTIONS.includes(category.emoji) ? [category.emoji, ...EMOJI_OPTIONS] : EMOJI_OPTIONS

  useEffect(() => {
    if (!confirmDelete) return
    const timer = setTimeout(() => setConfirmDelete(false), 4000)
    return () => clearTimeout(timer)
  }, [confirmDelete])

  function handleSave() {
    const name = catName.trim()
    if (!name) return
    onSave({ ...(category ?? { id: crypto.randomUUID(), shelfLife: 30 }), name, emoji: selectedEmoji })
    if (!category) setCatName('')
  }

  return (
    <div className={`bg-bg rounded-xl p-3.5 ${category ? 'mb-3 border border-border' : 'mt-3'}`}>
      <p className="font-bold text-primary text-[15px] mb-2.5">{category ? 'Redigera kategori' : 'Ny kategori'}</p>
      <div className="flex flex-wrap gap-1.5 mb-2.5">
        {emojis.map(emoji => (
          <button
            key={emoji}
            onClick={() => setSelectedEmoji(emoji)}
            title={emoji}
            aria-pressed={selectedEmoji === emoji}
            className={`w-9 h-9 border-2 rounded-lg text-xl cursor-pointer flex items-center justify-center transition-colors ${selectedEmoji === emoji ? 'border-primary bg-bg-subtle' : 'border-transparent bg-surface'}`}
          >{emoji}</button>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          className="flex-1 min-w-0 px-2.5 py-2 border border-border rounded-lg text-[15px] font-[inherit]"
          value={catName}
          onChange={e => setCatName(e.target.value)}
          placeholder="t.ex. Bakning"
          aria-label="Kategorins namn"
          maxLength={50}
          onKeyDown={e => e.key === 'Enter' && handleSave()}
        />
        <button className="px-4 py-2 bg-primary text-white border-0 rounded-lg text-[15px] cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-default" disabled={!catName.trim()} onClick={handleSave}>{category ? 'Spara' : 'Lägg till'}</button>
      </div>
      {category && (
        <div className="flex items-center justify-between gap-2 mt-3">
          <button className="px-2 py-1.5 bg-transparent border-0 text-secondary text-sm cursor-pointer" onClick={onCancel}>Avbryt</button>
          {onDelete && (
            <button
              className={`px-3 py-1.5 border border-error/40 rounded-lg text-sm cursor-pointer flex items-center gap-1.5 ${confirmDelete ? 'bg-error text-white' : 'bg-surface text-error'}`}
              onClick={() => confirmDelete ? onDelete() : setConfirmDelete(true)}
            >
              {confirmDelete ? <><TriangleAlert size={14} /> Tryck igen för att ta bort</> : <><Trash2 size={14} /> Ta bort</>}
            </button>
          )}
        </div>
      )}
      {confirmDelete && <p className="text-secondary text-xs mt-2">Varorna i kategorin flyttas till {itemsMoveTo}.</p>}
    </div>
  )
}
