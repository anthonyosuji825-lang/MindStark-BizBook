// Occurrences: things that happen in the shop that are not a sale or an expense (a power cut, a fault, a theft).
// Everyone on the team can log one and everyone can read the log. Entries are never erased, only hidden.
import { db, stamp, saveRow } from './db';
import { lagosParts, toStartsAt } from './schedule';
import type { IsoDate, Member, Occurrence, OccurrenceKind, Uuid } from './types';

export const OCCURRENCE_KINDS: { key: OccurrenceKind; label: string; lasts: boolean; ongoingLabel: string }[] = [
  { key: 'power', label: 'Power outage', lasts: true, ongoingLabel: 'Power is back' },
  { key: 'water', label: 'Water outage', lasts: true, ongoingLabel: 'Water is back' },
  { key: 'equipment', label: 'Equipment fault', lasts: true, ongoingLabel: 'It is fixed' },
  { key: 'security', label: 'Theft or security', lasts: false, ongoingLabel: '' },
  { key: 'customer', label: 'Customer issue', lasts: false, ongoingLabel: '' },
  { key: 'other', label: 'Other', lasts: false, ongoingLabel: '' },
];
export const kindOf = (k: OccurrenceKind) => OCCURRENCE_KINDS.find((x) => x.key === k)!;

export interface OccurrenceInput {
  kind: OccurrenceKind;
  note?: string;
  date: IsoDate;
  time: string;
  /** For things that last: still going on, or ended at endDate and endTime. */
  ongoing: boolean;
  endDate?: IsoDate;
  endTime?: string;
}

/** The owner and managers can change anything. Everyone else can change what they logged themselves. */
export const canChange = (me: Pick<Member, 'role' | 'user_id'>, o: Pick<Occurrence, 'created_by'>) =>
  me.role === 'owner' || me.role === 'manager' || o.created_by === me.user_id;

function clean(input: OccurrenceInput, now = new Date()) {
  const kind = kindOf(input.kind);
  const started = toStartsAt(input.date, input.time);
  if (started > new Date(now.getTime() + 5 * 60_000).toISOString()) throw new Error('That time has not happened yet.');
  let ended: string | null = null;
  if (kind.lasts && !input.ongoing) {
    if (!input.endDate || !input.endTime) throw new Error('Say when it ended, or choose "Still going on".');
    ended = toStartsAt(input.endDate, input.endTime);
    if (ended < started) throw new Error('It cannot end before it started.');
    if (ended > new Date(now.getTime() + 5 * 60_000).toISOString()) throw new Error('The end time has not happened yet.');
  }
  const note = input.note?.trim().slice(0, 500) || null;
  return { kind: input.kind, note, started_at: started, ended_at: ended };
}

export async function addOccurrence(businessId: Uuid, me: Pick<Member, 'user_id'>, input: OccurrenceInput, now = new Date()): Promise<Occurrence> {
  const row = await stamp<Occurrence>(businessId, { ...clean(input, now), created_by: me.user_id });
  return db.transaction('rw', [db.occurrences, db.outbox, db.meta], () => saveRow('occurrences', row));
}

export async function changeOccurrence(o: Occurrence, me: Pick<Member, 'role' | 'user_id'>, input: OccurrenceInput, now = new Date()): Promise<Occurrence> {
  if (!canChange(me, o)) throw new Error('Only the owner, a manager, or the person who logged this can change it.');
  return db.transaction('rw', [db.occurrences, db.outbox, db.meta], () => saveRow('occurrences', { ...o, ...clean(input, now) }));
}

/** "Power is back": closes an outage that was still going on. */
export async function endOccurrence(o: Occurrence, me: Pick<Member, 'role' | 'user_id'>, at = new Date()): Promise<Occurrence> {
  if (!canChange(me, o)) throw new Error('Only the owner, a manager, or the person who logged this can change it.');
  const ended = at.toISOString() < o.started_at ? o.started_at : at.toISOString();
  return db.transaction('rw', [db.occurrences, db.outbox, db.meta], () => saveRow('occurrences', { ...o, ended_at: ended }));
}

/** Removing keeps the row but hides it everywhere, like the rest of the app. */
export async function removeOccurrence(o: Occurrence, me: Pick<Member, 'role' | 'user_id'>): Promise<void> {
  if (!canChange(me, o)) throw new Error('Only the owner, a manager, or the person who logged this can remove it.');
  await db.transaction('rw', [db.occurrences, db.outbox, db.meta], () => saveRow('occurrences', { ...o, deleted_at: new Date().toISOString() }));
}

export const isOngoing = (o: Pick<Occurrence, 'kind' | 'ended_at'>) => kindOf(o.kind).lasts && !o.ended_at;

export interface OccurrenceView extends Occurrence { by: string }

