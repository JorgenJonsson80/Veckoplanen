import type { VercelRequest, VercelResponse } from './_types'
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

webpush.setVapidDetails(
  `mailto:${process.env.VAPID_EMAIL}`,
  // Same key the client subscribes with, so there's only one to configure
  process.env.VITE_VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!
)

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// Returns the current weekday in Swedish, in Swedish timezone
function todaySwedish(): string {
  return new Intl.DateTimeFormat('sv-SE', {
    weekday: 'long',
    timeZone: 'Europe/Stockholm',
  }).format(new Date())
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).end()
  }

  const today = todaySwedish()

  const PAGE_SIZE = 200
  const rooms: Array<{ code: string; state: { meals?: Record<string, string> } }> = []
  let offset = 0
  while (true) {
    const { data, error } = await supabase
      .from('veckoplanen_rooms')
      .select('code, state')
      .range(offset, offset + PAGE_SIZE - 1)
    if (error) {
      // Only the response carried the reason before, and nobody reads that
      console.error('Kunde inte hämta rummen:', error.code, error.message)
      return res.status(500).json({ error: error.message })
    }
    if (data?.length) rooms.push(...data)
    if (!data?.length || data.length < PAGE_SIZE) break
    offset += PAGE_SIZE
  }

  let sent = 0

  await Promise.all(
    rooms.map(async room => {
      const meal: string | undefined = room.state?.meals?.[today]
      if (!meal) return

      const { data: subs, error: subsError } = await supabase
        .from('veckoplanen_push_subscriptions')
        .select('subscription')
        .eq('room_code', room.code)
      if (subsError) console.error('Kunde inte hämta prenumerationerna:', subsError.code, subsError.message)

      if (!subs?.length) return

      const payload = JSON.stringify({
        title: '🍽 Vad är det till middag?',
        body: `Idag: ${meal}`,
        data: { url: '/' },
      })

      await Promise.allSettled(
        subs.map(({ subscription }) =>
          webpush
            .sendNotification(subscription, payload)
            .then(() => { sent++ })
            .catch(async (err: { statusCode?: number }) => {
              // Only 404/410 mean the subscription is gone. Anything else (outage,
              // rate limit, bad key) must not unsubscribe people.
              if (err.statusCode !== 404 && err.statusCode !== 410) {
                console.error('Push-fel:', err.statusCode, err)
                return
              }
              await supabase
                .from('veckoplanen_push_subscriptions')
                .delete()
                .eq('endpoint', subscription.endpoint)
            })
        )
      )
    })
  )

  return res.status(200).json({ today, sent })
}
