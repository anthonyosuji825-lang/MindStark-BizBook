// Sends phone alerts for schedule items whose reminder time has arrived.
// Runs every minute (see supabase/functions/README.md). Uses the service role, so it must never be called from the app.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const WINDOW_MIN = 10;             // a reminder more than this late is skipped, not sent stale
const LOOKAHEAD_MIN = 2880 + 5;    // the longest reminder is 2 days before

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:support@example.com', Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);

const time = (d: Date) => new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', hour: 'numeric', minute: '2-digit', hour12: true }).format(d).toLowerCase();
const day = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(d);

// Keep this wording the same as reminderMessage() in src/db/schedule.ts.
function message(title: string, startsAt: Date, minutes: number, now: Date) {
  if (minutes === 0) return { title, body: `Starting now · ${time(startsAt)}` };
  if (minutes === 60) return { title, body: `Starts in 1 hour · ${time(startsAt)}` };
  const dayDiff = Math.round((Date.parse(day(startsAt)) - Date.parse(day(now))) / 86_400_000);
  const when = dayDiff <= 0 ? 'Today' : dayDiff === 1 ? 'Tomorrow' : `In ${dayDiff} days`;
  return { title, body: `${when} at ${time(startsAt)}` };
}

Deno.serve(async (req) => {
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) return new Response('Not allowed', { status: 401 });

  const now = new Date();
  const horizon = new Date(now.getTime() + LOOKAHEAD_MIN * 60_000).toISOString();
  const earliest = new Date(now.getTime() - WINDOW_MIN * 60_000).toISOString();
  const { data: items, error } = await db.from('schedule_items')
    .select('id,business_id,title,starts_at,remind_before')
    .is('deleted_at', null).eq('done', false).gte('starts_at', earliest).lte('starts_at', horizon);
  if (error) return new Response(error.message, { status: 500 });

  let sent = 0;
  for (const item of items ?? []) {
    const startsAt = new Date(item.starts_at);
    for (const minutes of item.remind_before as number[]) {
      const fireAt = startsAt.getTime() - minutes * 60_000;
      const late = now.getTime() - fireAt;
      if (late < 0 || late > WINDOW_MIN * 60_000) continue;

      // Claim it first. If another run already did, this insert finds the row and we skip.
      const { data: claimed } = await db.from('reminders_sent')
        .upsert({ item_id: item.id, minutes_before: minutes }, { onConflict: 'item_id,minutes_before', ignoreDuplicates: true }).select();
      if (!claimed?.length) continue;

      const { data: members } = await db.from('members').select('user_id').eq('business_id', item.business_id).is('deleted_at', null);
      const users = (members ?? []).map((m) => m.user_id);
      if (!users.length) continue;
      const { data: subs } = await db.from('push_subscriptions').select('id,endpoint,p256dh,auth').in('user_id', users);

      const payload = JSON.stringify({ ...message(item.title, startsAt, minutes, now), tag: `sched-${item.id}-${minutes}`, url: '/?go=schedule' });
      await Promise.all((subs ?? []).map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600 });
          sent++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('id', s.id);   // the phone unsubscribed
          else console.error('push failed', status);
        }
      }));
    }
  }
  return new Response(JSON.stringify({ sent }), { headers: { 'content-type': 'application/json' } });
});
