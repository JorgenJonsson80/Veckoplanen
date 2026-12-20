import { beforeEach, describe, it, expect, vi } from 'vitest'
import type { VercelRequest, VercelResponse } from '../api/_types'

const mocks = vi.hoisted(() => ({
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn(),
  deleted: [] as string[],
}))

vi.mock('web-push', () => ({ default: { setVapidDetails: mocks.setVapidDetails, sendNotification: mocks.sendNotification } }))

vi.mock('@supabase/supabase-js', () => {
  const days = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag']
  const room = { code: 'ABCD2345', state: { meals: Object.fromEntries(days.map(day => [day, 'Tacos'])) } }
  return {
    createClient: () => ({
      from: (table: string) => ({
        select: () => ({
          range: async () => ({ data: table === 'veckoplanen_rooms' ? [room] : [], error: null }),
          eq: async () => ({ data: [{ subscription: { endpoint: 'https://push.example/1' } }] }),
        }),
        delete: () => ({ eq: async (_col: string, endpoint: string) => { mocks.deleted.push(endpoint) } }),
      }),
    }),
  }
})

vi.stubEnv('CRON_SECRET', 'hemlig')
vi.stubEnv('VAPID_EMAIL', 'test@example.com')
vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'publik')
vi.stubEnv('VAPID_PRIVATE_KEY', 'privat')

const { default: handler } = await import('../api/notify-dinner')

async function run(authorization: string) {
  const result: { status?: number; body?: unknown } = {}
  const res = {
    status(code: number) { result.status = code; return res },
    json(body: unknown) { result.body = body; return res },
    end() { return res },
  }
  await handler({ headers: { authorization } } as VercelRequest, res as unknown as VercelResponse)
  return result
}

describe('notify-dinner', () => {
  beforeEach(() => {
    mocks.sendNotification.mockReset()
    mocks.deleted = []
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('signs with the same public key as the client', () => {
    expect(mocks.setVapidDetails).toHaveBeenCalledWith('mailto:test@example.com', 'publik', 'privat')
  })

  it('rejects calls without the cron secret', async () => {
    expect((await run('Bearer fel')).status).toBe(401)
    expect(mocks.sendNotification).not.toHaveBeenCalled()
  })

  it("sends today's dinner to subscribers", async () => {
    mocks.sendNotification.mockResolvedValue({})
    expect(await run('Bearer hemlig')).toMatchObject({ status: 200, body: { sent: 1 } })
    expect(mocks.sendNotification.mock.calls[0][1]).toContain('Idag: Tacos')
  })

  it.each([
    { statusCode: 410, deleted: ['https://push.example/1'] },
    { statusCode: 503, deleted: [] },
    { statusCode: 403, deleted: [] },
  ])('handles push error $statusCode', async ({ statusCode, deleted }) => {
    mocks.sendNotification.mockRejectedValue({ statusCode })
    expect((await run('Bearer hemlig')).status).toBe(200)
    expect(mocks.deleted).toEqual(deleted)
  })
})
