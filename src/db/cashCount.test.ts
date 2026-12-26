import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { cashLine, cashMovement, countsOn, expectedCash, latestCount, saveCount, suggestedOpening } from './cashCount';
import { formatNaira } from './money';
import { makeBusiness, resetDb } from '../test/helpers';

const B = 'biz-1';
const DAY = '2026-12-24';
const grace = { role: 'staff' as const, user_id: 'u-grace' };
const owner = { role: 'owner' as const, user_id: 'u-owner' };
const base = { business_id: B, created_at: '', updated_at: '', deleted_at: null, device_id: 'd' };

beforeEach(async () => {
  await resetDb(); await makeBusiness(B);
  await db.members.bulkAdd([
    { id: 'm1', business_id: B, user_id: 'u-owner', role: 'owner', display_name: 'Anthony Osuji' },
    { id: 'm2', business_id: B, user_id: 'u-grace', role: 'staff', display_name: 'Grace Bello' },
  ] as never);
  await db.payments.bulkAdd([
    { ...base, id: 'p1', amount_kobo: 100_000_00, method: 'cash', occurred_on: DAY },
    { ...base, id: 'p2', amount_kobo: 50_000_00, method: 'transfer', occurred_on: DAY },
    { ...base, id: 'p3', amount_kobo: 9_000_00, method: 'cash', occurred_on: '2026-12-23' },
  ] as never);
  await db.expenses.bulkAdd([
    { ...base, id: 'e1', category: 'Fuel', amount_kobo: 10_000_00, method: null, occurred_on: DAY },
    { ...base, id: 'e2', category: 'Data', amount_kobo: 5_000_00, method: 'transfer', occurred_on: DAY },
  ] as never);
});

describe('cash check', () => {
  it('works out what should be in the drawer, counting only cash', async () => {
    expect(await cashMovement(B, DAY)).toEqual({ cashIn: 100_000_00, cashOut: 10_000_00 });
    expect(expectedCash(20_000_00, 100_000_00, 10_000_00, 30_000_00)).toBe(80_000_00);
  });
  it('saves who counted, the expected amount and the gap, and the sums add up', async () => {
    const c = await saveCount(B, grace, DAY, { opening: '20,000', taken: '30000', counted: '78000' });
    expect(c).toMatchObject({ counted_by: 'u-grace', opening_kobo: 20_000_00, taken_kobo: 30_000_00, counted_kobo: 78_000_00, cash_in_kobo: 100_000_00, cash_out_kobo: 10_000_00, expected_kobo: 80_000_00, gap_kobo: -2_000_00 });
    expect(c.gap_kobo).toBe(c.counted_kobo - c.expected_kobo);
    expect(await db.outbox.count()).toBeGreaterThan(0);
  });
  it('an empty opening or removed amount means zero; the counted amount is needed', async () => {
    const c = await saveCount(B, grace, DAY, { opening: '', taken: '', counted: '90000' });
    expect(c.gap_kobo).toBe(0);
    await expect(saveCount(B, grace, DAY, { opening: '', taken: '', counted: '' })).rejects.toThrow(/numbers/);
    await expect(saveCount(B, grace, DAY, { opening: 'abc', taken: '', counted: '5' })).rejects.toThrow(/numbers/);
    await expect(saveCount(B, grace, DAY, { opening: '', taken: '', counted: '5', note: 'x'.repeat(201) })).rejects.toThrow(/200/);
  });
  it('keeps every count; the newest of the day is the one that counts', async () => {
    await saveCount(B, grace, DAY, { opening: '', taken: '', counted: '85000', note: 'Maybe a mistake' });
    await new Promise((r) => setTimeout(r, 5));
    await saveCount(B, grace, DAY, { opening: '', taken: '', counted: '90000' });
    const counts = await countsOn(B, DAY, owner);
    expect(counts).toHaveLength(2);
    expect(latestCount(counts).gap_kobo).toBe(0);
    expect(counts[1].note).toBe('Maybe a mistake');
    expect(counts[0].name).toBe('Grace');
  });
  it('staff see their own counts, the owner sees everyone’s', async () => {
    await saveCount(B, grace, DAY, { opening: '', taken: '', counted: '90000' });
    await saveCount(B, owner, DAY, { opening: '', taken: '', counted: '90000' });
    expect(await countsOn(B, DAY, owner)).toHaveLength(2);
    expect((await countsOn(B, DAY, grace)).map((c) => c.counted_by)).toEqual(['u-grace']);
  });
  it('suggests tomorrow’s opening from what was left today', async () => {
    expect(await suggestedOpening(B, DAY)).toBeNull();
    await saveCount(B, grace, DAY, { opening: '', taken: '40000', counted: '50000' });
    expect(await suggestedOpening(B, '2026-12-25')).toBe(10_000_00);
    expect(await suggestedOpening(B, DAY)).toBeNull();               // not from the same day
  });
  it('words the line for the summary', async () => {
    const short = await saveCount(B, grace, DAY, { opening: '', taken: '', counted: '88000' });
    expect(cashLine({ ...short, name: 'Grace' }, formatNaira)).toMatch(/Cash counted: .*88,000.*, .*2,000.* short \(Grace\)/);
    const ok = await saveCount(B, grace, DAY, { opening: '', taken: '', counted: '90000' });
    expect(cashLine({ ...ok, name: 'Grace' }, formatNaira)).toMatch(/balances \(Grace\)/);
  });
});
