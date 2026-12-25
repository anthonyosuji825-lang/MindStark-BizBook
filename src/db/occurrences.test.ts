import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  addOccurrence, canChange, changeOccurrence, endOccurrence, isOngoing, lasted, listOccurrences, occurrenceLine, occurrenceLines, occurrenceTotalLines, occurrenceTotals, occurrencesBetween, removeOccurrence,
} from './occurrences';
import { makeBusiness, resetDb } from '../test/helpers';

const B = 'biz-1';
const owner = { role: 'owner' as const, user_id: 'u-owner' };
const mgr = { role: 'manager' as const, user_id: 'u-mgr' };
const grace = { role: 'staff' as const, user_id: 'u-grace' };
const tolu = { role: 'staff' as const, user_id: 'u-tolu' };
const NOW = new Date('2026-12-24T12:00:00+01:00');
const power = { kind: 'power' as const, note: 'NEPA took light', date: '2026-12-24', time: '09:00', ongoing: false, endDate: '2026-12-24', endTime: '11:30' };

beforeEach(async () => { await resetDb(); await makeBusiness(B); });

describe('logging an occurrence', () => {
  it('anyone on the team can log one, and it records who', async () => {
    const o = await addOccurrence(B, grace, power, NOW);
    expect(o.created_by).toBe('u-grace');
    expect(o.started_at).toBe('2026-12-24T08:00:00.000Z');
    expect(o.ended_at).toBe('2026-12-24T10:30:00.000Z');
    expect(await db.outbox.count()).toBeGreaterThan(0);          // it will sync
  });
  it('an outage can still be going on, and ends when someone says it is back', async () => {
    const o = await addOccurrence(B, grace, { ...power, ongoing: true }, NOW);
    expect(isOngoing(o)).toBe(true);
    const done = await endOccurrence(o, grace, new Date('2026-12-24T12:30:00+01:00'));
    expect(isOngoing(done)).toBe(false);
    expect(done.ended_at).toBe('2026-12-24T11:30:00.000Z');
  });
  it('things that happen in a moment have no end', async () => {
    const o = await addOccurrence(B, tolu, { kind: 'security', note: 'Phone stolen', date: '2026-12-24', time: '10:00', ongoing: false, endDate: '2026-12-24', endTime: '11:00' }, NOW);
    expect(o.ended_at).toBeNull();
    expect(isOngoing(o)).toBe(false);
  });
  it('refuses times that make no sense', async () => {
    await expect(addOccurrence(B, grace, { ...power, date: '2026-12-25' }, NOW)).rejects.toThrow(/not happened/);
    await expect(addOccurrence(B, grace, { ...power, endTime: '08:00' }, NOW)).rejects.toThrow(/before it started/);
    await expect(addOccurrence(B, grace, { ...power, endTime: undefined }, NOW)).rejects.toThrow(/ended/);
    expect(await db.occurrences.count()).toBe(0);
  });
});

describe('who can change an entry', () => {
  it('the owner, managers and the person who logged it. Not other staff', async () => {
    const o = await addOccurrence(B, grace, { ...power, ongoing: true }, NOW);
    expect([canChange(owner, o), canChange(mgr, o), canChange(grace, o), canChange(tolu, o)]).toEqual([true, true, true, false]);
    await expect(endOccurrence(o, tolu)).rejects.toThrow(/Only the owner/);
    await expect(removeOccurrence(o, tolu)).rejects.toThrow();
    await expect(changeOccurrence(o, tolu, power, NOW)).rejects.toThrow();
    await changeOccurrence(o, mgr, { ...power, note: 'Corrected' }, NOW);
    expect((await listOccurrences(B))[0].note).toBe('Corrected');
  });
  it('removing hides the entry but keeps the row', async () => {
    const o = await addOccurrence(B, grace, power, NOW);
    await removeOccurrence(o, owner);
    expect(await listOccurrences(B)).toHaveLength(0);
    expect(await db.occurrences.count()).toBe(1);
  });
});

