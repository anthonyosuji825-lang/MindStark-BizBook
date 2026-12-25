import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  addMissedShift, canCorrect, clockAhead, clockIn, clockOut, correctShift, hoursText, minutesWorked, openingOn, openShift, removeShift, shiftsBetween, stateOf, totalsByPerson, whoIsIn,
} from './attendance';
import { makeBusiness, resetDb } from '../test/helpers';

const B = 'biz-1';
const owner = { role: 'owner' as const, user_id: 'u-owner' };
const grace = { role: 'staff' as const, user_id: 'u-grace' };
const tolu = { role: 'staff' as const, user_id: 'u-tolu' };
const at = (hhmm: string, day = '2026-12-24') => new Date(`${day}T${hhmm}:00+01:00`);

beforeEach(async () => {
  await resetDb(); await makeBusiness(B);
  await db.members.bulkAdd([
    { id: 'm1', business_id: B, user_id: 'u-owner', role: 'owner', display_name: 'Anthony' },
    { id: 'm2', business_id: B, user_id: 'u-grace', role: 'staff', display_name: 'Grace' },
    { id: 'm3', business_id: B, user_id: 'u-tolu', role: 'staff', display_name: 'Tolu' },
  ] as never);
});

describe('clocking in and out', () => {
  it('records the time, and cannot clock in twice', async () => {
    const a = await clockIn(B, grace, at('08:12'));
    expect(a.clock_in_at).toBe('2026-12-24T07:12:00.000Z');
    expect(a.clock_out_at).toBeNull();
    await expect(clockIn(B, grace, at('08:30'))).rejects.toThrow(/already clocked in/);
    expect(await db.outbox.count()).toBeGreaterThan(0);
  });
  it('clock-out closes the shift, and needs a clock-in first', async () => {
    await expect(clockOut(B, grace, at('17:00'))).rejects.toThrow(/not clocked in/);
    await clockIn(B, grace, at('08:12'));
    const done = await clockOut(B, grace, at('17:42'));
    expect(minutesWorked(done, at('18:00'))).toBe(9 * 60 + 30);
    expect(await openShift(B, grace.user_id, at('18:00'))).toBeUndefined();
    await clockIn(B, grace, at('18:00'));                         // a second shift in a day is fine
  });
  it('a shift never closed is "missing" the next day, with no invented hours', async () => {
    const a = await clockIn(B, grace, at('08:00'));
    expect(stateOf(a, at('16:00'))).toBe('in');
    expect(minutesWorked(a, at('10:00'))).toBe(120);
    expect(stateOf(a, at('09:00', '2026-12-25'))).toBe('missing');
    expect(minutesWorked(a, at('09:00', '2026-12-25'))).toBe(0);
    await clockIn(B, grace, at('08:05', '2026-12-25'));           // and the new day starts cleanly
  });
});

describe('opening time', () => {
  it('is the first clock-in of the day, whoever it was, owner included', async () => {
    await clockIn(B, tolu, at('08:40'));
    await clockIn(B, owner, at('07:55'));
    await clockIn(B, grace, at('08:12'));
    expect(await openingOn(B, '2026-12-24')).toEqual({ at: '2026-12-24T06:55:00.000Z', userId: 'u-owner', name: 'Anthony' });
    expect(await openingOn(B, '2026-12-23')).toBeNull();
  });
  it('follows a correction by the owner', async () => {
    const a = await clockIn(B, grace, at('08:12'));
    await clockIn(B, tolu, at('08:40'));
    await correctShift(a, owner, { date: '2026-12-24', inTime: '09:05', reason: 'Tapped it late' }, at('12:00'));
    expect((await openingOn(B, '2026-12-24'))?.name).toBe('Tolu');
  });
  it('who is in right now', async () => {
    await clockIn(B, grace, at('08:12'));
    await clockIn(B, tolu, at('08:40'));
    await clockOut(B, grace, at('12:00'));
    expect((await whoIsIn(B, at('13:00'))).map((s) => s.name)).toEqual(['Tolu']);
  });
});

