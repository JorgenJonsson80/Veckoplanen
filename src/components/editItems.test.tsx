import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppContext from '../context/AppContext'
import HandlingslistaTab from './HandlingslistaTab'
import { DEFAULT_CATEGORIES } from '../constants/categories'
import { useAppState } from '../hooks/useAppState'

vi.mock('../lib/supabase', () => ({ supabase: null }))

function ShoppingList() {
  return (
    <AppContext.Provider value={useAppState(null)}>
      <HandlingslistaTab onEditStore={() => {}} onNewStore={() => {}} />
    </AppContext.Provider>
  )
}

const section = (heading: RegExp) => screen.getByRole('heading', { name: heading }).closest('section')!
const sectionOrNull = (heading: RegExp) => screen.queryByRole('heading', { name: heading })
const edit = (category: string) => userEvent.click(screen.getByRole('button', { name: `Ändra varor i ${category}` }))
const done = (category: string) => userEvent.click(screen.getByRole('button', { name: `Klar med ${category}` }))

function seed(state: object) {
  localStorage.setItem('veckoplanen_cache_ABCD2345', JSON.stringify({ categories: DEFAULT_CATEGORIES, meals: {}, ...state }))
}

async function quickAdd(name: string) {
  await userEvent.type(screen.getByPlaceholderText('Lägg till vara snabbt...'), `${name}{Enter}`)
}

describe('editing the items in a category', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('veckoplanen_session', JSON.stringify({ name: 'Anna', roomCode: 'ABCD2345', mode: 'solo' }))
  })

  it('renames an own item and gives it an amount, keeping its tick', async () => {
    seed({ extraItems: [{ id: 'a', name: 'Mjlk', category: 'mejeri' }], checkedItems: { Mjlk: true } })
    const { unmount } = render(<ShoppingList />)

    await edit('Mejeri')
    const name = screen.getByLabelText('Namn på Mjlk')
    await userEvent.clear(name)
    await userEvent.type(name, 'Mjölk{Enter}')
    await userEvent.type(screen.getByLabelText('Mängd för Mjölk'), '3 liter{Enter}')
    await done('Mejeri')

    const mejeri = within(section(/Mejeri/))
    expect(mejeri.getByText('Mjölk')).toBeTruthy()
    expect(mejeri.getByText('3 liter')).toBeTruthy()
    expect(mejeri.queryByText('Mjlk')).toBeNull()
    expect(mejeri.getByRole<HTMLInputElement>('checkbox').checked).toBe(true)

    unmount()
    render(<ShoppingList />)
    expect(within(section(/Mejeri/)).getByText('3 liter')).toBeTruthy()
  })

  it('moves an own item and puts it there the next time it is added', async () => {
    seed({})
    render(<ShoppingList />)
    await quickAdd('Ballonger')
    expect(within(section(/Övrigt/)).getByText('Ballonger')).toBeTruthy()

    await edit('Övrigt')
    await userEvent.selectOptions(screen.getByLabelText('Kategori för Ballonger'), 'snacks')
    expect(within(section(/Snacks/)).getByText('Ballonger')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Ballonger flyttades till 🍫 Snacks & godis')
    // It was the only item there, so the category is gone and nothing is left in edit mode
    expect(sectionOrNull(/Övrigt/)).toBeNull()

    await userEvent.click(within(section(/Snacks/)).getByRole('button', { name: 'Ta bort Ballonger' }))
    await quickAdd('ballonger')
    expect(within(section(/Snacks/)).getByText('ballonger')).toBeTruthy()
  })

  it('moves an ingredient from the meal plan, and it stays moved', async () => {
    seed({ meals: { måndag: 'Tacos' } })
    const { unmount } = render(<ShoppingList />)

    await edit('Mejeri')
    // Name and amount come from the recipe
    expect(screen.queryByLabelText('Namn på Creme fraiche')).toBeNull()
    expect(within(section(/Mejeri/)).getByText('1 dl')).toBeTruthy()
    await userEvent.selectOptions(screen.getByLabelText('Kategori för Creme fraiche'), 'kryddor')
    expect(within(section(/Kryddor/)).getByText('Creme fraiche')).toBeTruthy()

    unmount()
    render(<ShoppingList />)
    expect(within(section(/Kryddor/)).getByText('Creme fraiche')).toBeTruthy()
    expect(sectionOrNull(/Mejeri/)).toBeNull()
  })

  it('does not save a name that is already on the list', async () => {
    seed({ extraItems: [{ id: 'a', name: 'Smör', category: 'mejeri' }, { id: 'b', name: 'Ost', category: 'mejeri' }] })
    render(<ShoppingList />)

    await edit('Mejeri')
    const name = screen.getByLabelText('Namn på Ost')
    await userEvent.clear(name)
    await userEvent.type(name, 'smör{Enter}')
    expect(screen.getByText('Finns redan i listan')).toBeTruthy()
    await done('Mejeri')

    const mejeri = within(section(/Mejeri/))
    expect(mejeri.getByText('Ost')).toBeTruthy()
    expect(mejeri.getByText('Smör')).toBeTruthy()
  })

  it('puts back the name if it is emptied', async () => {
    seed({ extraItems: [{ id: 'a', name: 'Ost', category: 'mejeri' }] })
    render(<ShoppingList />)

    await edit('Mejeri')
    const name = screen.getByLabelText<HTMLInputElement>('Namn på Ost')
    await userEvent.clear(name)
    await userEvent.tab()
    expect(name.value).toBe('Ost')
  })
})
