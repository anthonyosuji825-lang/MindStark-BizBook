import { db, saveRow, stamp, todayLagos } from './db';
import type { IsoDate, Member, ScheduleItem, ScheduleKind, Uuid } from './types';

export const KINDS: { key: ScheduleKind; label: string }[] = [
  { key: 'meeting', label: 'Meeting' },
  { key: 'delivery', label: 'Delivery' },
  { key: 'payment', label: 'Payment due' },
  { key: 'other', label: 'Other' },
];

/** The reminders a person can choose. Minutes before the start; 0 means when it starts. */
export const REMINDERS: { minutes: number; label: string }[] = [
  { minutes: 0, label: 'When it starts' },
  { minutes: 60, label: '1 hour before' },
  { minutes: 1440, label: '1 day before' },
  { minutes: 2880, label: '2 days before' },
];
export const DEFAULT_REMINDERS = [0, 1440];
const ALLOWED = new Set(REMINDERS.map((r) => r.minutes));

/** Owner and managers add and change items. Everyone else only looks. */
export const canSchedule = (role: Member['role']) => role === 'owner' || role === 'manager';

// ---- Lagos time (UTC+1, no daylight saving) ----

/** "2026-12-23" and "15:00" in Lagos become one moment in time. */
export function toStartsAt(date: IsoDate, time: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new Error('Pick a date.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Pick a time.');
  return new Date(`${date}T${time}:00+01:00`).toISOString();
}

export function lagosParts(iso: string): { date: IsoDate; time: string } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

export function clock(iso: string): string {
  return new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso)).toLowerCase();
}

const dayNumber = (d: IsoDate) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86_400_000);
export const daysBetween = (from: IsoDate, to: IsoDate) => dayNumber(to) - dayNumber(from);

// ---- Saving ----

export interface ScheduleInput { title: string; details?: string; kind: ScheduleKind; date: IsoDate; time: string; remind: number[] }

function clean(input: ScheduleInput) {
  const title = input.title.trim();
  if (title.length < 2) throw new Error('Give it a title.');
  const remind = [...new Set(input.remind)].filter((m) => ALLOWED.has(m)).sort((a, b) => a - b);
  return { title, details: input.details?.trim() || null, kind: input.kind, starts_at: toStartsAt(input.date, input.time), remind_before: remind };
}

export async function addScheduleItem(businessId: Uuid, me: Pick<Member, 'role'>, input: ScheduleInput): Promise<ScheduleItem> {
  if (!canSchedule(me.role)) throw new Error('Only the owner or a manager can add to the schedule.');
  const row = await stamp<ScheduleItem>(businessId, { ...clean(input), done: false });
  return db.transaction('rw', [db.schedule_items, db.outbox, db.meta], () => saveRow('schedule_items', row));
}

export async function changeScheduleItem(item: ScheduleItem, me: Pick<Member, 'role'>, input: ScheduleInput): Promise<ScheduleItem> {
  if (!canSchedule(me.role)) throw new Error('Only the owner or a manager can change the schedule.');
  return db.transaction('rw', [db.schedule_items, db.outbox, db.meta], () => saveRow('schedule_items', { ...item, ...clean(input) }));
}

export async function setScheduleDone(item: ScheduleItem, me: Pick<Member, 'role'>, done: boolean): Promise<void> {
  if (!canSchedule(me.role)) throw new Error('Only the owner or a manager can change the schedule.');
  await db.transaction('rw', [db.schedule_items, db.outbox, db.meta], () => saveRow('schedule_items', { ...item, done }));
}

/** Removing keeps the row but hides it everywhere, like the rest of the app. */
export async function removeScheduleItem(item: ScheduleItem, me: Pick<Member, 'role'>): Promise<void> {
  if (!canSchedule(me.role)) throw new Error('Only the owner or a manager can change the schedule.');
  await db.transaction('rw', [db.schedule_items, db.outbox, db.meta], () => saveRow('schedule_items', { ...item, deleted_at: new Date().toISOString() }));
}

// ---- Reading ----

export async function scheduleItems(businessId: Uuid): Promise<ScheduleItem[]> {
  return (await db.schedule_items.where('business_id').equals(businessId).toArray())
    .filter((i) => !i.deleted_at)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

export const itemsOn = (items: ScheduleItem[], date: IsoDate) => items.filter((i) => lagosParts(i.starts_at).date === date);

/** How many items fall on each day, for the dots on the calendar. */
export function dayCounts(items: ScheduleItem[]): Map<IsoDate, { open: number; total: number }> {
  const map = new Map<IsoDate, { open: number; total: number }>();
  for (const i of items) {
    const d = lagosParts(i.starts_at).date;
    const c = map.get(d) ?? { open: 0, total: 0 };
    c.total++;
    if (!i.done) c.open++;
    map.set(d, c);
  }
  return map;
}

/** Items still to do that start between now and the end of tomorrow, for the dashboard. */
export function comingUp(items: ScheduleItem[], now = new Date()): ScheduleItem[] {
  const today = todayLagos(now);
  const startOfToday = new Date(`${today}T00:00:00+01:00`).getTime();
  return items.filter((i) => !i.done && Date.parse(i.starts_at) >= startOfToday && daysBetween(today, lagosParts(i.starts_at).date) <= 1);
}

export function whenText(iso: string, now = new Date()): string {
  const { date } = lagosParts(iso);
  const diff = daysBetween(todayLagos(now), date);
  const day = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday'
    : new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));
  return `${day} at ${clock(iso)}`;
}

// ---- Reminders ----

/** Same wording as the phone alerts sent by supabase/functions/send-reminders. */
export function reminderMessage(item: Pick<ScheduleItem, 'title' | 'starts_at'>, minutes: number, now = new Date()): { title: string; body: string } {
  if (minutes === 0) return { title: item.title, body: `Starting now · ${clock(item.starts_at)}` };
  if (minutes === 60) return { title: item.title, body: `Starts in 1 hour · ${clock(item.starts_at)}` };
  const diff = daysBetween(todayLagos(now), lagosParts(item.starts_at).date);
  const when = diff <= 0 ? 'Today' : diff === 1 ? 'Tomorrow' : `In ${diff} days`;
  return { title: item.title, body: `${when} at ${clock(item.starts_at)}` };
}

export const REMINDER_WINDOW_MIN = 10;

/** Reminders whose time has come and that are at most 10 minutes late. Older ones are skipped, not sent stale. */
export function dueReminders(items: ScheduleItem[], now = new Date()): { item: ScheduleItem; minutes: number; key: string }[] {
  const out: { item: ScheduleItem; minutes: number; key: string }[] = [];
  for (const item of items) {
    if (item.done || item.deleted_at) continue;
    for (const minutes of item.remind_before) {
      const late = now.getTime() - (Date.parse(item.starts_at) - minutes * 60_000);
      if (late >= 0 && late <= REMINDER_WINDOW_MIN * 60_000) out.push({ item, minutes, key: `reminded:${item.id}:${minutes}:${item.starts_at}` });
    }
  }
  return out;
}
