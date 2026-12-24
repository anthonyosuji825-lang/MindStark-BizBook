// Sends phone alerts. Runs every minute (see supabase/functions/README.md). Uses the service role, so it must never be called from the app.
//   1. Reminders for schedule items whose reminder time has arrived.
//   2. New notes, to the owner or manager they were sent to.
//   3. Replies to a note and "done", back to the person who wrote it.
//   4. Cancelled sales, to the owner.
// Each person can switch each kind off (alert_prefs). Nothing is sent twice (reminders_sent, alerts_sent).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const WINDOW_MIN = 10;             // a reminder more than this late is skipped, not sent stale
const LOOKAHEAD_MIN = 2880 + 5;    // the longest reminder is 2 days before
const RECENT_MIN = 30;             // look for new notes and sales that arrived in this many minutes

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:support@example.com', Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);

type Kind = 'schedule' | 'notes' | 'replies' | 'cancelled';
type Payload = { title: string; body: string; tag: string; url: string };

const time = (d: Date) => new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', hour: 'numeric', minute: '2-digit', hour12: true }).format(d).toLowerCase();
const day = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(d);
const naira = (kobo: number) => `₦${Math.round(Math.abs(kobo) / 100).toLocaleString('en-NG')}`;
const short = (s: string, n = 110) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

// Keep this wording the same as reminderMessage() in src/db/schedule.ts.
function reminderText(title: string, startsAt: Date, minutes: number, now: Date) {
  if (minutes === 0) return { title, body: `Starting now · ${time(startsAt)}` };
  if (minutes === 60) return { title, body: `Starts in 1 hour · ${time(startsAt)}` };
  const dayDiff = Math.round((Date.parse(day(startsAt)) - Date.parse(day(now))) / 86_400_000);
  const when = dayDiff <= 0 ? 'Today' : dayDiff === 1 ? 'Tomorrow' : `In ${dayDiff} days`;
  return { title, body: `${when} at ${time(startsAt)}` };
}

/** Records that this alert was handled. True only the first time, so two runs never both send it. */
async function claim(kind: string, ref: string): Promise<boolean> {
  const { data } = await db.from('alerts_sent').upsert({ kind, ref }, { onConflict: 'kind,ref', ignoreDuplicates: true }).select();
  return !!data?.length;
}

/** Sends to these people's phones, skipping anyone who turned this kind off. */
async function push(userIds: string[], kind: Kind, payload: Payload): Promise<number> {
  const ids = [...new Set(userIds)];
  if (!ids.length) return 0;
  const { data: prefs } = await db.from('alert_prefs').select('*').in('user_id', ids);
  const off = new Set((prefs ?? []).filter((p) => p[kind] === false).map((p) => p.user_id as string));
  const want = ids.filter((u) => !off.has(u));
  if (!want.length) return 0;
  const { data: subs } = await db.from('push_subscriptions').select('id,endpoint,p256dh,auth').in('user_id', want);
  let sent = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600 });
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('id', s.id);   // the phone unsubscribed
      else console.error('push failed', status);
    }
  }));
  return sent;
}

type Member = { business_id: string; user_id: string; role: string; display_name: string | null };
async function members(businessIds: string[]): Promise<Member[]> {
  if (!businessIds.length) return [];
  const { data } = await db.from('members').select('business_id,user_id,role,display_name').in('business_id', businessIds).is('deleted_at', null);
  return (data ?? []) as Member[];
}
const nameOf = (ms: Member[], business: string, user: string | null) => ms.find((m) => m.business_id === business && m.user_id === user)?.display_name?.split(' ')[0] || 'Someone';

const KIND_LABEL: Record<string, string> = { restock: 'Restock request', customer: 'Customer asked', problem: 'Problem', general: 'Note' };

async function reminders(now: Date): Promise<number> {
  const { data: items, error } = await db.from('schedule_items')
    .select('id,business_id,title,starts_at,remind_before')
    .is('deleted_at', null).eq('done', false)
    .gte('starts_at', new Date(now.getTime() - WINDOW_MIN * 60_000).toISOString())
    .lte('starts_at', new Date(now.getTime() + LOOKAHEAD_MIN * 60_000).toISOString());
  if (error) throw new Error(`schedule: ${error.message}`);
  let sent = 0;
  for (const item of items ?? []) {
    const startsAt = new Date(item.starts_at);
    for (const minutes of item.remind_before as number[]) {
      const late = now.getTime() - (startsAt.getTime() - minutes * 60_000);
      if (late < 0 || late > WINDOW_MIN * 60_000) continue;
      const { data: claimed } = await db.from('reminders_sent')
        .upsert({ item_id: item.id, minutes_before: minutes }, { onConflict: 'item_id,minutes_before', ignoreDuplicates: true }).select();
      if (!claimed?.length) continue;
      const users = (await members([item.business_id])).map((m) => m.user_id);
      sent += await push(users, 'schedule', { ...reminderText(item.title, startsAt, minutes, now), tag: `sched-${item.id}-${minutes}`, url: '/?go=schedule' });
    }
  }
  return sent;
}

