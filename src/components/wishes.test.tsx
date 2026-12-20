import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppContext from '../context/AppContext'
import YouthView from './YouthView'
import MatsedelTab from './MatsedelTab'
import HandlingslistaTab from './HandlingslistaTab'
import { DEFAULT_CATEGORIES } from '../constants/categories'
import { useAppState } from '../hooks/useAppState'

vi.mock('../lib/supabase', () => ({ supabase: null }))

function App() {
  return (
    <AppContext.Provider value={useAppState(null)}>
      <section aria-label="Enkelt läge"><YouthView onSwitchToFull={() => {}} /></section>
      <section aria-label="Matsedel"><MatsedelTab onEditRecipe={() => {}} onLoadFavoriteWeek={() => {}} onGenerateWeek={() => {}} /></section>
      <section aria-label="Lista"><HandlingslistaTab onEditStore={() => {}} onNewStore={() => {}} /></section>
    </AppContext.Provider>
  )
}

const simple = () => within(screen.getByRole('region', { name: 'Enkelt läge' }))
const plan = () => within(screen.getByRole('region', { name: 'Matsedel' }))
const list = () => within(screen.getByRole('region', { name: 'Lista' }))
const fridayMeal = () => plan().getAllByPlaceholderText('Välj rätt...')[4] as HTMLInputElement

async function wish(meal: string) {
  await userEvent.type(simple().getByLabelText('Önska mat till fredag'), `${meal}{Enter}`)
}

describe('wishing for dinner', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('veckoplanen_session', JSON.stringify({ name: 'Ella', roomCode: 'ABCD2345', mode: 'solo' }))
    localStorage.setItem('veckoplanen_cache_ABCD2345', JSON.stringify({ categories: DEFAULT_CATEGORIES, meals: { fredag: 'Fiskgratäng' } }))
    render(<App />)
  })

  it('leaves the meal plan alone and shows the wish to whoever plans', async () => {
    await wish('Tacos')
    expect(fridayMeal().value).toBe('Fiskgratäng')
    expect(simple().getByText('Du önskar Tacos')).toBeTruthy()
    expect(plan().getByText(/önskar Tacos/).textContent).toBe('Ella önskar Tacos')
  })

  it('puts the wish on the menu when it is picked', async () => {
    await wish('Tacos')
    await userEvent.click(plan().getByRole('button', { name: 'Välj Tacos till fredag' }))
    expect(fridayMeal().value).toBe('Tacos')
    expect(plan().queryByText(/önskar/)).toBeNull()
    expect(simple().getAllByText('Tacos').length).toBeGreaterThan(0)
  })

  it('can be declined, or taken back by the one who wished', async () => {
    await wish('Tacos')
    await wish('Pizza')
    await userEvent.click(plan().getByRole('button', { name: 'Avböj önskan Tacos' }))
    await userEvent.click(simple().getByRole('button', { name: 'Ta tillbaka önskan Pizza' }))
    expect(screen.queryByText(/önskar/)).toBeNull()
    expect(fridayMeal().value).toBe('Fiskgratäng')
  })
})

describe('the shopping list', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('veckoplanen_session', JSON.stringify({ name: 'Anna', roomCode: 'ABCD2345', mode: 'solo' }))
    localStorage.setItem('veckoplanen_cache_ABCD2345', JSON.stringify({ categories: DEFAULT_CATEGORIES, meals: {}, extraItems: [{ id: '1', name: 'Mjölk', category: 'mejeri' }] }))
    render(<App />)
  })

  it('ticks an item by tapping its name, and names the controls', async () => {
    await userEvent.click(list().getByText('Mjölk'))
    expect(list().getByRole<HTMLInputElement>('checkbox', { name: 'Mjölk' }).checked).toBe(true)
    expect(list().getByRole('button', { name: 'Ta bort Mjölk' })).toBeTruthy()
  })

  it('keeps budget and the category form out of the way until asked for', async () => {
    expect(list().queryByPlaceholderText('Varunamn')).toBeNull()
    expect(list().queryByText(/Lägg till budget/)).toBeNull()
    await userEvent.click(list().getByRole('button', { name: 'Budget och statistik' }))
    expect(list().getByText(/Lägg till budget/)).toBeTruthy()
  })

  it('shows earlier lists behind their own button', async () => {
    const room = JSON.parse(localStorage.getItem('veckoplanen_cache_ABCD2345')!)
    room.savedLists = { '2026-W50': { items: [{ name: 'Ost', amount: '', isExtra: true }], meals: {}, savedAt: '2026-12-13T10:00:00.000Z' } }
    localStorage.setItem('veckoplanen_cache_ABCD2345', JSON.stringify(room))
    document.body.innerHTML = ''
    render(<App />)
    expect(list().queryByText(/Arkiverade listor/)).toBeNull()
    await userEvent.click(list().getByRole('button', { name: 'Tidigare listor' }))
    expect(list().getByText(/Arkiverade listor/)).toBeTruthy()
  })
})
