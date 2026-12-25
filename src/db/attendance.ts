// Attendance: when each person clocked in and out. The first clock-in of the day is when the shop opened.
// Everyone clocks themselves in and out. Only the owner and managers can correct a time, and they must say why.
// A correction keeps the original times, so nothing changes quietly.
import { db, saveRow, stamp } from './db';
import { lagosParts, toStartsAt } from './schedule';
import type { Attendance, IsoDate, Member, Uuid } from './types';

type Who = Pick<Member, 'role' | 'user_id'>;
const FIVE_MIN = 5 * 60_000;
export const canCorrect = (me: Pick<Member, 'role'>) => me.role === 'owner' || me.role === 'manager';

/** 'in' is at work now, 'done' has clocked out, 'missing' never clocked out and the day is over. */
export type ShiftState = 'in' | 'done' | 'missing';
export const stateOf = (a: Pick<Attendance, 'clock_in_at' | 'clock_out_at'>, now = new Date()): ShiftState =>
  a.clock_out_at ? 'done' : lagosParts(a.clock_in_at).date === lagosParts(now.toISOString()).date ? 'in' : 'missing';

/** Minutes worked. A shift with no clock-out counts to now only while it is still today; after that it has no honest length. */
export function minutesWorked(a: Pick<Attendance, 'clock_in_at' | 'clock_out_at'>, now = new Date()): number {
  const st = stateOf(a, now);
  if (st === 'missing') return 0;
  const end = a.clock_out_at ? Date.parse(a.clock_out_at) : now.getTime();
  return Math.max(0, Math.round((end - Date.parse(a.clock_in_at)) / 60_000));
}

/** The phone clock looked wrong: it said the person clocked in later than the moment the entry reached the server. */
export const clockAhead = (a: Pick<Attendance, 'clock_in_at' | 'synced_at'>) =>
  !!a.synced_at && Date.parse(a.clock_in_at) > Date.parse(a.synced_at) + FIVE_MIN;

const live = async (businessId: Uuid) => (await db.attendance.where('business_id').equals(businessId).toArray()).filter((a) => !a.deleted_at);

export async function openShift(businessId: Uuid, userId: Uuid, now = new Date()): Promise<Attendance | undefined> {
  return (await live(businessId)).find((a) => a.user_id === userId && !a.clock_out_at && stateOf(a, now) === 'in');
}

export async function clockIn(businessId: Uuid, me: Pick<Member, 'user_id'>, now = new Date()): Promise<Attendance> {
  if (await openShift(businessId, me.user_id, now)) throw new Error('You are already clocked in.');
  const at = now.toISOString();
  const row = await stamp<Attendance>(businessId, { user_id: me.user_id, clock_in_at: at, clock_out_at: null, orig_in_at: null, orig_out_at: null, correction_note: null, corrected_by: null, created_by: me.user_id });
  return db.transaction('rw', [db.attendance, db.outbox, db.meta], () => saveRow('attendance', row));
}

export async function clockOut(businessId: Uuid, me: Pick<Member, 'user_id'>, now = new Date()): Promise<Attendance> {
  const open = await openShift(businessId, me.user_id, now);
  if (!open) throw new Error('You are not clocked in.');
  return db.transaction('rw', [db.attendance, db.outbox, db.meta], () => saveRow('attendance', { ...open, clock_out_at: now.toISOString() }));
}

export interface ShiftInput {
  date: IsoDate;
  inTime: string;
  /** Leave both empty when the person is still in, or never clocked out. */
  outDate?: IsoDate;
  outTime?: string;
  reason: string;
}

function checkTimes(input: ShiftInput, now: Date) {
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Error('Say why you are changing this.');
  const inAt = toStartsAt(input.date, input.inTime);
  if (inAt > new Date(now.getTime() + FIVE_MIN).toISOString()) throw new Error('That time has not happened yet.');
  let outAt: string | null = null;
  if (input.outDate && input.outTime) {
    outAt = toStartsAt(input.outDate, input.outTime);
    if (outAt <= inAt) throw new Error('The clock-out must be after the clock-in.');
    if (outAt > new Date(now.getTime() + FIVE_MIN).toISOString()) throw new Error('That time has not happened yet.');
  }
  return { reason, inAt, outAt };
}

/** Correct a time. The first correction remembers the original times. */
export async function correctShift(a: Attendance, me: Who, input: ShiftInput, now = new Date()): Promise<Attendance> {
  if (!canCorrect(me)) throw new Error('Only the owner or a manager can correct times.');
  const { reason, inAt, outAt } = checkTimes(input, now);
  return db.transaction('rw', [db.attendance, db.outbox, db.meta], () => saveRow('attendance', {
    ...a, clock_in_at: inAt, clock_out_at: outAt,
    orig_in_at: a.orig_in_at ?? a.clock_in_at, orig_out_at: a.orig_in_at ? a.orig_out_at : a.clock_out_at,
    correction_note: reason, corrected_by: me.user_id,
  }));
}

