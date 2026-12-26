import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  addDays, addShiftType, addSuggestedShifts, changeShiftType, copyWeek, entryLabel, entryTimes, isPublished, myShifts, publishWeek, rangeText, removeShiftType, setCell,
  shiftToday, shiftTypes, suggestedShifts, timeText, weekDays, weekEntries, weekRecord, weekStartOf, whoWorks,
} from './roster';
import { makeBusiness, resetDb } from '../test/helpers';

const B = 'biz-1';
const owner = { role: 'owner' as const, user_id: 'u-owner' };
const mgr = { role: 'manager' as const, user_id: 'u-mgr' };
const staff = { role: 'staff' as const, user_id: 'u-grace' };
const MON = '2026-12-28';      // a Monday
const NEXT = '2027-01-04';

beforeEach(async () => {
  await resetDb(); await makeBusiness(B);
  await db.members.bulkAdd([
    { id: 'm1', business_id: B, user_id: 'u-owner', role: 'owner', display_name: 'Anthony' },
    { id: 'm2', business_id: B, user_id: 'u-grace', role: 'staff', display_name: 'Grace' },
    { id: 'm3', business_id: B, user_id: 'u-tolu', role: 'staff', display_name: 'Tolu' },
  ] as never);
});

const morning = () => addShiftType(B, owner, { name: 'Morning', start: '08:00', end: '14:00' });

describe('dates and times', () => {
  it('weeks start on Monday', () => {
    expect(weekStartOf('2026-12-28')).toBe('2026-12-28');
    expect(weekStartOf('2027-01-03')).toBe('2026-12-28');        // a Sunday belongs to the week before
    expect(weekStartOf('2026-12-31')).toBe('2026-12-28');
    expect(weekDays(MON)).toHaveLength(7);
    expect(weekDays(MON)[6]).toBe('2027-01-03');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('words times plainly', () => {
    expect([timeText('08:00'), timeText('14:30'), timeText('00:00'), timeText('12:00')]).toEqual(['8am', '2:30pm', '12am', '12pm']);
    expect(rangeText('08:00', '14:00')).toBe('8am to 2pm');
  });
});

describe('shift types', () => {
  it('only the owner or a manager sets them, with sensible checks', async () => {
    await expect(addShiftType(B, staff, { name: 'Morning', start: '08:00', end: '14:00' })).rejects.toThrow(/owner or a manager/);
    await expect(addShiftType(B, mgr, { name: ' ', start: '08:00', end: '14:00' })).rejects.toThrow(/name/);
    await expect(addShiftType(B, mgr, { name: 'Same', start: '08:00', end: '08:00' })).rejects.toThrow(/different/);
    await expect(addShiftType(B, mgr, { name: 'Odd', start: '8am', end: '14:00' })).rejects.toThrow(/times/);
    await morning();
    await expect(addShiftType(B, mgr, { name: 'morning', start: '09:00', end: '15:00' })).rejects.toThrow(/already/);
    expect(await shiftTypes(B)).toHaveLength(1);
  });
  it('the suggestions follow the business and are only added on request, once', async () => {
    expect(suggestedShifts('provision_store').map((s) => s.name)).toEqual(['Morning', 'Evening', 'Full day']);
    expect(suggestedShifts('barbing_salon').map((s) => s.name)).toEqual(['Full day', 'Morning', 'Afternoon']);
    expect(suggestedShifts('laundry').map((s) => s.name)).toContain('Afternoon');
    expect(await addSuggestedShifts(B, owner, 'laundry')).toBe(3);
    expect(await addSuggestedShifts(B, owner, 'laundry')).toBe(0);
  });
  it('changing or removing a shift type leaves weeks already built as they were', async () => {
    const t = await morning();
    await setCell(B, owner, 'u-grace', MON, { kind: 'shift', typeId: t.id });
    await changeShiftType(t, owner, { name: 'Early', start: '07:00', end: '13:00' });
    await removeShiftType((await shiftTypes(B))[0], owner);
    expect(await shiftTypes(B)).toHaveLength(0);
    const [e] = await weekEntries(B, MON);
    expect([entryLabel(e), entryTimes(e)]).toEqual(['Morning', '8am to 2pm']);
    await expect(setCell(B, owner, 'u-grace', addDays(MON, 1), { kind: 'shift', typeId: t.id })).rejects.toThrow(/no longer there/);
  });
});

describe('building a week', () => {
  it('only the owner or a manager can set a cell; one entry per person per day', async () => {
    const t = await morning();
    await expect(setCell(B, staff, 'u-grace', MON, { kind: 'off' })).rejects.toThrow(/owner or a manager/);
    await setCell(B, mgr, 'u-grace', MON, { kind: 'shift', typeId: t.id });
    await setCell(B, mgr, 'u-grace', MON, { kind: 'leave', note: ' sick ' });
    const entries = await weekEntries(B, MON);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: 'leave', note: 'sick', start_time: null, type_name: null });
    expect(entryLabel(entries[0])).toBe('Leave');
    await setCell(B, mgr, 'u-grace', MON, { kind: 'off' });
    expect(entryLabel((await weekEntries(B, MON))[0])).toBe('Off');
    await setCell(B, mgr, 'u-grace', MON, { kind: 'clear' });
    expect(await weekEntries(B, MON)).toHaveLength(0);
    expect(await db.roster_entries.count()).toBe(1);               // hidden, not deleted
    expect(await db.outbox.count()).toBeGreaterThan(0);
  });
  it('setting the same thing again changes nothing', async () => {
    const t = await morning();
    await setCell(B, owner, 'u-grace', MON, { kind: 'shift', typeId: t.id });
    const before = await db.outbox.count();
    await setCell(B, owner, 'u-grace', MON, { kind: 'shift', typeId: t.id });
    expect(await db.outbox.count()).toBe(before);
  });
  it('copies last week into empty days only, and never into a published week', async () => {
    const t = await morning();
    await setCell(B, owner, 'u-grace', MON, { kind: 'shift', typeId: t.id });
    await setCell(B, owner, 'u-tolu', addDays(MON, 2), { kind: 'off' });
    await setCell(B, owner, 'u-grace', addDays(NEXT, 0), { kind: 'leave', note: 'wedding' });
    expect(await copyWeek(B, owner, MON, NEXT)).toBe(1);           // Grace's Monday is taken, so only Tolu's day is copied
    const next = await weekEntries(B, NEXT);
    expect(next.map((e) => `${e.user_id}:${e.work_date}:${e.kind}`).sort()).toEqual(['u-grace:2027-01-04:leave', 'u-tolu:2027-01-06:off']);
    await publishWeek(B, owner, NEXT);
    await expect(copyWeek(B, owner, MON, NEXT)).rejects.toThrow(/already published/);
  });
  it('does not copy a person who has left the team, and does not copy leave notes', async () => {
    await setCell(B, owner, 'u-ghost', MON, { kind: 'off' });
    await setCell(B, owner, 'u-tolu', MON, { kind: 'leave', note: 'private reason' });
    await copyWeek(B, owner, MON, NEXT);
    const next = await weekEntries(B, NEXT);
    expect(next).toHaveLength(1);
    expect(next[0].note).toBeNull();
  });
});