describe('reading the log', () => {
  it('lists newest first with names, and finds what fell on a day', async () => {
    await db.members.add({ id: 'm1', business_id: B, user_id: 'u-grace', role: 'staff', display_name: 'Grace' } as never);
    await addOccurrence(B, grace, power, NOW);
    await addOccurrence(B, tolu, { ...power, kind: 'water', date: '2026-12-23', time: '20:00', endDate: '2026-12-24', endTime: '01:00' }, NOW);
    const list = await listOccurrences(B);
    expect(list.map((o) => o.kind)).toEqual(['power', 'water']);
    expect(list[0].by).toBe('Grace');
    expect((await occurrencesBetween(B, '2026-12-24', '2026-12-24', NOW)).map((o) => o.kind)).toEqual(['water', 'power']);   // the water cut ran into the 24th
    expect(await occurrencesBetween(B, '2026-12-22', '2026-12-22', NOW)).toHaveLength(0);
  });
});

describe('wording', () => {
  it('says how long something lasted', () => {
    expect(lasted('2026-12-24T08:00:00Z', '2026-12-24T08:00:20Z')).toBe('under a minute');
    expect(lasted('2026-12-24T08:00:00Z', '2026-12-24T08:45:00Z')).toBe('45 min');
    expect(lasted('2026-12-24T08:00:00Z', '2026-12-24T10:30:00Z')).toBe('2 hrs 30 min');
    expect(lasted('2026-12-24T08:00:00Z', '2026-12-24T09:00:00Z')).toBe('1 hr');
    expect(lasted('2026-12-24T08:00:00Z', '2026-12-25T11:00:00Z')).toBe('1 day 3 hrs');
  });
  it('writes one line for a summary', async () => {
    expect(occurrenceLine(await addOccurrence(B, grace, power, NOW), NOW)).toBe('Power outage, 9:00 am to 11:30 am (2 hrs 30 min)');
    const live = await addOccurrence(B, grace, { ...power, ongoing: true }, NOW);
    expect(occurrenceLine(live, NOW)).toBe('Power outage, since 9:00 am, still going on (3 hrs so far)');
    const theft = await addOccurrence(B, grace, { kind: 'security', note: 'Phone stolen', date: '2026-12-24', time: '10:00', ongoing: false }, NOW);
    expect(occurrenceLine(theft, NOW)).toBe('Theft or security, 10:00 am: Phone stolen');
  });
});

describe('summaries', () => {
  it('counts by kind and clips long outages to the month', async () => {
    await addOccurrence(B, grace, power, NOW);                                                                    // 2 hrs 30 min on the 24th
    await addOccurrence(B, grace, { ...power, date: '2026-11-30', time: '23:00', endDate: '2026-12-01', endTime: '01:00' }, NOW);   // 1 hr in each month
    await addOccurrence(B, tolu, { kind: 'security', date: '2026-12-10', time: '10:00', ongoing: false }, NOW);
    const rows = await occurrencesBetween(B, '2026-12-01', '2026-12-31', NOW);
    const totals = occurrenceTotals(rows, '2026-12-01', '2026-12-31', NOW);
    expect(totals).toEqual([{ kind: 'power', count: 2, minutes: 210 }, { kind: 'security', count: 1, minutes: 0 }]);
    expect(occurrenceTotalLines(rows, '2026-12-01', '2026-12-31', NOW)).toEqual(['', 'Occurrences:', '- Power outage: 2, 3 hrs 30 min in total', '- Theft or security: 1']);
  });
  it('writes the lines for a day, and nothing on a quiet day', async () => {
    expect(occurrenceLines([], NOW)).toEqual([]);
    const rows = [await addOccurrence(B, grace, power, NOW)];
    expect(occurrenceLines(rows, NOW)).toEqual(['', 'What happened today:', '- Power outage, 9:00 am to 11:30 am (2 hrs 30 min)']);
  });
});
