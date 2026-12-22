import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { recordSale, stockOnHand } from './actions';
import { voidSale } from './voidSale';
import { cancelledBetween, listArchive, restoreSale, restoredFrom } from './archive';
import { dailySummary, summaryText } from './summary';
import { balanceOf } from './debts';
import { profitAndLoss } from './reports';
import { todayLagos } from './db';
import { customer, makeBusiness, product, resetDb } from '../test/helpers';

const B = 'biz-1';
const report = () => profitAndLoss(B, todayLagos(), todayLagos());

beforeEach(async () => { await resetDb(); await makeBusiness(B); });

async function creditSale(qty = 3) {
  const item = await product(B);
  const c = await customer(B);
  const sale = await recordSale(B, { lines: [{ item, quantity: qty, unit_price_kobo: 500_000 }], customerId: c.id, paid_kobo: 500_000, method: 'cash' });
  return { item, c, sale };
}

describe('cancelling into the archive', () => {
  it('needs a reason and writes nothing without one', async () => {
    const { sale } = await creditSale();
    await expect(voidSale(sale, { reason: '  ' })).rejects.toThrow(/why/i);
    expect(await db.sales.count()).toBe(1);
  });

  it('takes the sale out of sales, profit, stock and debt, and keeps the reason', async () => {
    const { item, c, sale } = await creditSale();
    await voidSale(sale, { reason: 'Customer returned the goods' });
    expect((await report()).sales).toBe(0);
    expect((await stockOnHand(B)).get(item.id)).toBe(10);
    expect(await balanceOf(c.id)).toBe(0);
    const [entry] = await listArchive(B);
    expect(entry.reason).toBe('Customer returned the goods');
    expect(entry.sale.id).toBe(sale.id);
    expect(entry.goodsReturned).toBe(true);
    expect(entry.restoredAs).toBeNull();
  });

  it('can leave stock alone when the goods did not come back', async () => {
    const { item, sale } = await creditSale();
    await voidSale(sale, { reason: 'Dispute, goods not returned', returnStock: false });
    expect((await stockOnHand(B)).get(item.id)).toBe(7);
    expect((await listArchive(B))[0].goodsReturned).toBe(false);
  });

  it('cancelling twice does not archive it twice', async () => {
    const { sale } = await creditSale();
    await voidSale(sale, { reason: 'Mistake' });
    await voidSale(sale, { reason: 'Mistake again' });
    expect((await listArchive(B)).length).toBe(1);
  });
});

describe('restoring from the archive', () => {
  it('counts again exactly as before, with the original day, prices, payment and debt', async () => {
    const { item, c, sale } = await creditSale();
    const before = await report();
    await voidSale(sale, { reason: 'Dispute' });
    const fresh = await restoreSale(sale, 'Customer has paid');
    expect(fresh.occurred_on).toBe(sale.occurred_on);
    expect(fresh.total_kobo).toBe(sale.total_kobo);
    const after = await report();
    expect(after.sales).toBe(before.sales);
    expect(after.costOfGoods).toBe(before.costOfGoods);
    expect(after.netProfit).toBe(before.netProfit);
    expect(after.cashIn).toBe(before.cashIn);
    expect((await stockOnHand(B)).get(item.id)).toBe(7);
    expect(await balanceOf(c.id)).toBe(1_000_000);
  });

  it('keeps the history: archived entry shows who, why, and that it was restored', async () => {
    const { sale } = await creditSale();
    await voidSale(sale, { reason: 'Dispute' });
    const fresh = await restoreSale(sale, 'Settled');
    const [entry] = await listArchive(B);
    expect(entry.reason).toBe('Dispute');
    expect(entry.restoredAs?.id).toBe(fresh.id);
    expect(entry.restoreNote).toBe('Settled');
    expect(restoredFrom(fresh)).toEqual({ id: sale.id, note: 'Settled' });
  });

  it('cannot be restored twice, or without a note, or if it was never cancelled', async () => {
    const { sale } = await creditSale();
    await expect(restoreSale(sale, 'x reason')).rejects.toThrow(/not in the Archive/);
    await voidSale(sale, { reason: 'Dispute' });
    await expect(restoreSale(sale, ' ')).rejects.toThrow(/why/i);
    await restoreSale(sale, 'Settled');
    await expect(restoreSale(sale, 'Again')).rejects.toThrow(/already been restored/);
    expect((await report()).sales).toBe(1_500_000);
  });

  it('is refused when the goods have been sold since', async () => {
    const { item, sale } = await creditSale(8);
    await voidSale(sale, { reason: 'Returned' });
    await recordSale(B, { lines: [{ item, quantity: 5, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: 2_500_000, method: 'cash' });
    await expect(restoreSale(sale, 'Settled')).rejects.toThrow(/Not enough .* needs 8 and you have 5/);
    expect((await listArchive(B))[0].restoredAs).toBeNull();
    expect((await report()).sales).toBe(2_500_000);
  });

  it('does not take stock out again if the goods never came back', async () => {
    const { item, sale } = await creditSale();
    await voidSale(sale, { reason: 'Dispute', returnStock: false });
    await restoreSale(sale, 'Settled');
    expect((await stockOnHand(B)).get(item.id)).toBe(7);
  });

  it('a restored sale can be cancelled again, and shows in the archive again', async () => {
    const { sale } = await creditSale();
    await voidSale(sale, { reason: 'First' });
    const fresh = await restoreSale(sale, 'Settled');
    await voidSale(fresh, { reason: 'Second' });
    expect((await report()).sales).toBe(0);
    const list = await listArchive(B);
    expect(list.map((e) => e.reason).sort()).toEqual(['First', 'Second']);
  });
});

describe('cancelled sales in the summaries', () => {
  it('daily summary lists the cancelled sale with its reason, and the WhatsApp text says so', async () => {
    const { sale } = await creditSale();
    await recordSale(B, { lines: [{ item: (await db.items.toArray())[0], quantity: 1, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: 500_000, method: 'cash' });
    await voidSale(sale, { reason: 'Customer returned the goods' });
    const s = await dailySummary(B);
    expect(s.cancelled.count).toBe(1);
    expect(s.cancelled.amount).toBe(1_500_000);
    expect(s.cancelled.rows[0].reason).toBe('Customer returned the goods');
    const text = summaryText('Shop', s);
    expect(text).toContain('Cancelled sales: 1');
    expect(text).toContain('Customer returned the goods');
    expect(s.report.sales).toBe(500_000);
  });

  it('a quiet day has no cancelled section; restored sales are listed but not counted as still out', async () => {
    expect(summaryText('Shop', await dailySummary(B))).not.toContain('Cancelled');
    const { sale } = await creditSale();
    await voidSale(sale, { reason: 'Dispute' });
    await restoreSale(sale, 'Settled');
    const c = await cancelledBetween(B, todayLagos(), todayLagos());
    expect(c.count).toBe(1);
    expect(c.stillOut).toBe(0);
    expect(c.amount).toBe(0);
  });

  it('a month counts every cancelled sale in it; other months do not', async () => {
    const { sale } = await creditSale();
    await voidSale(sale, { reason: 'Mistake' });
    const c = await cancelledBetween(B, '2000-01-01', '2000-01-31');
    expect(c.count).toBe(0);
    const m = todayLagos().slice(0, 7);
    expect((await cancelledBetween(B, `${m}-01`, `${m}-31`)).count).toBe(1);
  });
});