describe('publishing', () => {
  it('a week is private until published, and needs something in it', async () => {
    const t = await morning();
    await expect(publishWeek(B, owner, MON)).rejects.toThrow(/Add some shifts/);
    await setCell(B, owner, 'u-grace', MON, { kind: 'shift', typeId: t.id });
    expect(await myShifts(B, 'u-grace', MON)).toHaveLength(0);       // staff cannot see a draft
    expect(await whoWorks(B, MON)).toHaveLength(0);
    await expect(publishWeek(B, staff, MON)).rejects.toThrow(/owner or a manager/);
    expect(await publishWeek(B, mgr, MON)).toBe(1);
    expect(isPublished(await weekRecord(B, MON))).toBe(true);
    expect((await myShifts(B, 'u-grace', MON)).map((e) => entryLabel(e))).toEqual(['Morning']);
    expect((await whoWorks(B, MON)).map((e) => e.user_id)).toEqual(['u-grace']);
    await expect(publishWeek(B, mgr, MON)).rejects.toThrow(/already published/);
  });
  it('publishing saves every entry again so phones pick them up, and clears who edited it', async () => {
    const t = await morning();
    await setCell(B, owner, 'u-grace', MON, { kind: 'shift', typeId: t.id });
    expect((await weekEntries(B, MON))[0].updated_by).toBe('u-owner');       // a draft edit
    await db.outbox.clear();
    await publishWeek(B, owner, MON);
    expect((await weekEntries(B, MON))[0].updated_by).toBeNull();
    expect((await db.outbox.toArray()).map((o) => o.table).sort()).toEqual(['roster_entries', 'roster_weeks']);
  });
  it('after publishing, a change is live and marked with who made it', async () => {
    const t = await morning();
    await setCell(B, owner, 'u-grace', MON, { kind: 'shift', typeId: t.id });
    await publishWeek(B, owner, MON);
    await setCell(B, mgr, 'u-grace', MON, { kind: 'off' });
    const [mine] = await myShifts(B, 'u-grace', MON);
    expect(mine).toMatchObject({ kind: 'off', updated_by: 'u-mgr' });
  });
  it('leave and off show on a person’s own days, but not as "who works"', async () => {
    const t = await morning();
    await setCell(B, owner, 'u-grace', MON, { kind: 'leave', note: 'sick' });
    await setCell(B, owner, 'u-tolu', MON, { kind: 'shift', typeId: t.id });
    await publishWeek(B, owner, MON);
    expect((await myShifts(B, 'u-grace', MON))[0].note).toBe('sick');
    expect((await whoWorks(B, MON)).map((e) => e.user_id)).toEqual(['u-tolu']);
    expect(await shiftToday(B, 'u-grace', MON)).toBeNull();
    expect(await shiftToday(B, 'u-tolu', MON)).toBe('Morning, 8am to 2pm');
  });
});