/** Add a day someone worked but forgot to clock. It is marked as a correction. */
export async function addMissedShift(businessId: Uuid, me: Who, userId: Uuid, input: ShiftInput, now = new Date()): Promise<Attendance> {
  if (!canCorrect(me)) throw new Error('Only the owner or a manager can add a missed day.');
  const { reason, inAt, outAt } = checkTimes(input, now);
  const row = await stamp<Attendance>(businessId, { user_id: userId, clock_in_at: inAt, clock_out_at: outAt, orig_in_at: inAt, orig_out_at: outAt, correction_note: reason, corrected_by: me.user_id, created_by: me.user_id });
  return db.transaction('rw', [db.attendance, db.outbox, db.meta], () => saveRow('attendance', row));
}

/** Removing hides the entry but keeps the row and the reason. */
export async function removeShift(a: Attendance, me: Who, reason: string): Promise<void> {
  if (!canCorrect(me)) throw new Error('Only the owner or a manager can remove an entry.');
  if (reason.trim().length < 3) throw new Error('Say why you are removing this.');
  await db.transaction('rw', [db.attendance, db.outbox, db.meta], () => saveRow('attendance', {
    ...a, orig_in_at: a.orig_in_at ?? a.clock_in_at, orig_out_at: a.orig_in_at ? a.orig_out_at : a.clock_out_at,
    correction_note: reason.trim(), corrected_by: me.user_id, deleted_at: new Date().toISOString(),
  }));
}

export interface ShiftView extends Attendance { name: string; role: Member['role'] | null; state: ShiftState; minutes: number; ahead: boolean }

async function people(businessId: Uuid) {
  return new Map((await db.members.where('business_id').equals(businessId).toArray()).map((m) => [m.user_id, m]));
}

/** Shifts that began on the given Lagos days, newest first. Pass a user id to see one person only. */
export async function shiftsBetween(businessId: Uuid, from: IsoDate, to: IsoDate, userId?: Uuid, now = new Date()): Promise<ShiftView[]> {
  const who = await people(businessId);
  return (await live(businessId))
    .filter((a) => { const d = lagosParts(a.clock_in_at).date; return d >= from && d <= to && (!userId || a.user_id === userId); })
    .sort((a, b) => b.clock_in_at.localeCompare(a.clock_in_at))
    .map((a) => ({ ...a, name: who.get(a.user_id)?.display_name || 'Team member', role: who.get(a.user_id)?.role ?? null, state: stateOf(a, now), minutes: minutesWorked(a, now), ahead: clockAhead(a) }));
}

/** When the shop opened: the earliest clock-in of the day, and who it was. */
export async function openingOn(businessId: Uuid, date: IsoDate): Promise<{ at: string; userId: Uuid; name: string } | null> {
  const first = (await shiftsBetween(businessId, date, date)).sort((a, b) => a.clock_in_at.localeCompare(b.clock_in_at))[0];
  return first ? { at: first.clock_in_at, userId: first.user_id, name: first.name } : null;
}

/** Who is at work right now. */
export async function whoIsIn(businessId: Uuid, now = new Date()): Promise<ShiftView[]> {
  const today = lagosParts(now.toISOString()).date;
  return (await shiftsBetween(businessId, today, today, undefined, now)).filter((s) => s.state === 'in').sort((a, b) => a.clock_in_at.localeCompare(b.clock_in_at));
}

export interface PersonTotal { userId: Uuid; name: string; days: number; minutes: number; missing: number }

/** Days worked and hours for each person, from a list of shifts. */
export function totalsByPerson(shifts: ShiftView[]): PersonTotal[] {
  const map = new Map<Uuid, PersonTotal & { dates: Set<string> }>();
  for (const s of shifts) {
    const t = map.get(s.user_id) ?? { userId: s.user_id, name: s.name, days: 0, minutes: 0, missing: 0, dates: new Set<string>() };
    t.minutes += s.minutes;
    if (s.state === 'missing') t.missing += 1;
    t.dates.add(lagosParts(s.clock_in_at).date);
    map.set(s.user_id, t);
  }
  return [...map.values()].map(({ dates, ...t }) => ({ ...t, days: dates.size })).sort((a, b) => b.minutes - a.minutes);
}

export const clockTime = (iso: string) => new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso)).toLowerCase();

/** "7 hrs 30 min", "45 min". */
export function hoursText(minutes: number): string {
  if (minutes < 1) return '0 min';
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} ${h === 1 ? 'hr' : 'hrs'}` : `${h} ${h === 1 ? 'hr' : 'hrs'} ${m} min`;
}
