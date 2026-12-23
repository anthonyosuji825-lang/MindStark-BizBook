import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  addScheduleItem, canSchedule, changeScheduleItem, comingUp, dayCounts, dueReminders, itemsOn, lagosParts, reminderMessage,
  removeScheduleItem, scheduleItems, setScheduleDone, toStartsAt, whenText,
} from './schedule';
import { makeBusiness, resetDb } from '../test/helpers';

const B = 'biz-1';
const owner = { role: 'owner' as const }, mgr = { role: 'manager' as const }, staff = { role: 'staff' as const };
const input = { title: 'Meet the supplier', kind: 'meeting' as const, date: '2026-12-24', time: '15:00', remind: [0, 1440] };

beforeEach(async () => { await resetDb(); await makeBusiness(B); });

describe('Lagos time', () => {
  it('turns a Lagos date and time into one moment and back', () => {
    expect(toStartsAt('2026-12-24', '15:00')).toBe('2026-12-24T14:00:00.000Z');
    expect(lagosParts('2026-12-24T14:00:00.000Z')).toEqual({ date: '2026-12-24', time: '15:00' });
    expect(lagosParts('2026-12-24T23:30:00.000Z')).toEqual({ date: '2026-12-25', time: '00:30' });
  });
  it('rejects bad dates and times', () => {
    expect(() => toStartsAt('nope', '15:00')).toThrow(/date/);
    expect(() => toStartsAt('2026-12-24', '25:00')).toThrow(/time/);
  });
});

describe('who can schedule', () => {
  it('owner and managers add; staff cannot, and nothing is saved', async () => {
    expect([canSchedule('owner'), canSchedule('manager'), canSchedule('staff')]).toEqual([true, true, false]);
    await addScheduleItem(B, owner, input);
    await addScheduleItem(B, mgr, { ...input, title: 'Pay the generator man' });
    await expect(addScheduleItem(B, staff, input)).rejects.toThrow(/Only the owner/);
    expect(await db.schedule_items.count()).toBe(2);
  });
  it('staff cannot change, finish or remove an item either', async () => {
    const item = await addScheduleItem(B, owner, input);
    await expect(changeScheduleItem(item, staff, input)).rejects.toThrow();
    await expect(setScheduleDone(item, staff, true)).rejects.toThrow();
    await expect(removeScheduleItem(item, staff)).rejects.toThrow();
    expect((await scheduleItems(B))[0].done).toBe(false);
  });
});

describe('saving', () => {
  it('needs a title, keeps only known reminders, once each, in order', async () => {
    await expect(addScheduleItem(B, owner, { ...input, title: ' ' })).rejects.toThrow(/title/);
    const item = await addScheduleItem(B, owner, { ...input, remind: [1440, 0, 0, 999] });
    expect(item.remind_before).toEqual([0, 1440]);
  });
  it('can be changed, finished, reopened and removed; removed items disappear', async () => {
    const item = await addScheduleItem(B, owner, input);
    const moved = await changeScheduleItem(item, mgr, { ...input, date: '2026-12-26', time: '10:30' });
    expect(lagosParts(moved.starts_at)).toEqual({ date: '2026-12-26', time: '10:30' });
    await setScheduleDone(moved, mgr, true);
    expect((await scheduleItems(B))[0].done).toBe(true);
    await removeScheduleItem((await scheduleItems(B))[0], owner);
    expect(await scheduleItems(B)).toEqual([]);
    expect(await db.schedule_items.count()).toBe(1);        // kept, just hidden
  });
});

describe('the calendar', () => {
  it('groups by Lagos day, in time order, and counts open items', async () => {
    await addScheduleItem(B, owner, { ...input, title: 'Late', time: '16:00' });
    await addScheduleItem(B, owner, { ...input, title: 'Early', time: '09:00' });
    await addScheduleItem(B, owner, { ...input, title: 'Another day', date: '2026-12-30' });
    const all = await scheduleItems(B);
    expect(itemsOn(all, '2026-12-24').map((i) => i.title)).toEqual(['Early', 'Late']);
    await setScheduleDone(all.find((i) => i.title === 'Early')!, owner, true);
    expect(dayCounts(await scheduleItems(B)).get('2026-12-24')).toEqual({ open: 1, total: 2 });
  });
  it('lists what is on today and tomorrow that is not done', async () => {
    const now = new Date('2026-12-23T09:00:00+01:00');
    await addScheduleItem(B, owner, { ...input, title: 'Today', date: '2026-12-23', time: '15:00' });
    await addScheduleItem(B, owner, { ...input, title: 'Tomorrow' });
    await addScheduleItem(B, owner, { ...input, title: 'Later', date: '2026-12-28' });
    await addScheduleItem(B, owner, { ...input, title: 'Yesterday', date: '2026-12-22' });
    expect(comingUp(await scheduleItems(B), now).map((i) => i.title)).toEqual(['Today', 'Tomorrow']);
    expect(whenText(toStartsAt('2026-12-24', '15:00'), now)).toBe('Tomorrow at 3:00 pm');
  });
});

describe('reminders', () => {
  const item = async () => addScheduleItem(B, owner, { ...input, remind: [0, 60, 1440] });
  it('are due from their time until 10 minutes later, and not before or after', async () => {
    const i = await item();                                   // starts 2026-12-24 14:00Z
    const at = (iso: string) => dueReminders([i], new Date(iso)).map((d) => d.minutes);
    expect(at('2026-12-23T13:59:00Z')).toEqual([]);
    expect(at('2026-12-23T14:00:00Z')).toEqual([1440]);
    expect(at('2026-12-23T14:10:00Z')).toEqual([1440]);
    expect(at('2026-12-23T14:11:00Z')).toEqual([]);           // too late: skipped, not sent stale
    expect(at('2026-12-24T13:05:00Z')).toEqual([60]);
    expect(at('2026-12-24T14:00:00Z')).toEqual([0]);
  });
  it('skip finished and rescheduled-away items, and reminders re-arm when the time changes', async () => {
    const i = await item();
    const key = dueReminders([i], new Date('2026-12-24T14:00:00Z'))[0].key;
    await setScheduleDone(i, owner, true);
    expect(dueReminders(await scheduleItems(B), new Date('2026-12-24T14:00:00Z'))).toEqual([]);
    const moved = await changeScheduleItem((await scheduleItems(B))[0], owner, { ...input, date: '2026-12-25', time: '15:00', remind: [0] });
    await setScheduleDone(moved, owner, false);
    expect(dueReminders(await scheduleItems(B), new Date('2026-12-25T14:00:00Z'))[0].key).not.toBe(key);
  });
  it('words the alert the same way the server does', () => {
    const now = new Date('2026-12-23T09:00:00+01:00');
    const s = { title: 'Supplier', starts_at: toStartsAt('2026-12-24', '15:00') };
    expect(reminderMessage(s, 0, now)).toEqual({ title: 'Supplier', body: 'Starting now · 3:00 pm' });
    expect(reminderMessage(s, 60, now).body).toBe('Starts in 1 hour · 3:00 pm');
    expect(reminderMessage(s, 1440, now).body).toBe('Tomorrow at 3:00 pm');
    expect(reminderMessage(s, 2880, new Date('2026-12-22T09:00:00+01:00')).body).toBe('In 2 days at 3:00 pm');
  });
});
