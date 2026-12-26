// Sends phone alerts. Runs every minute (see supabase/functions/README.md). Uses the service role, so it must never be called from the app.
//   1. Reminders for schedule items whose reminder time has arrived.
//   2. New notes, to the owner or manager they were sent to.
//   3. Replies to a note and "done", back to the person who wrote it.
//   4. Cancelled sales, to the owner.
//   5. End of day: today's sales, to the owner, at 8pm Lagos time.
//   6. Low stock: items that fell to their reorder level, to the owner and anyone who may restock, at 8am Lagos time.
// Each person can switch each kind off (alert_prefs). Nothing is sent twice (reminders_sent, alerts_sent).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const WINDOW_MIN = 10;             // a reminder more than this late is skipped, not sent stale
const LOOKAHEAD_MIN = 2880 + 5;    // the longest reminder is 2 days before
const RECENT_MIN = 30;             // look for new notes and sales that arrived in this many minutes

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:support@example.com', Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);

type Kind = 'schedule' | 'notes' | 'replies' | 'cancelled' | 'daily' | 'lowstock' | 'occurrences' | 'attendance' | 'policy' | 'rules' | 'roster' | 'cash' | 'stockcount' | 'supplier' | 'quietdebts' | 'pickups';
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
      // urgency high: otherwise Android holds the alert back while the phone is idle, until the app is opened.
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ ...payload, kind }), { TTL: 3600, urgency: 'high' });
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('id', s.id);   // the phone unsubscribed
      else console.error('push failed', status);
    }
  }));
  return sent;
}

