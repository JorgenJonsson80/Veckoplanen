import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppContext from '../context/AppContext'
import HandlingslistaTab from './HandlingslistaTab'
import KategorierTab from './KategorierTab'
import { DEFAULT_CATEGORIES } from '../constants/categories'
import { useAppState } from '../hooks/useAppState'

vi.mock('../lib/supabase', () => ({ supabase: null }))

// Both tabs at once, to see what a change does to the shopping list
function App() {
  return (
    <AppContext.Provider value={useAppState(null)}>
      <section aria-label="Kategorier"><KategorierTab onDeleteRoom={() => {}} onEnableSimpleMode={() => {}} onHome={() => {}} /></section>
      <section aria-label="Lista"><HandlingslistaTab onEditStore={() => {}} onNewStore={() => {}} /></section>
    </AppContext.Provider>
  )
}

const settings = () => within(screen.getByRole('region', { name: 'Kategorier' }))
const list = () => within(screen.getByRole('region', { name: 'Lista' }))
const itemsUnder = (heading: RegExp) => within(list().getByRole('heading', { name: heading }).closest('section')!)
const edit = (name: string) => userEvent.click(settings().getByRole('button', { name: `Redigera ${name}` }))
const nameField = () => settings().getByLabelText('Kategorins namn')
const categoryNames = () => settings().getAllByRole('button', { name: /^Redigera / }).map(b => b.getAttribute('aria-label')!.slice('Redigera '.length))

async function deleteCategory(name: string) {
  await edit(name)
  await userEvent.click(settings().getByText('Ta bort'))
  await userEvent.click(settings().getByText('Tryck igen för att ta bort'))
}

async function add(name: string, emoji: string) {
  await userEvent.click(settings().getByText('+ Lägg till kategori'))
  await userEvent.click(settings().getByTitle(emoji))
  await userEvent.type(nameField(), `${name}{Enter}`)
}

describe('editing categories', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('veckoplanen_session', JSON.stringify({ name: 'Anna', roomCode: 'ABCD2345', mode: 'solo' }))
    localStorage.setItem('veckoplanen_cache_ABCD2345', JSON.stringify({
      categories: DEFAULT_CATEGORIES, meals: {}, extraItems: [{ id: '1', name: 'Glass', category: 'frys' }],
    }))
    render(<App />)
  })

  it('changes name and icon, and keeps the place and the items', async () => {
    await edit('Frys')
    await userEvent.clear(nameField())
    await userEvent.type(nameField(), 'Frysdisken')
    await userEvent.click(settings().getByTitle('🍦'))
    await userEvent.click(settings().getByText('Spara', { selector: '.whitespace-nowrap' }))

    expect(categoryNames()).toEqual(DEFAULT_CATEGORIES.map(c => c.id === 'frys' ? 'Frysdisken' : c.name))
    expect(itemsUnder(/🍦.*Frysdisken/).getByText('Glass')).toBeTruthy()
    expect(settings().queryByLabelText('Kategorins namn')).toBeNull()
  })

  it('changes nothing on cancel, and offers the current icon even if it is not a standard choice', async () => {
    await edit('Frys')
    await userEvent.type(nameField(), 'xyz')
    await userEvent.click(settings().getByText('Avbryt'))
    expect(categoryNames()).toEqual(DEFAULT_CATEGORIES.map(c => c.name))

    for (const { name, emoji } of DEFAULT_CATEGORIES) {
      await edit(name)
      expect(settings().getByTitle(emoji).getAttribute('aria-pressed')).toBe('true')
    }
  })

  it('moves the items of a deleted category to Övrigt, and back if it is added again', async () => {
    await deleteCategory('Frys')
    expect(categoryNames()).not.toContain('Frys')
    expect(itemsUnder(/Övrigt/).getByText('Glass')).toBeTruthy()

    await add('Frys', '🧊')
    expect(itemsUnder(/Frys/).getByText('Glass')).toBeTruthy()
  })

  it('does not let Övrigt be deleted', async () => {
    await edit('Övrigt')
    expect(settings().queryByText('Ta bort')).toBeNull()
  })

  it('sorts flour into a baking category, which can be deleted again', async () => {
    await add('Bakning', '🥣')
    await userEvent.type(list().getByPlaceholderText('Lägg till vara snabbt...'), 'Vetemjöl{Enter}')
    expect(itemsUnder(/🥣.*Bakning/).getByText('Vetemjöl')).toBeTruthy()

    await deleteCategory('Bakning')
    expect(itemsUnder(/Övrigt/).getByText('Vetemjöl')).toBeTruthy()
  })
})
