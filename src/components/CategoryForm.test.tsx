import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CategoryForm from './CategoryForm'

describe('CategoryForm', () => {
  it('renders input and add button', () => {
    render(<CategoryForm onSave={vi.fn()} />)
    expect(screen.getByPlaceholderText('t.ex. Bakning')).toBeTruthy()
    expect(screen.getByText('Lägg till')).toBeTruthy()
  })

  it('does not call onSave when input is empty', async () => {
    const onSave = vi.fn()
    render(<CategoryForm onSave={onSave} />)
    await userEvent.click(screen.getByText('Lägg till'))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('calls onSave with correct category when form is submitted', async () => {
    const onSave = vi.fn()
    render(<CategoryForm onSave={onSave} />)
    await userEvent.type(screen.getByPlaceholderText('t.ex. Bakning'), 'Frukt')
    await userEvent.click(screen.getByText('Lägg till'))
    expect(onSave).toHaveBeenCalledOnce()
    const arg = onSave.mock.calls[0][0]
    expect(arg.name).toBe('Frukt')
    expect(arg.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(arg.emoji).toBeTruthy()
    expect(arg.shelfLife).toBe(30)
  })

  it('clears the input after adding', async () => {
    render(<CategoryForm onSave={vi.fn()} />)
    const input = screen.getByPlaceholderText('t.ex. Bakning')
    await userEvent.type(input, 'Frukt')
    await userEvent.click(screen.getByText('Lägg till'))
    expect((input as HTMLInputElement).value).toBe('')
  })

  it('submits on Enter key', async () => {
    const onSave = vi.fn()
    render(<CategoryForm onSave={onSave} />)
    await userEvent.type(screen.getByPlaceholderText('t.ex. Bakning'), 'Grönt{Enter}')
    expect(onSave).toHaveBeenCalledOnce()
    expect(onSave.mock.calls[0][0].name).toBe('Grönt')
  })

  it('selecting an emoji updates the category emoji', async () => {
    const onSave = vi.fn()
    render(<CategoryForm onSave={onSave} />)
    await userEvent.click(screen.getByTitle('🥕'))
    await userEvent.type(screen.getByPlaceholderText('t.ex. Bakning'), 'Rotsaker')
    await userEvent.click(screen.getByText('Lägg till'))
    expect(onSave.mock.calls[0][0].emoji).toBe('🥕')
  })
})
