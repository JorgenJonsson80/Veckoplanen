import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RoomSetup from './RoomSetup'

const db = vi.hoisted(() => ({
  response: { data: [] as unknown[] | null, error: null as { message: string } | null },
}))

vi.mock('../lib/supabase', () => ({
  supabase: { from: () => ({ select: async () => db.response }) },
}))

const FAMILY_ROOM = { id: 'room-1', code: 'ABCD2345', created_by: 'user-1', name: 'Familjen' }

beforeEach(() => {
  db.response = { data: [], error: null }
})

describe('RoomSetup', () => {
  it('joins with a normalized valid room code', async () => {
    const onStart = vi.fn()
    render(<RoomSetup onStart={onStart} initialJoinCode={null} />)

    await userEvent.click(screen.getByText('Gå med i rum'))
    await userEvent.type(screen.getByPlaceholderText('t.ex. Erik'), 'Anna')
    await userEvent.type(screen.getByPlaceholderText('t.ex. ABCD2345'), 'abcd2345')
    await userEvent.click(screen.getByText('Gå med'))

    expect(onStart).toHaveBeenCalledWith({ name: 'Anna', roomCode: 'ABCD2345', mode: 'join' })
  })

  it('rejects room codes with characters outside the shared alphabet', async () => {
    const onStart = vi.fn()
    render(<RoomSetup onStart={onStart} initialJoinCode={null} />)

    await userEvent.click(screen.getByText('Gå med i rum'))
    await userEvent.type(screen.getByPlaceholderText('t.ex. Erik'), 'Anna')
    await userEvent.type(screen.getByPlaceholderText('t.ex. ABCD2345'), 'ABCI2345')
    await userEvent.click(screen.getByText('Gå med'))

    expect(onStart).not.toHaveBeenCalled()
    expect(screen.getByText('Rumskoden måste vara 8 tecken och bara innehålla giltiga tecken.')).toBeTruthy()
  })

  it('lists existing rooms on a new device instead of asking to create one', async () => {
    db.response = { data: [FAMILY_ROOM], error: null }
    const onStart = vi.fn()
    render(<RoomSetup onStart={onStart} initialJoinCode={null} userId="user-1" defaultName="Anna" isFirstTime />)

    await userEvent.click(await screen.findByText('Familjen'))
    await userEvent.click(screen.getByText('Öppna rum'))

    expect(onStart).toHaveBeenCalledWith({ name: 'Anna', roomCode: 'ABCD2345', roomName: 'Familjen', mode: 'create' })
  })

  it('shows the first-run guide when the account has no rooms', async () => {
    render(<RoomSetup onStart={vi.fn()} initialJoinCode={null} isFirstTime />)

    expect(await screen.findByText('Vad heter du?')).toBeTruthy()
  })

  it('offers a retry when the rooms cannot be fetched', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    db.response = { data: null, error: { message: 'nätverksfel' } }
    render(<RoomSetup onStart={vi.fn()} initialJoinCode={null} isFirstTime />)

    expect(await screen.findByText('Kunde inte hämta dina rum.')).toBeTruthy()
    db.response = { data: [FAMILY_ROOM], error: null }
    await userEvent.click(screen.getByText('Försök igen'))

    expect(await screen.findByText('Familjen')).toBeTruthy()
  })
})
