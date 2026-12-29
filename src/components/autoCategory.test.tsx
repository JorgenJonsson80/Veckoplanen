import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppContext from '../context/AppContext'
import HandlingslistaTab from './HandlingslistaTab'
import RecipeEditor from './RecipeEditor'
import { DEFAULT_CATEGORIES } from '../constants/categories'
import { useAppState } from '../hooks/useAppState'
import { guessCategory } from '../utils/guessCategory'

vi.mock('../lib/supabase', () => ({ supabase: null }))

function ShoppingList() {
  return (
    <AppContext.Provider value={useAppState(null)}>
      <HandlingslistaTab onEditStore={() => {}} onNewStore={() => {}} />
    </AppContext.Provider>
  )
}

const section = (heading: RegExp) => screen.getByRole('heading', { name: heading }).closest('section')!

describe('automatic category', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('veckoplanen_session', JSON.stringify({ name: 'Anna', roomCode: 'ABCD2345', mode: 'solo' }))
    localStorage.setItem('veckoplanen_cache_ABCD2345', JSON.stringify({ categories: DEFAULT_CATEGORIES, meals: {} }))
  })

  it('sorts a quickly added item', async () => {
    render(<ShoppingList />)
    await userEvent.type(screen.getByPlaceholderText('Lägg till vara snabbt...'), 'Mellanmjölk{Enter}')
    expect(within(section(/Mejeri/)).getByText('Mellanmjölk')).toBeTruthy()
  })

  it('shows the guess in the form, but respects a category picked by hand', async () => {
    render(<ShoppingList />)
    await userEvent.click(screen.getByText('Lägg till med kategori'))
    const name = screen.getByPlaceholderText('Varunamn')
    const category = screen.getByLabelText<HTMLSelectElement>('Kategori')

    await userEvent.type(name, 'Glass')
    expect(category.value).toBe('frys')
    await userEvent.selectOptions(category, 'snacks')
    await userEvent.click(screen.getByText('Lägg till'))
    expect(within(section(/Snacks/)).getByText('Glass')).toBeTruthy()

    await userEvent.type(name, 'Tvål')
    expect(category.value).toBe('hygien')
  })

  it('sorts the ingredients of an imported recipe', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ name: 'Gryta', ingredients: [{ name: 'kycklingfilé', amount: '600 g' }, { name: 'vispgrädde', amount: '2 dl' }, { name: 'hemlig sak', amount: '' }] }),
    })))
    const onSave = vi.fn()
    render(
      <RecipeEditor
        recipe={{ id: null, name: '', ingredients: [] }} categories={DEFAULT_CATEGORIES}
        guessCategory={name => guessCategory(name, DEFAULT_CATEGORIES)} onSave={onSave} onClose={() => {}}
      />
    )
    await userEvent.type(screen.getAllByPlaceholderText(/https?:/)[0], 'https://example.com/gryta')
    await userEvent.click(screen.getByText('Hämta'))
    await waitFor(() => expect(screen.getByDisplayValue('vispgrädde')).toBeTruthy())
    await userEvent.click(screen.getByText('Spara'))

    expect(onSave.mock.calls[0][0].ingredients).toEqual([
      { name: 'kycklingfilé', amount: '600 g', category: 'kott' },
      { name: 'vispgrädde', amount: '2 dl', category: 'mejeri' },
      { name: 'hemlig sak', amount: '', category: 'ovrigt' },
    ])
    vi.unstubAllGlobals()
  })
})
