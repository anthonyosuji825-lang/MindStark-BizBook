import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { stockOnHand } from './actions';
import { applyCount, canCount, countableItems, diffOf, dismissCount, listCounts, submitCount, valueOf } from './stockCount';
import { visibleLosses } from './lostStock';
import { makeBusiness, product, resetDb } from '../test/helpers';

const B = 'biz-1';
const owner = { role: 'owner' as const, user_id: 'u-owner', permissions: {} };
const mgr = { role: 'manager' as const, user_id: 'u-mgr', permissions: {} };
const staff = { role: 'staff' as const, user_id: 'u-grace', permissions: { stock: true } };
const plain = { role: 'staff' as const, user_id: 'u-tolu', permissions: {} };

let charger: Awaited<ReturnType<typeof product>>;
let cable: Awaited<ReturnType<typeof product>>;
beforeEach(async () => {
  await resetDb(); await makeBusiness(B);
  await db.members.bulkAdd([
    { id: 'm1', business_id: B, user_id: 'u-owner', role: 'owner', display_name: 'Anthony' },
    { id: 'm2', business_id: B, user_id: 'u-grace', role: 'staff', display_name: 'Grace Bello' },
  ] as never);
  charger = await product(B, { name: 'Charger', opening_qty: 10, cost_price_kobo: 300_000 });    // ₦3,000 each
  cable = await product(B, { name: 'Cable', opening_qty: 20, cost_price_kobo: 50_000 });          // ₦500 each
});
const qty = async (id: string) => (await stockOnHand(B)).get(id) ?? 0;

describe('who can count', () => {
  it('staff need the stock permission', async () => {
    expect([canCount(owner), canCount(mgr), canCount(staff), canCount(plain)]).toEqual([true, true, true, false]);
    await expect(submitCount(B, plain, [{ itemId: charger.id, counted: 10 }])).rejects.toThrow(/cannot count/);
  });
  it('lists only items that keep stock, with what is on hand', async () => {
    await product(B, { name: 'Haircut', kind: 'service', opening_qty: 0 } as never);
    expect((await countableItems(B)).map((x) => [x.item.name, x.onHand])).toEqual([['Cable', 20], ['Charger', 10]]);
  });
});

describe('an owner or manager count', () => {
  it('adjusts the stock at once: missing is a loss at cost, extra is an adjustment', async () => {
    const c = await submitCount(B, owner, [{ itemId: charger.id, counted: 8 }, { itemId: cable.id, counted: 22 }], { note: 'Monthly count' });
    expect(c).toMatchObject({ status: 'applied', counted_items: 2, differ_items: 2, loss_kobo: 600_000, extra_kobo: 100_000, reviewed_by: 'u-owner', counted_by: 'u-owner' });
    expect(await qty(charger.id)).toBe(8);
    expect(await qty(cable.id)).toBe(22);
    const losses = visibleLosses(await db.stock_movements.toArray());
    expect(losses.map((m) => [m.change_qty, m.note, m.unit_cost_kobo])).toEqual([[-2, 'Stock count: missing', 300_000]]);   // shows on the Lost stock screen
    expect(await db.outbox.count()).toBeGreaterThan(0);
  });
  it('can keep the record without changing the stock', async () => {
    const c = await submitCount(B, mgr, [{ itemId: charger.id, counted: 7 }], { adjust: false });
    expect(c.status).toBe('dismissed');
    expect(await qty(charger.id)).toBe(10);
  });
  it('items left out are not counted, and nothing moves when everything matches', async () => {
    const c = await submitCount(B, owner, [{ itemId: charger.id, counted: 10 }]);
    expect(c).toMatchObject({ status: 'applied', counted_items: 1, differ_items: 0, loss_kobo: 0, extra_kobo: 0 });
    expect(await qty(cable.id)).toBe(20);
    expect((await db.stock_movements.toArray()).filter((m) => m.reference_id === c.id)).toHaveLength(0);
  });
  it('checks what was entered', async () => {
    await expect(submitCount(B, owner, [])).rejects.toThrow(/at least one/);
    await expect(submitCount(B, owner, [{ itemId: charger.id, counted: -1 }])).rejects.toThrow(/below zero/);
    await expect(submitCount(B, owner, [{ itemId: charger.id, counted: Number.NaN }])).rejects.toThrow(/below zero/);
    await expect(submitCount(B, owner, [{ itemId: 'nope', counted: 1 }])).rejects.toThrow(/no longer there/);
    await expect(submitCount(B, owner, [{ itemId: charger.id, counted: 1 }], { note: 'x'.repeat(301) })).rejects.toThrow(/300/);
  });
  it('handles part units like kilograms', async () => {
    const rice = await product(B, { name: 'Rice', base_unit: 'kg', opening_qty: 12.5, cost_price_kobo: 100_000 });
    const c = await submitCount(B, owner, [{ itemId: rice.id, counted: 12.25 }]);
    expect(diffOf(c.lines[0])).toBe(-0.25);
    expect(valueOf(c.lines[0])).toBe(25_000);
    expect(await qty(rice.id)).toBe(12.25);
  });
});

describe('a staff count', () => {
  it('waits for review and changes nothing until then', async () => {
    const c = await submitCount(B, staff, [{ itemId: charger.id, counted: 9 }]);
    expect(c).toMatchObject({ status: 'pending', reviewed_by: null, counted_by: 'u-grace' });
    expect(await qty(charger.id)).toBe(10);
  });
  it('a count with no differences needs no review', async () => {
    expect((await submitCount(B, staff, [{ itemId: charger.id, counted: 10 }])).status).toBe('applied');
  });
  it('the owner adjusts only what was found, even if sales happened since', async () => {
    const c = await submitCount(B, staff, [{ itemId: charger.id, counted: 9 }]);
    await db.stock_movements.add({ id: 's1', business_id: B, item_id: charger.id, change_qty: -3, reason: 'sale', unit_cost_kobo: 300_000, reference_id: null, occurred_on: '2026-12-26', note: null, created_at: '', updated_at: '', deleted_at: null, device_id: 'd' } as never);
    expect(await qty(charger.id)).toBe(7);
    await expect(applyCount(c, staff)).rejects.toThrow(/Only the owner or a manager/);
    const done = await applyCount(c, owner);
    expect(done).toMatchObject({ status: 'applied', reviewed_by: 'u-owner' });
    expect(await qty(charger.id)).toBe(6);                      // 7 less the 1 that was found missing
    await expect(applyCount(c, owner)).rejects.toThrow(/already been dealt/);
    await expect(dismissCount(c, owner)).rejects.toThrow(/already been dealt/);
  });
  it('a dismissed count keeps the record but not the stock change', async () => {
    const c = await submitCount(B, staff, [{ itemId: charger.id, counted: 5 }]);
    expect((await dismissCount(c, mgr)).status).toBe('dismissed');
    expect(await qty(charger.id)).toBe(10);
  });
});

describe('seeing counts', () => {
  it('the owner sees everyone’s counts, staff see their own', async () => {
    await submitCount(B, staff, [{ itemId: charger.id, counted: 9 }]);
    await submitCount(B, owner, [{ itemId: cable.id, counted: 20 }]);
    expect((await listCounts(B, owner)).map((c) => c.name).sort()).toEqual(['Anthony', 'Grace']);
    expect((await listCounts(B, staff)).map((c) => c.name)).toEqual(['Grace']);
  });
});