type Member = { business_id: string; user_id: string; role: string; display_name: string | null; permissions: Record<string, boolean> | null };
async function members(businessIds: string[]): Promise<Member[]> {
  if (!businessIds.length) return [];
  const { data } = await db.from('members').select('business_id,user_id,role,display_name,permissions').in('business_id', businessIds).is('deleted_at', null);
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

const OCCURRENCE_TITLE: Record<string, string> = {
  power: 'Power outage', water: 'Water outage', equipment: 'Equipment fault', security: 'Theft or security issue', customer: 'Customer issue', other: 'Something happened',
};

/** A new entry in the occurrences log goes to the owner and managers, except whoever logged it. */
async function occurrenceAlerts(): Promise<number> {
  let sent = 0;
  const { data: rows, error } = await db.from('occurrences').select('id,business_id,kind,note,started_at,created_by').is('deleted_at', null).gte('synced_at', ago(RECENT_MIN));
  if (error) throw new Error(`occurrences: ${error.message}`);
  const ms = await members([...new Set((rows ?? []).map((o) => o.business_id))]);
  for (const o of rows ?? []) {
    if (!(await claim('occurrence', o.id))) continue;
    const to = ms.filter((m) => m.business_id === o.business_id && (m.role === 'owner' || m.role === 'manager') && m.user_id !== o.created_by).map((m) => m.user_id);
    sent += await push(to, 'occurrences', {
      title: OCCURRENCE_TITLE[o.kind] ?? 'New occurrence',
      body: short(`${o.note || 'Open BizBook for details'} · logged by ${nameOf(ms, o.business_id, o.created_by)}`),
      tag: `occurrence-${o.id}`, url: '/?go=notes',
    });
  }
  return sent;
}

/** The first clock-in of a day means the shop has opened. The owner hears about it, unless the owner opened it. */
async function openingAlerts(): Promise<number> {
  let sent = 0;
  const { data: rows, error } = await db.from('attendance').select('business_id,clock_in_at').is('deleted_at', null).gte('synced_at', ago(RECENT_MIN));
  if (error) throw new Error(`attendance: ${error.message}`);
  const days = new Map<string, { business: string; date: string }>();
  for (const r of rows ?? []) { const date = day(new Date(r.clock_in_at)); days.set(`${r.business_id}:${date}`, { business: r.business_id, date }); }
  const ms = await members([...new Set([...days.values()].map((d) => d.business))]);
  for (const { business, date } of days.values()) {
    const start = new Date(`${date}T00:00:00+01:00`);
    const { data: first } = await db.from('attendance').select('user_id,clock_in_at').eq('business_id', business).is('deleted_at', null)
      .gte('clock_in_at', start.toISOString()).lt('clock_in_at', new Date(start.getTime() + 86_400_000).toISOString()).order('clock_in_at').limit(1);
    const opener = first?.[0];
    if (!opener || opener.clock_in_at < ago(RECENT_MIN * 4)) continue;      // an old entry that was only edited
    if (!(await claim('open', `${business}:${date}`))) continue;
    const to = ms.filter((m) => m.business_id === business && m.role === 'owner' && m.user_id !== opener.user_id).map((m) => m.user_id);
    sent += await push(to, 'attendance', {
      title: 'Shop opened',
      body: `${nameOf(ms, business, opener.user_id)} clocked in at ${time(new Date(opener.clock_in_at))}`,
      tag: `open-${business}-${date}`, url: '/?go=attendance',
    });
  }
  return sent;
}

const POLICY_VERB: Record<string, string> = { add: 'add a rule', edit: 'change a rule', remove: 'remove a rule' };
const POLICY_DONE: Record<string, string> = { add: 'added', edit: 'changed', remove: 'removed' };

/** Rule changes. The owner hears about a proposal; the manager hears the decision; the team hears that a rule changed. */
async function policyAlerts(): Promise<number> {
  let sent = 0;
  const { data: rows, error } = await db.from('policy_changes')
    .select('id,business_id,action,status,title,audience,proposed_by,decided_by,decision_note').is('deleted_at', null).gte('synced_at', ago(RECENT_MIN));
  if (error) throw new Error(`policy_changes: ${error.message}`);
  const ms = await members([...new Set((rows ?? []).map((c) => c.business_id))]);
  for (const c of rows ?? []) {
    const mine = ms.filter((m) => m.business_id === c.business_id);
    const url = '/?go=policy';
    if (c.status === 'pending') {
      if (!(await claim('policy-pending', c.id))) continue;
      const to = mine.filter((m) => m.role === 'owner' && m.user_id !== c.proposed_by).map((m) => m.user_id);
      sent += await push(to, 'policy', {
        title: 'Rule change to approve',
        body: short(`${nameOf(ms, c.business_id, c.proposed_by)} wants to ${POLICY_VERB[c.action] ?? 'change a rule'}: ${c.title}`),
        tag: `policy-${c.id}`, url,
      });
    } else if (c.status === 'approved' || c.status === 'rejected') {
      if (c.proposed_by !== c.decided_by && await claim(`policy-${c.status}`, c.id)) {
        sent += await push([c.proposed_by], 'policy', {
          title: c.status === 'approved' ? 'Your rule change was approved' : 'Your rule change was turned down',
          body: short(c.status === 'approved' ? c.title : `${c.title}${c.decision_note ? ` · ${c.decision_note}` : ''}`),
          tag: `policy-${c.id}`, url,
        });
      }
      if (c.status === 'approved' && await claim('policy-team', c.id)) {
        const everyone = mine.filter((m) => (c.audience !== 'managers' || m.role !== 'staff') && m.role !== 'owner' && m.user_id !== c.proposed_by && m.user_id !== c.decided_by);
        sent += await push(everyone.map((m) => m.user_id), 'rules', {
          title: 'Business rules updated',
          body: short(`A rule was ${POLICY_DONE[c.action] ?? 'changed'}: ${c.title}`),
          tag: `rules-${c.id}`, url,
        });
      }
    }
  }
  return sent;
}

const dayLabel = (d: string) => new Intl.DateTimeFormat('en-NG', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${d}T00:00:00Z`));
const weekdayOf = (d: string) => new Intl.DateTimeFormat('en-NG', { timeZone: 'UTC', weekday: 'short' }).format(new Date(`${d}T00:00:00Z`)).replace(',', '');
const shortDate = (d: string) => new Intl.DateTimeFormat('en-NG', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${d}T00:00:00Z`));
const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** The Monday of the week a date is in. */
const mondayOf = (d: string) => addDay(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
const hhmm = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`; };

type RosterRow = { id: string; business_id: string; user_id: string; work_date: string; kind: string; type_name: string | null; start_time: string | null; end_time: string | null; note: string | null; updated_by: string | null; updated_at: string; deleted_at: string | null };

/** The weeks that have been published, so a draft is never announced. */
async function publishedWeeks(businessIds: string[]): Promise<Set<string>> {
  if (!businessIds.length) return new Set();
  const { data } = await db.from('roster_weeks').select('business_id,week_start').in('business_id', businessIds).not('published_at', 'is', null).is('deleted_at', null);
  return new Set((data ?? []).map((w) => `${w.business_id}:${w.week_start}`));
}

/** Roster alerts: a week was published, a live shift changed, and an evening reminder before a shift. */
async function rosterAlerts(now: Date): Promise<number> {
  let sent = 0;

  // 1. A week was just published: tell each person with shifts what they work.
  const { data: weeks, error: wErr } = await db.from('roster_weeks').select('id,business_id,week_start,published_at').not('published_at', 'is', null).is('deleted_at', null).gte('published_at', ago(RECENT_MIN));
  if (wErr) throw new Error(`roster_weeks: ${wErr.message}`);
  for (const w of weeks ?? []) {
    if (!(await claim('roster-week', `${w.id}:${w.published_at}`))) continue;
    const { data: es } = await db.from('roster_entries').select('user_id,work_date,kind,type_name').eq('business_id', w.business_id).is('deleted_at', null).eq('kind', 'shift')
      .gte('work_date', w.week_start).lte('work_date', addDay(w.week_start, 6)).order('work_date');
    const byUser = new Map<string, string[]>();
    for (const e of es ?? []) byUser.set(e.user_id, [...(byUser.get(e.user_id) ?? []), weekdayOf(e.work_date)]);
    for (const [user, list] of byUser) {
      sent += await push([user], 'roster', {
        title: 'Your shifts are ready',
        body: short(`Week of ${shortDate(w.week_start)}: ${list.length} ${list.length === 1 ? 'shift' : 'shifts'} (${list.join(', ')})`),
        tag: `roster-week-${w.id}`, url: '/?go=roster',
      });
    }
  }

  // 2. A shift in a published week was changed by someone else.
  const { data: changed, error: cErr } = await db.from('roster_entries')
    .select('id,business_id,user_id,work_date,kind,type_name,start_time,end_time,note,updated_by,updated_at,deleted_at').not('updated_by', 'is', null).gte('synced_at', ago(RECENT_MIN));
  if (cErr) throw new Error(`roster_entries: ${cErr.message}`);
  const today = day(now);
  const live = await publishedWeeks([...new Set((changed ?? []).map((e) => e.business_id))]);
  for (const e of (changed ?? []) as RosterRow[]) {
    if (e.updated_by === e.user_id || e.work_date < today || !live.has(`${e.business_id}:${mondayOf(e.work_date)}`)) continue;
    if (!(await claim('roster-change', `${e.id}:${e.updated_at}`))) continue;
    const when = dayLabel(e.work_date);
    const body = e.deleted_at ? `You are no longer on the roster for ${when}`
      : e.kind === 'shift' ? `${when}: ${e.type_name} ${hhmm(e.start_time!)} to ${hhmm(e.end_time!)}`
      : e.kind === 'leave' ? `You are marked on leave for ${when}` : `You are off on ${when}`;
    sent += await push([e.user_id], 'roster', { title: 'Your shift was changed', body, tag: `roster-${e.id}`, url: '/?go=roster' });
  }

  // 3. At 6pm, remind everyone who works tomorrow.
  const { hour, minute } = lagosClock(now);
  if (hour === 18 && minute < WINDOW_MIN) {
    const tomorrow = addDay(today, 1);
    const { data: next } = await db.from('roster_entries').select('id,business_id,user_id,type_name,start_time,end_time').eq('work_date', tomorrow).eq('kind', 'shift').is('deleted_at', null);
    const ok = await publishedWeeks([...new Set((next ?? []).map((e) => e.business_id))]);
    for (const e of next ?? []) {
      if (!ok.has(`${e.business_id}:${mondayOf(tomorrow)}`) || !(await claim('roster-eve', `${e.id}:${tomorrow}`))) continue;
      sent += await push([e.user_id], 'roster', { title: `Tomorrow: ${e.type_name}`, body: `You work ${hhmm(e.start_time!)} to ${hhmm(e.end_time!)}`, tag: `roster-eve-${e.id}`, url: '/?go=roster' });
    }
  }
  return sent;
}

/** A cash count that does not balance. The owner is told, unless the owner did the count. */
async function cashAlerts(): Promise<number> {
  let sent = 0;
  const { data: rows, error } = await db.from('cash_counts').select('id,business_id,counted_by,counted_kobo,gap_kobo,count_date').neq('gap_kobo', 0).gte('synced_at', ago(RECENT_MIN));
  if (error) throw new Error(`cash_counts: ${error.message}`);
  const ms = await members([...new Set((rows ?? []).map((r) => r.business_id))]);
  for (const r of rows ?? []) {
    if (!(await claim('cash', r.id))) continue;
    const to = ms.filter((m) => m.business_id === r.business_id && m.role === 'owner' && m.user_id !== r.counted_by).map((m) => m.user_id);
    const gap = Number(r.gap_kobo);
    sent += await push(to, 'cash', {
      title: gap < 0 ? `Cash is short by ${naira(-gap)}` : `Cash has ${naira(gap)} extra`,
      body: `${nameOf(ms, r.business_id, r.counted_by)} counted ${naira(Number(r.counted_kobo))} for ${r.count_date}. Open the summary to see why.`,
      tag: `cash-${r.id}`, url: '/?go=summary',
    });
  }
  return sent;
}

/** Mondays at 8am Lagos: customers who owe money and have not paid for 30 days or more. Owner only, and only when there is someone. */
async function quietDebtAlerts(now: Date): Promise<number> {
  const { hour, minute } = lagosClock(now);
  const weekday = new Date(now.getTime() + 3_600_000).getUTCDay();
  if (weekday !== 1 || hour !== 8 || minute >= WINDOW_MIN) return 0;
  const today = day(now);
  const { data, error } = await db.rpc('alert_quiet_debts', { p_day: today, p_quiet_days: 30 });
  if (error) throw new Error(`quiet debts: ${error.message}`);
  const rows = (data ?? []) as { business_id: string; name: string; balance: number; quiet_days: number }[];
  const businesses = [...new Set(rows.map((r) => r.business_id))];
  const ms = await members(businesses);
  let sent = 0;
  for (const b of businesses) {
    if (!(await claim('quietdebts', `${b}:${today}`))) continue;
    const mine = rows.filter((r) => r.business_id === b).sort((x, y) => Number(y.balance) - Number(x.balance));
    const total = mine.reduce((s, r) => s + Number(r.balance), 0);
    const to = ms.filter((m) => m.business_id === b && m.role === 'owner').map((m) => m.user_id);
    sent += await push(to, 'quietdebts', {
      title: mine.length === 1 ? '1 customer has gone quiet' : `${mine.length} customers have gone quiet`,
      body: short(`${naira(total)} unpaid for 30+ days. Biggest: ${mine[0].name}, ${naira(Number(mine[0].balance))}`),
      tag: `quietdebts-${b}-${today}`, url: '/?go=debts',
    });
  }
  return sent;
}

/** Money owed to suppliers: two days before it is due, on the day, and when it is late (first day, then every 7 days). Runs at 8am Lagos. */
async function supplierAlerts(now: Date): Promise<number> {
  const { hour, minute } = lagosClock(now);
  if (hour !== 8 || minute >= WINDOW_MIN) return 0;
  const today = day(now);
  const soon = day(new Date(now.getTime() + 2 * 86_400_000));
  const oldest = day(new Date(now.getTime() - 365 * 86_400_000));
  const { data: debts, error } = await db.from('supplier_debts')
    .select('id,business_id,supplier,amount_kobo,due_on')
    .is('reverses_id', null).is('deleted_at', null).not('due_on', 'is', null).gte('due_on', oldest).lte('due_on', soon);
  if (error) throw new Error(`supplier_debts: ${error.message}`);
  if (!debts?.length) return 0;
  const ids = debts.map((d) => d.id);
  const [{ data: pays, error: e2 }, { data: undone, error: e3 }] = await Promise.all([
    db.from('supplier_payments').select('debt_id,amount_kobo').in('debt_id', ids).is('deleted_at', null),
    db.from('supplier_debts').select('reverses_id').in('reverses_id', ids).is('deleted_at', null),
  ]);
  if (e2) throw new Error(`supplier_payments: ${e2.message}`);
  if (e3) throw new Error(`supplier_debts: ${e3.message}`);
  const cancelled = new Set((undone ?? []).map((r) => r.reverses_id));
  const paid = new Map<string, number>();
  for (const p of pays ?? []) paid.set(p.debt_id, (paid.get(p.debt_id) ?? 0) + Number(p.amount_kobo));
  const ms = await members([...new Set(debts.map((d) => d.business_id))]);
  let sent = 0;
  for (const d of debts) {
    const left = Number(d.amount_kobo) - (paid.get(d.id) ?? 0);
    if (cancelled.has(d.id) || left <= 0) continue;
    const late = Math.round((Date.parse(today) - Date.parse(d.due_on)) / 86_400_000);
    const stage = late < 0 ? (late === -2 ? 'soon' : '') : late === 0 ? 'today' : late === 1 || late % 7 === 0 ? `late${late}` : '';
    if (!stage || !(await claim('supplier', `${d.id}:${stage}`))) continue;
    const when = late < 0 ? 'is due in 2 days' : late === 0 ? 'is due today' : `is ${late} ${late === 1 ? 'day' : 'days'} late`;
    const to = ms.filter((m) => m.business_id === d.business_id && (m.role === 'owner' || m.role === 'manager')).map((m) => m.user_id);
    sent += await push(to, 'supplier', {
      title: late > 0 ? 'Supplier payment is late' : 'Supplier payment due',
      body: short(`${naira(left)} to ${d.supplier} ${when}`),
      tag: `supplier-${d.id}-${stage}`, url: '/?go=suppliers',
    });
  }
  return sent;
}

/** A stock count that does not match. The owner and managers are told, except the person who counted or already settled it. */
async function stockCountAlerts(): Promise<number> {
  let sent = 0;
  const { data: rows, error } = await db.from('stock_counts').select('id,business_id,counted_by,reviewed_by,status,counted_items,differ_items,loss_kobo').gt('differ_items', 0).is('deleted_at', null).gte('synced_at', ago(RECENT_MIN));
  if (error) throw new Error(`stock_counts: ${error.message}`);
  const ms = await members([...new Set((rows ?? []).map((r) => r.business_id))]);
  for (const r of rows ?? []) {
    if (!(await claim('stockcount', r.id))) continue;
    const to = ms.filter((m) => m.business_id === r.business_id && (m.role === 'owner' || m.role === 'manager') && m.user_id !== r.counted_by && m.user_id !== r.reviewed_by).map((m) => m.user_id);
    const loss = Number(r.loss_kobo);
    sent += await push(to, 'stockcount', {
      title: r.status === 'pending' ? 'Stock count to review' : 'Stock count: some items differ',
      body: short(`${nameOf(ms, r.business_id, r.counted_by)} counted ${r.counted_items} items, ${r.differ_items} differ${loss > 0 ? `, ${naira(loss)} missing` : ''}`),
      tag: `stockcount-${r.id}`, url: '/?go=stockcount',
    });
  }
  return sent;
}

/** Lagos is UTC+1 all year, so this is the hour and minute on a Lagos clock. */
const lagosClock = (d: Date) => { const l = new Date(d.getTime() + 3_600_000); return { hour: l.getUTCHours(), minute: l.getUTCMinutes() }; };

async function endOfDay(now: Date): Promise<number> {
  const { hour, minute } = lagosClock(now);
  if (hour !== 20 || minute >= WINDOW_MIN) return 0;
  const today = day(now);
  const { data, error } = await db.rpc('alert_day_sales', { p_day: today });
  if (error) throw new Error(`day sales: ${error.message}`);
  const rows = ((data ?? []) as { business_id: string; sales_count: number; sales_total: number }[]).filter((r) => Number(r.sales_count) > 0);
  const ms = await members(rows.map((r) => r.business_id));
  let sent = 0;
  for (const r of rows) {
    if (!(await claim('daily', `${r.business_id}:${today}`))) continue;
    const owners = ms.filter((m) => m.business_id === r.business_id && m.role === 'owner').map((m) => m.user_id);
    const n = Number(r.sales_count);
    sent += await push(owners, 'daily', { title: `Today: ${naira(Number(r.sales_total))} sold`, body: `${n} ${n === 1 ? 'sale' : 'sales'} recorded today. Open BizBook for the full summary.`, tag: `daily-${today}`, url: '/?go=summary' });
  }
  return sent;
}

async function lowStock(now: Date): Promise<number> {
  const { hour, minute } = lagosClock(now);
  if (hour !== 8 || minute >= WINDOW_MIN) return 0;
  const { data, error } = await db.rpc('alert_low_stock');
  if (error) throw new Error(`low stock: ${error.message}`);
  const low = (data ?? []) as { business_id: string; item_id: string; name: string; unit: string; on_hand: number; reorder_level: number }[];
  // An item is alerted once when it runs low. Once it is restocked it is forgotten, so it can alert again next time.
  const { data: already } = await db.from('alerts_sent').select('ref').eq('kind', 'lowstock');
  const known = new Set((already ?? []).map((a) => a.ref as string));
  const lowIds = new Set(low.map((l) => l.item_id));
  const recovered = [...known].filter((id) => !lowIds.has(id));
  if (recovered.length) await db.from('alerts_sent').delete().eq('kind', 'lowstock').in('ref', recovered);

  const fresh = low.filter((l) => !known.has(l.item_id));
  const businesses = [...new Set(fresh.map((l) => l.business_id))];
  const ms = await members(businesses);
  let sent = 0;
  for (const b of businesses) {
    const items = fresh.filter((l) => l.business_id === b);
    const claimed: typeof items = [];
    for (const it of items) if (await claim('lowstock', it.item_id)) claimed.push(it);
    if (!claimed.length) continue;
    // Owners, plus managers and staff who are allowed to restock.
    const to = ms.filter((m) => m.business_id === b && (m.role === 'owner' || (m.permissions?.stock ?? m.role === 'manager'))).map((m) => m.user_id);
    const out = claimed.filter((c) => Number(c.on_hand) <= 0).length;
    const first = claimed[0];
    const title = claimed.length === 1 ? (Number(first.on_hand) <= 0 ? `${first.name} is finished` : `${first.name} is running low`) : `${claimed.length} items are running low`;
    const body = claimed.length === 1
      ? (Number(first.on_hand) <= 0 ? 'None left. Time to restock.' : `${Number(first.on_hand)} ${first.unit} left.`)
      : short(`${claimed.slice(0, 3).map((c) => c.name).join(', ')}${claimed.length > 3 ? ` and ${claimed.length - 3} more` : ''}${out ? ` · ${out} finished` : ''}`);
    sent += await push(to, 'lowstock', { title, body, tag: `lowstock-${b}-${day(now)}`, url: '/?go=restock' });
  }
  return sent;
}

// What each kind of business calls the work it hands back. Keep in step with jobWordsFor() in src/lib/vocabulary.ts.
const JOB_WORD = (type: string): [string, string] => (type === 'hair_salon' ? ['booking', 'bookings'] : type === 'laundry' || type === 'tailor' ? ['pickup', 'pickups'] : ['job', 'jobs']);

/** Each morning: work due for collection today, or already late. Everyone on the team hears, so whoever is at the counter can act. */
async function pickups(now: Date): Promise<number> {
  const { hour, minute } = lagosClock(now);
  if (hour !== 8 || minute >= WINDOW_MIN) return 0;
  const today = day(now);
  const { data, error } = await db.rpc('alert_pickups', { p_day: today });
  if (error) throw new Error(`pickups: ${error.message}`);
  const rows = (data ?? []) as { business_id: string; business_type: string; due_today: number; overdue: number; names: string[] | null }[];
  const ms = await members(rows.map((r) => r.business_id));
  let sent = 0;
  for (const r of rows) {
    if (!(await claim('pickups', `${r.business_id}:${today}`))) continue;
    const [one, many] = JOB_WORD(r.business_type);
    const due = Number(r.due_today);
    const late = Number(r.overdue);
    const title = due && late ? `${due} due today, ${late} overdue` : due ? `${due} ${due === 1 ? one : many} due today` : `${late} ${late === 1 ? one : many} overdue`;
    const names = r.names ?? [];
    const more = due + late - names.length;
    const who = names.length ? `${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}. ` : '';
    const to = ms.filter((m) => m.business_id === r.business_id).map((m) => m.user_id);
    sent += await push(to, 'pickups', { title, body: short(`${who}Open BizBook to message the customers.`), tag: `pickups-${r.business_id}-${today}`, url: '/?go=jobs' });
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) return new Response('Not allowed', { status: 401 });
  const now = new Date();
  const result: Record<string, number | string> = {};
  // One kind failing must not stop the others.
  for (const [name, run] of [['reminders', () => reminders(now)], ['notes', noteAlerts], ['cancelled', cancelAlerts], ['occurrences', occurrenceAlerts], ['opening', openingAlerts], ['policy', policyAlerts], ['roster', () => rosterAlerts(now)], ['cash', cashAlerts], ['stockcount', stockCountAlerts], ['supplier', () => supplierAlerts(now)], ['quietdebts', () => quietDebtAlerts(now)], ['daily', () => endOfDay(now)], ['lowstock', () => lowStock(now)], ['pickups', () => pickups(now)]] as const) {
    try { result[name] = await run(); } catch (e) { result[name] = `error: ${(e as Error).message}`; console.error(name, e); }
  }
  await db.from('alerts_sent').delete().lt('sent_at', ago(60 * 24 * 14));   // tidy up
  const failed = Object.values(result).some((v) => typeof v === 'string');
  return new Response(JSON.stringify(result), { status: failed ? 500 : 200, headers: { 'content-type': 'application/json' } });
});
