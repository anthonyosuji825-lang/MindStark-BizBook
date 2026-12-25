import { db, saveRow, stamp } from './db';
import type { Business, Member, Note, NoteEvent, NoteKind, NoteRules, Uuid } from './types';

export const MIN_NOTE = 3;

export const KINDS: { key: NoteKind; label: string; hint: string }[] = [
  { key: 'restock', label: 'Restock request', hint: 'Running out' },
  { key: 'customer', label: 'Customer asked', hint: 'A customer wish' },
  { key: 'problem', label: 'Problem', hint: 'Went wrong' },
  { key: 'general', label: 'General', hint: 'Anything else' },
];

export const DEFAULT_RULES: NoteRules = { staff_owner: true, staff_manager: true };
export const rulesOf = (b: Pick<Business, 'note_rules'>): NoteRules => ({ ...DEFAULT_RULES, ...(b.note_rules ?? {}) });

export type Recipient = 'owner' | 'manager' | 'both';
export const RECIPIENT_LABEL: Record<Recipient, string> = { owner: 'Owner', manager: 'Manager', both: 'Owner and manager' };

/** Who this person may write to. Staff follow the owner's rules. A manager writes to the owner. The owner writes to nobody. */
export function recipientsFor(role: Member['role'], rules: NoteRules): Recipient[] {
  if (role === 'manager') return ['owner'];
  if (role !== 'staff') return [];
  if (rules.staff_owner && rules.staff_manager) return ['both', 'owner', 'manager'];
  if (rules.staff_owner) return ['owner'];
  if (rules.staff_manager) return ['manager'];
  return [];
}

/** Everyone but the owner sees the Notes shortcut if they can write; the owner always has the inbox. */
export const hasNotes = (role: Member['role'], rules: NoteRules): boolean => role !== 'staff' || recipientsFor(role, rules).length > 0;

export type NoteStatus = 'sent' | 'seen' | 'done';

export interface NoteView {
  note: Note;
  status: NoteStatus;
  events: NoteEvent[];            // oldest first
  replies: NoteEvent[];
  fromName: string;
  itemName: string | null;
  customerName: string | null;
  toMe: boolean;                  // sent to my role
  mine: boolean;                  // I wrote it
  seenBy: string | null;
  doneBy: string | null;
  names: Record<string, string>;   // user id to name, for the replies
}

const recipientOf = (n: Pick<Note, 'to_owner' | 'to_manager'>): Recipient => (n.to_owner && n.to_manager ? 'both' : n.to_owner ? 'owner' : 'manager');
export const recipientLabel = (n: Pick<Note, 'to_owner' | 'to_manager'>) => RECIPIENT_LABEL[recipientOf(n)];

export function statusOf(events: Pick<NoteEvent, 'action' | 'created_at'>[]): NoteStatus {
  let status: NoteStatus = 'sent';
  for (const e of [...events].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    if (e.action === 'done') status = 'done';
    else if (e.action === 'seen' && status === 'sent') status = 'seen';
    else if (e.action === 'reopen') status = 'seen';
  }
  return status;
}

/** May this person see this note? The same rule the database enforces. */
export function canSee(me: Pick<Member, 'role' | 'user_id'>, n: Pick<Note, 'created_by' | 'to_manager'>): boolean {
  return n.created_by === me.user_id || me.role === 'owner' || (me.role === 'manager' && n.to_manager);
}

/** May this person mark it seen or done, and reply? Owner always. A manager if it was sent to managers. */
export function canAct(me: Pick<Member, 'role'>, n: Pick<Note, 'to_manager'>): boolean {
  return me.role === 'owner' || (me.role === 'manager' && n.to_manager);
}

const addressedToMe = (me: Pick<Member, 'role'>, n: Pick<Note, 'to_owner' | 'to_manager'>) =>
  (me.role === 'owner' && n.to_owner) || (me.role === 'manager' && n.to_manager);

