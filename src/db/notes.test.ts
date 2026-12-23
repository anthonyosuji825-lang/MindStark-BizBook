import { beforeEach, describe, expect, it } from 'vitest';
import { db, stamp } from './db';
import {
  canAct, canSee, hasNotes, listNotes, markSeen, noteAction, recipientsFor, rulesOf, saveNoteRules, sendNote, statusOf, unseenCount,
} from './notes';
import type { Business, Member } from './types';
import { makeBusiness, product, resetDb } from '../test/helpers';

const B = 'biz-1';
let biz: Business;
const person = async (user: string, role: Member['role'], name: string) => {
  const m = { ...(await stamp<Member>(B, { user_id: user, role, display_name: name })), id: `m-${user}` } as Member;
  await db.members.put(m);
  return m;
};
let owner: Member, mgr: Member, mgr2: Member, staff: Member, staff2: Member;

beforeEach(async () => {
  await resetDb();
  biz = await makeBusiness(B);
  owner = await person('u-owner', 'owner', 'Anthony');
  mgr = await person('u-mgr', 'manager', 'Grace');
  staff = await person('u-staff', 'staff', 'Tola');
  staff2 = await person('u-staff2', 'staff', 'Femi');
  mgr2 = mgr;
});

describe('who can write to whom', () => {
  it('follows the owner rules for staff, and managers write to the owner', () => {
    expect(recipientsFor('staff', rulesOf(biz))).toEqual(['both', 'owner', 'manager']);
    expect(recipientsFor('staff', { staff_owner: true, staff_manager: false })).toEqual(['owner']);
    expect(recipientsFor('staff', { staff_owner: false, staff_manager: true })).toEqual(['manager']);
    expect(recipientsFor('staff', { staff_owner: false, staff_manager: false })).toEqual([]);
    expect(recipientsFor('manager', rulesOf(biz))).toEqual(['owner']);
    expect(recipientsFor('owner', rulesOf(biz))).toEqual([]);
  });

  it('hides the Notes shortcut from staff who may not write', () => {
    expect(hasNotes('staff', { staff_owner: false, staff_manager: false })).toBe(false);
    expect(hasNotes('staff', rulesOf(biz))).toBe(true);
    expect(hasNotes('owner', { staff_owner: false, staff_manager: false })).toBe(true);
    expect(hasNotes('manager', { staff_owner: false, staff_manager: false })).toBe(true);
  });

  it('refuses a recipient the rules do not allow, and too-short notes, and saves nothing', async () => {
    await saveNoteRules(biz, { staff_owner: false, staff_manager: true });
    const b = (await db.businesses.get(B))!;
    await expect(sendNote(b, staff, { body: 'We are out of rice', kind: 'restock', to: 'owner' })).rejects.toThrow(/cannot send/);
    await expect(sendNote(b, staff, { body: 'ok', kind: 'general', to: 'manager' })).rejects.toThrow(/few words/);
    await expect(sendNote(b, mgr, { body: 'Supplier raised prices', kind: 'problem', to: 'manager' })).rejects.toThrow(/cannot send/);
    await expect(sendNote(b, owner, { body: 'Hello everyone', kind: 'general', to: 'owner' })).rejects.toThrow(/cannot send/);
    expect(await db.notes.count()).toBe(0);
  });
});