describe('corrections', () => {
  it('only the owner or a manager, with a reason, and the original is kept', async () => {
    const a = await clockIn(B, grace, at('08:12'));
    expect([canCorrect(owner), canCorrect(grace)]).toEqual([true, false]);
    await expect(correctShift(a, grace, { date: '2026-12-24', inTime: '08:00', reason: 'I was early' }, at('12:00'))).rejects.toThrow(/Only the owner/);
    await expect(correctShift(a, owner, { date: '2026-12-24', inTime: '08:00', reason: '' }, at('12:00'))).rejects.toThrow(/why/);
    const fixed = await correctShift(a, owner, { date: '2026-12-24', inTime: '08:00', outDate: '2026-12-24', outTime: '17:00', reason: 'Forgot to clock out' }, at('18:00'));
    expect(fixed.orig_in_at).toBe('2026-12-24T07:12:00.000Z');
    expect(fixed.orig_out_at).toBeNull();
    expect(fixed.correction_note).toBe('Forgot to clock out');
    const again = await correctShift(fixed, owner, { date: '2026-12-24', inTime: '08:05', outDate: '2026-12-24', outTime: '17:00', reason: 'Checked CCTV' }, at('18:00'));
    expect(again.orig_in_at).toBe('2026-12-24T07:12:00.000Z');       // still the very first times
  });
  it('refuses impossible times', async () => {
    const a = await clockIn(B, grace, at('08:12'));
    await expect(correctShift(a, owner, { date: '2026-12-24', inTime: '09:00', outDate: '2026-12-24', outTime: '08:00', reason: 'test' }, at('12:00'))).rejects.toThrow(/after the clock-in/);
    await expect(correctShift(a, owner, { date: '2026-12-25', inTime: '09:00', reason: 'test' }, at('12:00'))).rejects.toThrow(/not happened/);
  });
  it('adds a missed day and removes a wrong one, keeping the rows', async () => {
    const m = await addMissedShift(B, owner, 'u-tolu', { date: '2026-12-23', inTime: '08:30', outDate: '2026-12-23', outTime: '17:30', reason: 'Phone was off' }, at('12:00'));
    expect(m.user_id).toBe('u-tolu');
    expect(m.created_by).toBe('u-owner');
    await expect(addMissedShift(B, grace, 'u-tolu', { date: '2026-12-23', inTime: '08:30', reason: 'x y z' }, at('12:00'))).rejects.toThrow();
    await removeShift(m, owner, 'Entered for the wrong person');
    expect(await shiftsBetween(B, '2026-12-23', '2026-12-23')).toHaveLength(0);
    expect(await db.attendance.count()).toBe(1);
  });
});

describe('hours and flags', () => {
  it('totals days and hours for each person', async () => {
    await addMissedShift(B, owner, 'u-grace', { date: '2026-12-21', inTime: '08:00', outDate: '2026-12-21', outTime: '16:00', reason: 'catch up one' }, at('12:00'));
    await addMissedShift(B, owner, 'u-grace', { date: '2026-12-22', inTime: '08:00', outDate: '2026-12-22', outTime: '12:30', reason: 'catch up two' }, at('12:00'));
    await addMissedShift(B, owner, 'u-tolu', { date: '2026-12-22', inTime: '09:00', outDate: '2026-12-22', outTime: '10:00', reason: 'catch up three' }, at('12:00'));
    const totals = totalsByPerson(await shiftsBetween(B, '2026-12-01', '2026-12-31', undefined, at('12:00')));
    expect(totals).toEqual([
      { userId: 'u-grace', name: 'Grace', days: 2, minutes: 12 * 60 + 30, missing: 0 },
      { userId: 'u-tolu', name: 'Tolu', days: 1, minutes: 60, missing: 0 },
    ]);
  });
  it('flags a phone clock that is ahead of the server', () => {
    expect(clockAhead({ clock_in_at: '2026-12-24T09:00:00Z', synced_at: '2026-12-24T07:00:00Z' })).toBe(true);
    expect(clockAhead({ clock_in_at: '2026-12-24T07:00:00Z', synced_at: '2026-12-24T09:00:00Z' })).toBe(false);   // synced later is just offline
    expect(clockAhead({ clock_in_at: '2026-12-24T07:00:00Z', synced_at: undefined })).toBe(false);
  });
  it('words the hours', () => {
    expect([0, 45, 60, 450, 61].map(hoursText)).toEqual(['0 min', '45 min', '1 hr', '7 hrs 30 min', '1 hr 1 min']);
  });
});
