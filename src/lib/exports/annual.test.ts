import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/db';
import { recordSale } from '../../db/actions';
import { addExpense } from '../../db/expenses';
import { voidSale } from '../../db/voidSale';
import { todayLagos } from '../../db/db';
import { collectReport } from './collect';
import { makeBusiness, product, resetDb } from '../../test/helpers';

const B = 'biz-1';
beforeEach(async () => { await resetDb(); await makeBusiness(B); });

describe('annual summary', () => {
  it('has one entry per month, totals match, and builds a PDF without the sale list', async () => {
    const item = await product(B, { opening_qty: 100 });
    for (let m = 1; m <= 3; m += 1) {
      const sale = await recordSale(B, { lines: [{ item, quantity: m, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: m * 500_000, method: 'cash' });
      await db.sales.update(sale.id, { occurred_on: `2026-0${m}-15` });
    }
    await addExpense(B, 'Rent', 100_000);
    const biz = (await db.businesses.get(B))!;
    const data = await collectReport(biz, '2026-01-01', '2026-12-31', { summary: true });
    expect(data.summary).toBe(true);
    expect(data.months.length).toBe(12);
    expect(data.seriesUnit).toBe('month');
    expect(data.months.slice(0, 3).map((m) => m.sales)).toEqual([500_000, 1_000_000, 1_500_000]);
    expect(data.months.reduce((a, m) => a + m.sales, 0)).toBe(data.profit.sales);
    const { buildReportPdf } = await import('./pdf');
    const file = await buildReportPdf(data);
    expect(file.name).toMatch(/annual-summary-2026\.pdf$/);
    const full = await buildReportPdf(await collectReport(biz, '2026-01-01', '2026-12-31'));
    expect(full.name).toMatch(/report-2026-01-01-to-2026-12-31\.pdf$/);
  }, 30_000);

  it('lists cancelled sales with their reason in the PDF data and still builds', async () => {
    const item = await product(B, { opening_qty: 100 });
    const sale = await recordSale(B, { lines: [{ item, quantity: 1, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: 500_000, method: 'cash' });
    await voidSale(sale, { reason: 'Customer changed mind' });
    const biz = (await db.businesses.get(B))!;
    const day = todayLagos();
    const data = await collectReport(biz, `${day.slice(0, 7)}-01`, `${day.slice(0, 7)}-28`.replace(/-28$/, `-${day.slice(8)}`));
    expect(data.cancelled.map((c) => c.reason)).toEqual(['Customer changed mind']);
    expect(data.cancelledAmount).toBe(500_000);
    const { buildReportPdf } = await import('./pdf');
    expect((await buildReportPdf(data)).size).toBeGreaterThan(1000);
  }, 30_000);
});