describe('who sees a note', () => {
  it('owner sees all, manager sees notes sent to managers, staff only their own', async () => {
    await sendNote(biz, staff, { body: 'Rice is finishing', kind: 'general', to: 'manager' });
    await sendNote(biz, staff, { body: 'Cash was short today', kind: 'problem', to: 'owner' });
    await sendNote(biz, staff2, { body: 'Customer wants a discount', kind: 'customer', to: 'both' });
    await sendNote(biz, mgr, { body: 'Generator needs fuel', kind: 'problem', to: 'owner' });
    const texts = async (m: Member) => (await listNotes(B, m)).map((v) => v.note.body).sort();
    expect(await texts(owner)).toHaveLength(4);
    expect(await texts(mgr)).toEqual(['Customer wants a discount', 'Generator needs fuel', 'Rice is finishing']);
    expect(await texts(staff)).toEqual(['Cash was short today', 'Rice is finishing']);
    expect(await texts(staff2)).toEqual(['Customer wants a discount']);
    expect(canSee(mgr, { created_by: 'u-staff', to_manager: false })).toBe(false);
  });

  it('marks who each note is addressed to', async () => {
    await sendNote(biz, staff, { body: 'For the manager only', kind: 'general', to: 'manager' });
    await sendNote(biz, staff, { body: 'For both of you', kind: 'general', to: 'both' });
    const toMe = async (m: Member) => (await listNotes(B, m)).filter((v) => v.toMe).map((v) => v.note.body).sort();
    expect(await toMe(mgr)).toEqual(['For both of you', 'For the manager only']);
    expect(await toMe(owner)).toEqual(['For both of you']);
    expect(await unseenCount(B, owner)).toBe(1);
    expect(await unseenCount(B, mgr2)).toBe(2);
    expect(await unseenCount(B, staff)).toBe(0);
  });
});

describe('what happens to a note', () => {
  it('goes sent, seen, done, and can be reopened, with every step kept', async () => {
    const n = await sendNote(biz, staff, { body: 'Please restock rice', kind: 'restock', to: 'both' });
    const view = async () => (await listNotes(B, owner))[0];
    expect((await view()).status).toBe('sent');
    await markSeen(await view(), mgr);
    expect((await view()).status).toBe('seen');
    expect((await view()).seenBy).toBe('Grace');
    await markSeen(await view(), owner);                       // already seen: nothing new
    expect(await db.note_events.count()).toBe(1);
    await noteAction(n, owner, 'reply', 'Ordering tomorrow');
    await noteAction(n, owner, 'done');
    const done = await view();
    expect(done.status).toBe('done');
    expect(done.doneBy).toBe('Anthony');
    expect(done.replies.map((r) => r.body)).toEqual(['Ordering tomorrow']);
    await noteAction(n, owner, 'reopen');
    expect((await view()).status).toBe('seen');
    expect(await db.note_events.count()).toBe(4);
  });

  it('the sender sees the reply and status on their own note', async () => {
    const n = await sendNote(biz, staff, { body: 'Please restock rice', kind: 'restock', to: 'manager' });
    await noteAction(n, mgr, 'reply', 'On it');
    const mine = (await listNotes(B, staff))[0];
    expect(mine.mine).toBe(true);
    expect(mine.replies[0].body).toBe('On it');
  });

  it('only people it was sent to can act on it; a reply needs words', async () => {
    const n = await sendNote(biz, staff, { body: 'Owner only matter', kind: 'general', to: 'owner' });
    await expect(noteAction(n, mgr, 'seen')).rejects.toThrow(/cannot/);
    await expect(noteAction(n, staff, 'done')).rejects.toThrow(/cannot/);
    await expect(noteAction(n, owner, 'reply', '  ')).rejects.toThrow(/reply/);
    expect(canAct(owner, n)).toBe(true);
    expect(await db.note_events.count()).toBe(0);
  });

  it('a note about an item names it, and other kinds ignore stray ids', async () => {
    const item = await product(B, { name: 'Rice 50kg' });
    await sendNote(biz, staff, { body: 'Almost out of this', kind: 'restock', to: 'owner', itemId: item.id });
    await sendNote(biz, staff, { body: 'A general remark', kind: 'general', to: 'owner', itemId: item.id });
    const list = await listNotes(B, owner);
    expect(list.find((v) => v.note.kind === 'restock')?.itemName).toBe('Rice 50kg');
    expect(list.find((v) => v.note.kind === 'general')?.itemName).toBeNull();
  });

  it('works out the status from the order of events, not the order saved', () => {
    expect(statusOf([])).toBe('sent');
    expect(statusOf([{ action: 'done', created_at: '2026-01-02' }, { action: 'seen', created_at: '2026-01-01' }])).toBe('done');
    expect(statusOf([{ action: 'seen', created_at: '2026-01-01' }, { action: 'done', created_at: '2026-01-02' }, { action: 'reopen', created_at: '2026-01-03' }])).toBe('seen');
  });
});