export async function sendNote(
  business: Business,
  me: Member,
  input: { body: string; kind: NoteKind; to: Recipient; itemId?: Uuid | null; customerId?: Uuid | null },
): Promise<Note> {
  const body = input.body.trim();
  if (body.length < MIN_NOTE) throw new Error('Write a few words so the note makes sense.');
  if (!recipientsFor(me.role, rulesOf(business)).includes(input.to)) throw new Error('You cannot send a note to that person.');
  const row = await stamp<Note>(business.id, {
    body, kind: input.kind,
    item_id: input.kind === 'restock' ? input.itemId ?? null : null,
    customer_id: input.kind === 'customer' ? input.customerId ?? null : null,
    to_owner: input.to !== 'manager', to_manager: input.to !== 'owner',
    created_by: me.user_id,
  });
  return db.transaction('rw', [db.notes, db.outbox, db.meta], () => saveRow('notes', row));
}

export async function noteAction(
  note: Note,
  me: Member,
  action: NoteEvent['action'],
  body?: string,
): Promise<NoteEvent> {
  if (!canAct(me, note)) throw new Error('You cannot do that with this note.');
  const text = body?.trim() ?? '';
  if (action === 'reply' && !text) throw new Error('Write your reply first.');
  const row = await stamp<NoteEvent>(note.business_id, {
    note_id: note.id, action, body: action === 'reply' ? text : null, created_by: me.user_id,
  });
  // Steps are told apart by time, so a step must never share a millisecond with the one before it.
  const latest = (await db.note_events.filter((e) => e.note_id === note.id).toArray()).map((e) => e.created_at).sort().pop();
  if (latest && row.created_at <= latest) row.created_at = row.updated_at = new Date(Date.parse(latest) + 1).toISOString();
  return db.transaction('rw', [db.note_events, db.outbox, db.meta], () => saveRow('note_events', row));
}

/** The notes this person can see, newest first, with who wrote them and what happened since. */
export async function listNotes(businessId: Uuid, me: Pick<Member, 'role' | 'user_id'>): Promise<NoteView[]> {
  const notes = (await db.notes.where('business_id').equals(businessId).toArray())
    .filter((n) => !n.deleted_at && canSee(me, n));
  if (!notes.length) return [];
  const events = await db.note_events.where('business_id').equals(businessId).toArray();
  const byNote = new Map<Uuid, NoteEvent[]>();
  for (const e of events) byNote.set(e.note_id, [...(byNote.get(e.note_id) ?? []), e]);
  const people = new Map((await db.members.where('business_id').equals(businessId).toArray()).map((m) => [m.user_id, m.display_name || 'Team member']));
  const items = new Map((await db.items.where('business_id').equals(businessId).toArray()).map((i) => [i.id, i.name]));
  const customers = new Map((await db.customers.where('business_id').equals(businessId).toArray()).map((c) => [c.id, c.name]));
  const who = (id?: string | null) => (id ? people.get(id) ?? 'Someone' : 'Someone');

  return notes
    .map((note): NoteView => {
      const evs = (byNote.get(note.id) ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at));
      const last = (a: string) => [...evs].reverse().find((e) => e.action === a);
      const status = statusOf(evs);
      return {
        note, status, events: evs, replies: evs.filter((e) => e.action === 'reply'),
        fromName: who(note.created_by), itemName: note.item_id ? items.get(note.item_id) ?? null : null,
        customerName: note.customer_id ? customers.get(note.customer_id) ?? null : null,
        toMe: addressedToMe(me, note), mine: note.created_by === me.user_id,
        seenBy: last('seen') ? who(last('seen')!.created_by) : null,
        names: Object.fromEntries(people),
        doneBy: status === 'done' && last('done') ? who(last('done')!.created_by) : null,
      };
    })
    .sort((a, b) => b.note.created_at.localeCompare(a.note.created_at));
}

/** Notes sent to me that nobody has opened yet. Shown as a number on the dashboard. */
export async function unseenCount(businessId: Uuid, me: Pick<Member, 'role' | 'user_id'>): Promise<number> {
  if (me.role === 'staff') return 0;
  return (await listNotes(businessId, me)).filter((v) => v.toMe && v.status === 'sent').length;
}

/** Opening a note marks it seen, once, by whoever opens it first. */
export async function markSeen(v: NoteView, me: Member): Promise<void> {
  if (v.status === 'sent' && canAct(me, v.note)) await noteAction(v.note, me, 'seen');
}

/** Staff may only change who they can write to if the owner allows it: this saves the owner's rules. */
export async function saveNoteRules(business: Business, rules: NoteRules): Promise<void> {
  await db.transaction('rw', [db.businesses, db.outbox, db.meta], () => saveRow('businesses', { ...business, note_rules: rules }));
}
