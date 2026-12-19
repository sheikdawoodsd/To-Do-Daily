# Background notifications (Web Push)

Reminders, task times and task alarms are sent by the server at the exact time, so they arrive even when the app is closed.

Flow: the app syncs its upcoming events to `/api/push-sync` -> a 1-minute scheduler calls `/api/push-tick` -> the server sends a Web Push -> `sw.js` shows the notification.

## One-time setup
1. Vercel env vars (already set): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`. Never commit these.
2. Vercel -> Storage -> Create Database -> Upstash Redis (free) -> connect to this project (adds `KV_REST_API_URL` / `KV_REST_API_TOKEN`). Redeploy afterwards.
3. cron-job.org: new job, URL `https://to-do-daily-lyart.vercel.app/api/push-tick`, every 1 minute, header `Authorization: Bearer <CRON_SECRET>`.
4. iPhone: open the Home Screen app (iOS 16.4+), allow notifications when asked.

## Limits
- Events are synced when the app is opened or changed; the horizon is 75 days (alarms: 14 days daily, 8 weeks weekly).
- A failed push is not retried. Tests: `e2e17` (client), `push_test` (server).

# Cloud accounts (Supabase)
Each email is a real Supabase Auth account (password hashed by Supabase). The person's data is one row in `public.user_data` (row-level security: a signed-in user can only read/write/delete their own row). The URL and publishable key in `cloud.js` are public by design.

Sign-up goes through the Supabase Edge Function `signup` (creates an already-confirmed account, 8 requests/min per IP), so the dashboard "Confirm email" setting does not matter.

Behaviour: data is cached on the phone and synced to the server after every change; opening the app on another device pulls the newest data; logging out saves first, then removes the data from that phone. Google sign-in accounts stay on-device only (not yet cloud-synced).
