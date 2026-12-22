import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { recordSale, stockOnHand } from './actions';
import { archiveItem, restoreItem } from './items';
import { lowStockItems } from './summary';
import { periodRange, profitAndLoss } from './reports';
import { makeBusiness, product, resetDb } from '../test/helpers';

const B = 'biz-1';

beforeEach(async () => {
  await resetDb();
  await makeBusiness(B);
});

describe('archiving items', () => {
  it('hides the item from live lists but keeps it for past sales', async () => {
    const item = await product(B);
    await recordSale(B, { lines: [{ item, quantity: 2, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: 1_000_000, method: 'cash' });
    await archiveItem(item);

    const live = (await db.items.where('business_id').equals(B).toArray()).filter((i) => !i.deleted_at);
    expect(live.find((i) => i.id === item.id)).toBeUndefined();
    // The record is still there, so a receipt or report can still show its name.
    expect((await db.items.get(item.id))?.name).toBe(item.name);
    expect((await db.items.get(item.id))?.deleted_at).toBeTruthy();
    // Past sales and profit are untouched.
    const { from, to } = periodRange('today');
    const r = await profitAndLoss(B, from, to);
    expect(r.sales).toBe(1_000_000);
    expect((await stockOnHand(B)).get(item.id)).toBe(8);
  });

  it('an archived item no longer counts as low stock, and restoring brings it back', async () => {
    const item = await product(B);
    await db.items.put({ ...item, reorder_level: 50 });
    expect((await lowStockItems(B)).some((i) => i.itemId === item.id)).toBe(true);
    const archived = await archiveItem((await db.items.get(item.id))!);
    expect((await lowStockItems(B)).some((i) => i.itemId === item.id)).toBe(false);
    await restoreItem(archived);
    expect((await db.items.get(item.id))?.deleted_at).toBeNull();
    expect((await lowStockItems(B)).some((i) => i.itemId === item.id)).toBe(true);
  });

  it('queues the change so it syncs', async () => {
    const item = await product(B);
    const before = await db.outbox.count();
    await archiveItem(item);
    expect(await db.outbox.count()).toBeGreaterThan(before);
  });
});
