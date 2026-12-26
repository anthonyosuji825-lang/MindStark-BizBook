import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { recordSale, stockOnHand } from './actions';
import { makeBusiness, product, resetDb } from '../test/helpers';

const B = 'biz-1';
beforeEach(async () => { await resetDb(); await makeBusiness(B); });

const sell = (item: Awaited<ReturnType<typeof product>>, quantity: number) =>
  recordSale(B, { lines: [{ item, quantity, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: 500_000 * quantity, method: 'cash' });

describe('selling more than is in stock', () => {
  it('is refused and writes nothing', async () => {
    const item = await product(B, { opening_qty: 2 });
    await expect(sell(item, 3)).rejects.toThrow(/Only 2/);
    expect(await db.sales.count()).toBe(0);
    expect((await stockOnHand(B)).get(item.id)).toBe(2);
  });
  it('says out of stock at zero and stops going further negative', async () => {
    const item = await product(B, { opening_qty: 1 });
    await sell(item, 1);
    await expect(sell(item, 1)).rejects.toThrow(/out of stock/i);
    expect((await stockOnHand(B)).get(item.id)).toBe(0);
  });
  it('counts the same item on two lines together', async () => {
    const item = await product(B, { opening_qty: 3 });
    await expect(recordSale(B, { lines: [{ item, quantity: 2, unit_price_kobo: 500_000 }, { item, quantity: 2, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: 2_000_000, method: 'cash' })).rejects.toThrow(/Only 3/);
  });
  it('lets services sell freely', async () => {
    const svc = await product(B, { kind: 'service', opening_qty: 0 });
    await expect(sell(svc, 5)).resolves.toBeTruthy();
  });
});