/** Newest first, with the name of whoever logged each one. */
export async function listOccurrences(businessId: Uuid): Promise<OccurrenceView[]> {
  const rows = (await db.occurrences.where('business_id').equals(businessId).toArray()).filter((o) => !o.deleted_at);
  const people = new Map((await db.members.where('business_id').equals(businessId).toArray()).map((m) => [m.user_id, m.display_name || 'Team member']));
  return rows
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
    .map((o) => ({ ...o, by: o.created_by ? people.get(o.created_by) ?? 'Someone' : 'Someone' }));
}

/** Everything that was happening at any time on the given days (Lagos dates, both ends included). */
export async function occurrencesBetween(businessId: Uuid, from: IsoDate, to: IsoDate, now = new Date()): Promise<Occurrence[]> {
  const lo = toStartsAt(from, '00:00');
  const hi = new Date(Date.parse(toStartsAt(to, '00:00')) + 86_400_000).toISOString();
  return (await db.occurrences.where('business_id').equals(businessId).toArray())
    .filter((o) => !o.deleted_at && o.started_at < hi && (o.ended_at ?? (isOngoing(o) ? now.toISOString() : o.started_at)) >= lo)
    .sort((a, b) => a.started_at.localeCompare(b.started_at));
}

// ---- Wording ----

/** "45 min", "2 hrs 30 min", "1 day 3 hrs". */
export function lasted(startIso: string, endIso: string): string {
  const mins = Math.max(0, Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60_000));
  if (mins < 1) return 'under a minute';
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60), rest = mins % 60;
  if (hours < 24) return rest ? `${hours} ${hours === 1 ? 'hr' : 'hrs'} ${rest} min` : `${hours} ${hours === 1 ? 'hr' : 'hrs'}`;
  const days = Math.floor(hours / 24), h = hours % 24;
  return h ? `${days} ${days === 1 ? 'day' : 'days'} ${h} ${h === 1 ? 'hr' : 'hrs'}` : `${days} ${days === 1 ? 'day' : 'days'}`;
}

const clock = (iso: string) => new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso)).toLowerCase();

/** One line for a summary: "Power outage, 9:00 am to 11:30 am (2 hrs 30 min)". */
export function occurrenceLine(o: Occurrence, now = new Date()): string {
  const k = kindOf(o.kind).label;
  if (!kindOf(o.kind).lasts) return `${k}, ${clock(o.started_at)}${o.note ? `: ${o.note}` : ''}`;
  if (!o.ended_at) return `${k}, since ${clock(o.started_at)}, still going on (${lasted(o.started_at, now.toISOString())} so far)`;
  const sameDay = lagosParts(o.started_at).date === lagosParts(o.ended_at).date;
  return `${k}, ${clock(o.started_at)} to ${clock(o.ended_at)}${sameDay ? '' : ' the next day'} (${lasted(o.started_at, o.ended_at)})`;
}

/** Counts by kind for a period, with how long the lasting kinds were down, clipped to the period itself. */
export function occurrenceTotals(rows: Occurrence[], from: IsoDate, to: IsoDate, now = new Date()): { kind: OccurrenceKind; count: number; minutes: number }[] {
  const lo = Date.parse(toStartsAt(from, '00:00'));
  const hi = Date.parse(toStartsAt(to, '00:00')) + 86_400_000;
  return OCCURRENCE_KINDS.map((k) => {
    const mine = rows.filter((o) => o.kind === k.key);
    const minutes = k.lasts
      ? mine.reduce((sum, o) => {
          const a = Math.max(lo, Date.parse(o.started_at));
          const b = Math.min(hi, o.ended_at ? Date.parse(o.ended_at) : now.getTime());
          return sum + Math.max(0, Math.round((b - a) / 60_000));
        }, 0)
      : 0;
    return { kind: k.key, count: mine.length, minutes };
  }).filter((t) => t.count > 0);
}

export const hoursText = (minutes: number) => lasted('1970-01-01T00:00:00Z', new Date(minutes * 60_000).toISOString());

/** Lines for the WhatsApp text of a day. */
export function occurrenceLines(rows: Occurrence[], now = new Date()): string[] {
  if (rows.length === 0) return [];
  return ['', 'What happened today:', ...rows.slice(0, 10).map((o) => `- ${occurrenceLine(o, now)}`), ...(rows.length > 10 ? [`...and ${rows.length - 10} more`] : [])];
}

/** Lines for the WhatsApp text of a month. */
export function occurrenceTotalLines(rows: Occurrence[], from: IsoDate, to: IsoDate, now = new Date()): string[] {
  const totals = occurrenceTotals(rows, from, to, now);
  if (totals.length === 0) return [];
  return ['', 'Occurrences:', ...totals.map((t) => `- ${kindOf(t.kind).label}: ${t.count}${t.minutes ? `, ${hoursText(t.minutes)} in total` : ''}`)];
}
