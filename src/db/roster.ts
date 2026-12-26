// The shift roster: who works which shift on which day.
// The owner and managers build a week privately, then publish it. After that, a change goes live at once and the person is told.
// Nothing here is tied to pay, and clocking in never depends on the roster.
import { vocabFor } from '../lib/vocabulary';
import { db, saveRow, stamp } from './db';
import type { IsoDate, Member, RosterEntry, RosterWeek, ShiftType, Uuid } from './types';

export const canEditRoster = (me: Pick<Member, 'role'>) => me.role === 'owner' || me.role === 'manager';

// ---- Dates. Weeks start on Monday, in Lagos time. ----
const DAY = 86_400_000;
const num = (d: IsoDate) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY);
export const addDays = (d: IsoDate, n: number): IsoDate => new Date((num(d) + n) * DAY).toISOString().slice(0, 10);
/** The Monday of the week this date falls in. */
export const weekStartOf = (d: IsoDate): IsoDate => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
export const weekDays = (start: IsoDate): IsoDate[] => Array.from({ length: 7 }, (_, i) => addDays(start, i));

// ---- Shift times ----
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const hm = (t: string) => { const [h, m] = t.split(':').map(Number); return { h, m }; };
/** "8am", "2:30pm". */
export function timeText(t: string): string {
  const { h, m } = hm(t);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`;
}
export const rangeText = (start: string, end: string) => `${timeText(start)} to ${timeText(end)}`;
export const runsPastMidnight = (start: string, end: string) => end <= start;

/** What a cell says: the shift's name, "Off" or "Leave". */
export const entryLabel = (e: Pick<RosterEntry, 'kind' | 'type_name'>) => (e.kind === 'off' ? 'Off' : e.kind === 'leave' ? 'Leave' : e.type_name ?? 'Shift');
export const entryTimes = (e: Pick<RosterEntry, 'kind' | 'start_time' | 'end_time'>) => (e.kind === 'shift' && e.start_time && e.end_time ? rangeText(e.start_time, e.end_time) : '');

// ---- Shift types ----
export interface ShiftTypeInput { name: string; start: string; end: string }

function cleanType(input: ShiftTypeInput) {
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (name.length < 2) throw new Error('Give the shift a name.');
  if (name.length > 30) throw new Error('Keep the name under 30 letters.');
  if (!TIME.test(input.start) || !TIME.test(input.end)) throw new Error('Pick the start and end times.');
  if (input.start === input.end) throw new Error('The start and end times must be different.');
  return { name, start_time: input.start, end_time: input.end };
}

const editors = (me: Pick<Member, 'role'>) => { if (!canEditRoster(me)) throw new Error('Only the owner or a manager can change the roster.'); };
const SAVE = [db.shift_types, db.roster_weeks, db.roster_entries, db.outbox, db.meta];

export async function shiftTypes(businessId: Uuid): Promise<ShiftType[]> {
  return (await db.shift_types.where('business_id').equals(businessId).toArray()).filter((t) => !t.deleted_at)
    .sort((a, b) => a.position - b.position || a.start_time.localeCompare(b.start_time));
}

export async function addShiftType(businessId: Uuid, me: Pick<Member, 'role'>, input: ShiftTypeInput): Promise<ShiftType> {
  editors(me);
  const clean = cleanType(input);
  const existing = await shiftTypes(businessId);
  if (existing.some((t) => t.name.toLowerCase() === clean.name.toLowerCase())) throw new Error('You already have a shift with that name.');
  const row = await stamp<ShiftType>(businessId, { ...clean, position: existing.reduce((m, t) => Math.max(m, t.position), 0) + 1 });
  return db.transaction('rw', SAVE, () => saveRow('shift_types', row));
}

/** Changing a shift type changes new assignments only. Weeks already built keep what they said. */
export async function changeShiftType(t: ShiftType, me: Pick<Member, 'role'>, input: ShiftTypeInput): Promise<ShiftType> {
  editors(me);
  const clean = cleanType(input);
  const others = (await shiftTypes(t.business_id)).filter((x) => x.id !== t.id);
  if (others.some((x) => x.name.toLowerCase() === clean.name.toLowerCase())) throw new Error('You already have a shift with that name.');
  return db.transaction('rw', SAVE, () => saveRow('shift_types', { ...t, ...clean }));
}

export async function removeShiftType(t: ShiftType, me: Pick<Member, 'role'>): Promise<void> {
  editors(me);
  await db.transaction('rw', SAVE, () => saveRow('shift_types', { ...t, deleted_at: new Date().toISOString() }));
}

/** Sensible starting shifts for the kind of business. Nothing is added unless the owner or manager asks. */
export function suggestedShifts(businessType: string): ShiftTypeInput[] {
  const group = vocabFor(businessType).group;
  if (group === 'services') return [{ name: 'Full day', start: '08:00', end: '19:00' }, { name: 'Morning', start: '08:00', end: '13:00' }, { name: 'Afternoon', start: '13:00', end: '19:00' }];
  if (group === 'orders') return [{ name: 'Morning', start: '08:00', end: '14:00' }, { name: 'Afternoon', start: '14:00', end: '19:00' }, { name: 'Full day', start: '08:00', end: '19:00' }];
  return [{ name: 'Morning', start: '08:00', end: '14:00' }, { name: 'Evening', start: '14:00', end: '20:00' }, { name: 'Full day', start: '08:00', end: '20:00' }];
}

export async function addSuggestedShifts(businessId: Uuid, me: Pick<Member, 'role'>, businessType: string): Promise<number> {
  editors(me);
  const have = new Set((await shiftTypes(businessId)).map((t) => t.name.toLowerCase()));
  let n = 0;
  for (const s of suggestedShifts(businessType)) if (!have.has(s.name.toLowerCase())) { await addShiftType(businessId, me, s); n++; }
  return n;
}

// ---- The roster ----
const live = async (businessId: Uuid) => (await db.roster_entries.where('business_id').equals(businessId).toArray()).filter((e) => !e.deleted_at);

/** The one entry for a person on a day. If a double entry ever slipped in, the newest wins. */
const newest = (list: RosterEntry[]) => list.sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];

export async function weekEntries(businessId: Uuid, start: IsoDate): Promise<RosterEntry[]> {
  const end = addDays(start, 6);
  return (await live(businessId)).filter((e) => e.work_date >= start && e.work_date <= end);
}

export async function weekRecord(businessId: Uuid, start: IsoDate): Promise<RosterWeek | undefined> {
  return (await db.roster_weeks.where('business_id').equals(businessId).toArray()).filter((w) => !w.deleted_at && w.week_start === start)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
}
export const isPublished = (w: RosterWeek | undefined) => !!w?.published_at;

export type CellInput = { kind: 'shift'; typeId: Uuid } | { kind: 'off' } | { kind: 'leave'; note?: string } | { kind: 'clear' };

/** Set what one person does on one day. In a published week the change is live, so the person is told. */
export async function setCell(businessId: Uuid, me: Pick<Member, 'role' | 'user_id'>, userId: Uuid, date: IsoDate, cell: CellInput): Promise<RosterEntry | null> {
  editors(me);
  if (Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new Error('Pick a day.');
  const current = (await live(businessId)).filter((e) => e.user_id === userId && e.work_date === date);
  const existing = newest([...current]);
  if (cell.kind === 'clear') {
    if (!existing) return null;
    await db.transaction('rw', SAVE, async () => { for (const e of current) await saveRow('roster_entries', { ...e, deleted_at: new Date().toISOString(), updated_by: me.user_id }); });
    return null;
  }
  let fields: Pick<RosterEntry, 'kind' | 'type_name' | 'start_time' | 'end_time' | 'note'>;
  if (cell.kind === 'shift') {
    const type = (await shiftTypes(businessId)).find((t) => t.id === cell.typeId);
    if (!type) throw new Error('That shift is no longer there.');
    fields = { kind: 'shift', type_name: type.name, start_time: type.start_time, end_time: type.end_time, note: null };
  } else if (cell.kind === 'leave') {
    const note = cell.note?.trim() || null;
    if (note && note.length > 100) throw new Error('Keep the note under 100 letters.');
    fields = { kind: 'leave', type_name: null, start_time: null, end_time: null, note };
  } else fields = { kind: 'off', type_name: null, start_time: null, end_time: null, note: null };

  if (existing && existing.kind === fields.kind && existing.type_name === fields.type_name && existing.start_time === fields.start_time
      && existing.end_time === fields.end_time && existing.note === fields.note) return existing;
  return db.transaction('rw', SAVE, async () => {
    for (const e of current.filter((x) => x.id !== existing?.id)) await saveRow('roster_entries', { ...e, deleted_at: new Date().toISOString(), updated_by: me.user_id });
    if (existing) return saveRow('roster_entries', { ...existing, ...fields, updated_by: me.user_id });
    const row = await stamp<RosterEntry>(businessId, { user_id: userId, work_date: date, ...fields, updated_by: me.user_id, created_by: me.user_id });
    return saveRow('roster_entries', row);
  });
}

/**
 * Put last week's pattern into a week that has not been published. Only empty days are filled; nothing already set is overwritten.
 * The copy keeps each shift's own times, so it matches last week exactly.
 */
export async function copyWeek(businessId: Uuid, me: Pick<Member, 'role' | 'user_id'>, from: IsoDate, to: IsoDate): Promise<number> {
  editors(me);
  if (isPublished(await weekRecord(businessId, to))) throw new Error('This week is already published. Change days one at a time.');
  const source = await weekEntries(businessId, from);
  const target = await weekEntries(businessId, to);
  const taken = new Set(target.map((e) => `${e.user_id}|${e.work_date}`));
  const gap = num(to) - num(from);
  const members = new Set((await db.members.where('business_id').equals(businessId).toArray()).filter((m) => !m.deleted_at).map((m) => m.user_id));
  let n = 0;
  await db.transaction('rw', SAVE, async () => {
    for (const e of source) {
      const date = addDays(e.work_date, gap);
      if (taken.has(`${e.user_id}|${date}`) || !members.has(e.user_id)) continue;
      const row = await stamp<RosterEntry>(businessId, { user_id: e.user_id, work_date: date, kind: e.kind, type_name: e.type_name, start_time: e.start_time, end_time: e.end_time, note: e.kind === 'leave' ? null : e.note, updated_by: me.user_id, created_by: me.user_id });
      await saveRow('roster_entries', row);
      n++;
    }
  });
  return n;
}

/**
 * Publish a week. Staff can now see it, and each person with shifts is told.
 * Every entry is saved again so that people's phones pick it up, because they could not see it before.
 */
export async function publishWeek(businessId: Uuid, me: Pick<Member, 'role' | 'user_id'>, start: IsoDate, now = new Date()): Promise<number> {
  editors(me);
  const entries = await weekEntries(businessId, start);
  if (entries.length === 0) throw new Error('Add some shifts first.');
  const record = await weekRecord(businessId, start);
  if (isPublished(record)) throw new Error('This week is already published.');
  await db.transaction('rw', SAVE, async () => {
    const week = record ?? await stamp<RosterWeek>(businessId, { week_start: start, published_at: null, published_by: null });
    await saveRow('roster_weeks', { ...week, published_at: now.toISOString(), published_by: me.user_id });
    for (const e of entries) await saveRow('roster_entries', { ...e, updated_by: null });
  });
  return entries.length;
}

/** A person's own days from `from` on, in published weeks only. */
export async function myShifts(businessId: Uuid, userId: Uuid, from: IsoDate, days = 14): Promise<RosterEntry[]> {
  const to = addDays(from, days - 1);
  const published = new Set((await db.roster_weeks.where('business_id').equals(businessId).toArray()).filter((w) => !w.deleted_at && w.published_at).map((w) => w.week_start));
  return (await live(businessId))
    .filter((e) => e.user_id === userId && e.work_date >= from && e.work_date <= to && published.has(weekStartOf(e.work_date)))
    .sort((a, b) => a.work_date.localeCompare(b.work_date));
}

/** Who works on a day, grouped by shift, from published weeks. */
export async function whoWorks(businessId: Uuid, date: IsoDate): Promise<RosterEntry[]> {
  const week = await weekRecord(businessId, weekStartOf(date));
  if (!isPublished(week)) return [];
  return (await live(businessId)).filter((e) => e.work_date === date && e.kind === 'shift').sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? ''));
}

/** "Morning, 8am to 2pm" for a person's entry today, or null when they have no shift. */
export async function shiftToday(businessId: Uuid, userId: Uuid, today: IsoDate): Promise<string | null> {
  const [mine] = await myShifts(businessId, userId, today, 1);
  return mine?.kind === 'shift' ? `${entryLabel(mine)}, ${entryTimes(mine)}` : null;
}