async function noteAlerts(): Promise<number> {
  let sent = 0;
  // Server time, not the phone's clock, so a note written offline and synced late still alerts once.
  const { data: notes, error } = await db.from('notes').select('id,business_id,body,kind,to_owner,to_manager,created_by').is('deleted_at', null).gte('synced_at', ago(RECENT_MIN));
  if (error) throw new Error(`notes: ${error.message}`);
  const { data: events, error: e2 } = await db.from('note_events').select('id,business_id,note_id,action,body,created_by').in('action', ['reply', 'done']).gte('synced_at', ago(RECENT_MIN));
  if (e2) throw new Error(`note_events: ${e2.message}`);
  const ms = await members([...new Set([...(notes ?? []), ...(events ?? [])].map((r) => r.business_id))]);

  for (const n of notes ?? []) {
    if (!(await claim('note', n.id))) continue;
    const to = ms.filter((m) => m.business_id === n.business_id && m.user_id !== n.created_by
      && ((n.to_owner && m.role === 'owner') || (n.to_manager && m.role === 'manager'))).map((m) => m.user_id);
    sent += await push(to, 'notes', { title: `${nameOf(ms, n.business_id, n.created_by)} · ${KIND_LABEL[n.kind] ?? 'Note'}`, body: short(n.body), tag: `note-${n.id}`, url: '/?go=notes' });
  }

  const ids = [...new Set((events ?? []).map((e) => e.note_id))];
  const { data: parents } = ids.length ? await db.from('notes').select('id,created_by').in('id', ids) : { data: [] };
  const writer = new Map((parents ?? []).map((p) => [p.id as string, p.created_by as string]));
  for (const e of events ?? []) {
    const to = writer.get(e.note_id);
    if (!to || to === e.created_by || !(await claim('note_event', e.id))) continue;
    const who = nameOf(ms, e.business_id, e.created_by);
    const text = e.action === 'reply' ? { title: `Reply from ${who}`, body: short(e.body ?? '') } : { title: 'Your note was marked done', body: `${who} dealt with it` };
    sent += await push([to], 'replies', { ...text, tag: `note-${e.note_id}`, url: '/?go=notes' });
  }
  return sent;
}

async function cancelAlerts(): Promise<number> {
  let sent = 0;
  const { data: sales, error } = await db.from('sales').select('id,business_id,total_kobo,note,created_by').not('reverses_id', 'is', null).gte('synced_at', ago(RECENT_MIN));
  if (error) throw new Error(`sales: ${error.message}`);
  const ms = await members([...new Set((sales ?? []).map((s) => s.business_id))]);
  for (const s of sales ?? []) {
    if (!(await claim('cancel', s.id))) continue;
    const to = ms.filter((m) => m.business_id === s.business_id && m.role === 'owner' && m.user_id !== s.created_by).map((m) => m.user_id);
    sent += await push(to, 'cancelled', {
      title: `Sale cancelled · ${naira(s.total_kobo)}`,
      body: short(`${s.note || 'No reason given'} · by ${nameOf(ms, s.business_id, s.created_by)}`),
      tag: `cancel-${s.id}`, url: '/?go=salearchive',
    });
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) return new Response('Not allowed', { status: 401 });
  const now = new Date();
  const result: Record<string, number | string> = {};
  // One kind failing must not stop the others.
  for (const [name, run] of [['reminders', () => reminders(now)], ['notes', noteAlerts], ['cancelled', cancelAlerts]] as const) {
    try { result[name] = await run(); } catch (e) { result[name] = `error: ${(e as Error).message}`; console.error(name, e); }
  }
  await db.from('alerts_sent').delete().lt('sent_at', ago(60 * 24 * 14));   // tidy up
  const failed = Object.values(result).some((v) => typeof v === 'string');
  return new Response(JSON.stringify(result), { status: failed ? 500 : 200, headers: { 'content-type': 'application/json' } });
});
