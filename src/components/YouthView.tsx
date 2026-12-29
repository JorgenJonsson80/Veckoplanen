import { useState } from 'react'
import { UtensilsCrossed, ShoppingCart, X, Heart } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { WEEKDAYS } from '../hooks/useSharedState'

const DAY_LABELS: Record<string, string> = {
  måndag: 'Måndag', tisdag: 'Tisdag', onsdag: 'Onsdag',
  torsdag: 'Torsdag', fredag: 'Fredag', lördag: 'Lördag', söndag: 'Söndag',
}

interface Props {
  onSwitchToFull: () => void
}

export default function YouthView({ onSwitchToFull }: Props) {
  const { meals, mealWishes, wishMeal, removeMealWish, session, extraItems, addExtraItem, removeExtraItem, guessCategory } = useAppContext()
  const [newItem, setNewItem] = useState('')
  const [wishDrafts, setWishDrafts] = useState<Record<string, string>>({})

  function handleAdd() {
    const trimmed = newItem.trim()
    if (!trimmed) return
    addExtraItem(trimmed, guessCategory(trimmed))
    setNewItem('')
  }

  function handleWish(day: string) {
    const meal = wishDrafts[day]?.trim()
    if (!meal) return
    wishMeal(day, meal)
    setWishDrafts(prev => ({ ...prev, [day]: '' }))
  }

  return (
    <div className="p-4 pb-20">
      <section className="mb-8">
        <h2 className="font-serif text-primary text-xl mb-1 flex items-center gap-2"><UtensilsCrossed size={20} /> Önska mat</h2>
        <p className="text-secondary text-sm mb-3">Dina önskningar syns för den som planerar veckan.</p>
        <div className="bg-surface rounded-2xl overflow-hidden border border-border">
          {WEEKDAYS.map((day, i) => {
            const planned = meals[day]?.trim()
            const wishes = mealWishes.filter(w => w.day === day)
            return (
              <div key={day} className={`px-4 py-3${i < WEEKDAYS.length - 1 ? ' border-b border-border' : ''}`}>
                <div className="flex items-baseline gap-3">
                  <span className="text-secondary text-sm w-16 shrink-0">{DAY_LABELS[day]}</span>
                  <span className={`flex-1 text-base ${planned ? 'text-primary' : 'text-text-muted'}`}>{planned || 'Inget planerat än'}</span>
                </div>
                {wishes.map(wish => (
                  <div key={wish.id} className="flex items-center gap-2 mt-1.5 pl-19 text-sm text-text">
                    <Heart size={14} className="text-secondary shrink-0" />
                    <span className="flex-1">{wish.by === session?.name ? 'Du' : wish.by || 'Någon'} önskar {wish.meal}</span>
                    {wish.by === session?.name && (
                      <button
                        onClick={() => removeMealWish(wish.id)}
                        className="w-10 h-10 -my-2 -mr-2 text-secondary border-0 bg-transparent cursor-pointer flex items-center justify-center"
                        aria-label={`Ta tillbaka önskan ${wish.meal}`}
                      ><X size={18} /></button>
                    )}
                  </div>
                ))}
                <div className="flex items-center gap-2 mt-2 pl-19">
                  <input
                    className="flex-1 min-w-0 text-base px-3 py-2 border border-border rounded-lg bg-bg font-[inherit] text-primary placeholder:text-text-muted"
                    value={wishDrafts[day] ?? ''}
                    onChange={e => setWishDrafts(prev => ({ ...prev, [day]: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleWish(day)}
                    placeholder="Vad vill du äta?"
                    aria-label={`Önska mat till ${DAY_LABELS[day].toLowerCase()}`}
                    maxLength={100}
                  />
                  <button
                    onClick={() => handleWish(day)}
                    disabled={!wishDrafts[day]?.trim()}
                    className="shrink-0 px-3.5 py-2 rounded-lg bg-primary text-white border-0 text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-default"
                  >Önska</button>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className="mb-8">
        <h2 className="font-serif text-primary text-xl mb-3 flex items-center gap-2"><ShoppingCart size={20} /> Handla det här</h2>
        <div className="bg-surface rounded-2xl overflow-hidden border border-border">
          <div className="flex items-center px-4 py-3 border-b border-border">
            <input
              className="flex-1 text-base border-0 outline-none bg-transparent font-[inherit] text-primary placeholder:text-text-muted"
              value={newItem}
              onChange={e => setNewItem(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAdd()}
              placeholder="Skriv en vara och tryck Enter..."
            />
            <button
              onClick={handleAdd}
              aria-label="Lägg till vara"
              className="ml-3 w-10 h-10 flex items-center justify-center rounded-full bg-primary text-white font-bold border-0 cursor-pointer text-lg leading-none shrink-0"
            >+</button>
          </div>
          {extraItems.length === 0 ? (
            <p className="text-secondary text-sm px-4 py-3">Inga varor tillagda ännu.</p>
          ) : (
            extraItems.map((item, i) => (
              <div
                key={item.id}
                className={`flex items-center px-4 py-3${i < extraItems.length - 1 ? ' border-b border-border' : ''}`}
              >
                <span className="flex-1 text-base">{item.name}</span>
                {item.amount && <span className="text-sm text-secondary ml-2">{item.amount}</span>}
                <button
                  onClick={() => removeExtraItem(item.id)}
                  className="w-10 h-10 -my-2 -mr-2 text-secondary border-0 bg-transparent cursor-pointer ml-2 flex items-center justify-center"
                  aria-label={`Ta bort ${item.name}`}
                ><X size={18} /></button>
              </div>
            ))
          )}
        </div>
      </section>

      <button
        onClick={onSwitchToFull}
        className="bg-transparent border-0 text-secondary text-sm cursor-pointer underline block mx-auto"
      >
        Byt till fullständigt läge
      </button>
    </div>
  )
}
