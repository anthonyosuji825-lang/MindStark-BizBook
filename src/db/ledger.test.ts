import { beforeEach, describe, expect, it } from 'vitest';
import { db, todayLagos } from './db';
import { recordSale, stockOnHand } from './actions';
import { voidSale } from './voidSale';
import {
  balanceOf, creditLimitProblem, customerBalances, normalizeNigerianPhone, recordDebtPayment, reminderMessage,
  whatsappLink, writeOffDebt,
} from './debts';
import { periodRange, profitAndLoss } from './reports';
import { recordPurchase, undoPurchase } from './restock';
import { undoStockLoss, visibleLosses, writeOffStock } from './lostStock';
import { addDrawing, addExpense, undoExpense, visibleExpenses } from './expenses';
import { customer, makeBusiness, product, resetDb } from '../test/helpers';

const B = 'biz-1';
const today = () => todayLagos();
const report = () => profitAndLoss(B, today(), today());

beforeEach(async () => {
  await resetDb();
  await makeBusiness(B);
});

describe('selling', () => {
  it('a cash sale reduces stock and records the payment', async () => {
    const item = await product(B);
    const sale = await recordSale(B, { lines: [{ item, quantity: 2, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: 1_000_000, method: 'cash' });
    expect(sale.total_kobo).toBe(1_000_000);
    expect((await stockOnHand(B)).get(item.id)).toBe(8);
    expect(await db.payments.count()).toBe(1);
    expect(await db.outbox.count()).toBeGreaterThan(0);
  });

  it('rejects bad input without writing anything', async () => {
    const item = await product(B);
    const c = await customer(B);
    const ok = { item, quantity: 1, unit_price_kobo: 500_000 };
    await expect(recordSale(B, { lines: [], customerId: null, paid_kobo: 0, method: 'cash' })).rejects.toThrow();
    await expect(recordSale(B, { lines: [{ ...ok, quantity: 0 }], customerId: null, paid_kobo: 0, method: 'cash' })).rejects.toThrow();
    await expect(recordSale(B, { lines: [{ ...ok, unit_price_kobo: 0 }], customerId: null, paid_kobo: 0, method: 'cash' })).rejects.toThrow();
    await expect(recordSale(B, { lines: [ok], customerId: null, paid_kobo: 600_000, method: 'cash' })).rejects.toThrow(/more than the total/);
    await expect(recordSale(B, { lines: [ok], customerId: null, paid_kobo: 100_000, method: 'cash' })).rejects.toThrow(/customer/i);
    await expect(recordSale(B, { lines: [ok], customerId: c.id, paid_kobo: -1, method: 'cash' })).rejects.toThrow();
    expect(await db.sales.count()).toBe(0);
    expect(await db.stock_movements.count()).toBe(1); // only the opening stock
  });

  it('a credit sale creates a debt, part payment reduces it', async () => {
    const item = await product(B);
    const c = await customer(B);
    await recordSale(B, { lines: [{ item, quantity: 2, unit_price_kobo: 500_000 }], customerId: c.id, paid_kobo: 400_000, method: 'cash' });
    expect(await balanceOf(c.id)).toBe(600_000);
    expect((await customerBalances(B)).get(c.id)).toBe(600_000);
  });

  it('service items never touch stock', async () => {
    const svc = await product(B, { name: 'Repair', kind: 'service', opening_qty: 0 });
    await recordSale(B, { lines: [{ item: svc, quantity: 1, unit_price_kobo: 200_000 }], customerId: null, paid_kobo: 200_000, method: 'cash' });
    expect((await stockOnHand(B)).get(svc.id) ?? 0).toBe(0);
  });

  it('handles fractional quantities exactly', async () => {
    const item = await product(B, { base_unit: 'kg', opening_qty: 10, sell_price_kobo: 100_000 });
    const sale = await recordSale(B, { lines: [{ item, quantity: 2.5, unit_price_kobo: 100_000 }], customerId: null, paid_kobo: 250_000, method: 'cash' });
    expect(sale.total_kobo).toBe(250_000);
    expect((await stockOnHand(B)).get(item.id)).toBe(7.5);
  });

  it('keeps businesses separate', async () => {
    await makeBusiness('biz-2', 'Other');
    const a = await product(B);
    await product('biz-2', { name: 'Other thing' });
    await recordSale(B, { lines: [{ item: a, quantity: 1, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: 500_000, method: 'cash' });
    expect((await profitAndLoss('biz-2', today(), today())).sales).toBe(0);
    expect((await report()).sales).toBe(500_000);
  });
});

describe('voiding a sale', () => {
  it('restores stock and debt, and is safe to run twice', async () => {
    const item = await product(B);
    const c = await customer(B);
    const sale = await recordSale(B, { lines: [{ item, quantity: 3, unit_price_kobo: 500_000 }], customerId: c.id, paid_kobo: 500_000, method: 'cash' });
    expect(await balanceOf(c.id)).toBe(1_000_000);
    await voidSale(sale, { reason: 'test' });
    await voidSale(sale, { reason: 'test' });
    expect((await stockOnHand(B)).get(item.id)).toBe(10);
    expect(await balanceOf(c.id)).toBe(0);
    const r = await report();
    expect(r.sales).toBe(0);
    expect(r.cashIn).toBe(0);
  });
});

describe('debts', () => {
  it('collects, refuses overpayment and writes off', async () => {
    const item = await product(B);
    const c = await customer(B);
    await recordSale(B, { lines: [{ item, quantity: 2, unit_price_kobo: 500_000 }], customerId: c.id, paid_kobo: 0, method: 'cash' });
    await recordDebtPayment(B, c.id, 300_000, 'transfer');
    expect(await balanceOf(c.id)).toBe(700_000);
    await expect(recordDebtPayment(B, c.id, 800_000, 'cash')).rejects.toThrow(/only owes/);
    await expect(recordDebtPayment(B, c.id, 0, 'cash')).rejects.toThrow();
    await expect(writeOffDebt(B, c.id, 900_000, 'x')).rejects.toThrow(/only owes/);
    await writeOffDebt(B, c.id, 700_000, 'ran away');
    expect(await balanceOf(c.id)).toBe(0);
    const r = await report();
    expect(r.badDebt).toBe(700_000);
    expect(r.debtsCollected).toBe(300_000);
  });

  it('warns when the credit limit would be passed', async () => {
    const c = await customer(B);
    await db.customers.put({ ...c, credit_limit_kobo: 1_000_000 });
    expect(await creditLimitProblem(c.id, 900_000)).toBeNull();
    expect(await creditLimitProblem(c.id, 1_100_000)).toMatch(/over their limit/);
  });

  it('normalises Nigerian phone numbers', () => {
    expect(normalizeNigerianPhone('08031234567')).toBe('2348031234567');
    expect(normalizeNigerianPhone('+234 803 123 4567')).toBe('2348031234567');
    expect(normalizeNigerianPhone('2348031234567')).toBe('2348031234567');
    expect(normalizeNigerianPhone('123')).toBeNull();
    expect(normalizeNigerianPhone('')).toBeNull();
  });

  it('builds a reminder and a WhatsApp link', () => {
    const msg = reminderMessage('Ada', 'Test Shop', 500_000);
    expect(msg).toContain('Ada');
    expect(msg).toContain('Test Shop');
    const link = whatsappLink('08031234567', msg);
    expect(link).toContain('wa.me/2348031234567');
    expect(whatsappLink('abc', msg)).toBeNull();
  });
});

describe('profit and loss', () => {
  it('works out net profit from sales, cost, expenses and losses', async () => {
    const item = await product(B); // sell 5000, cost 3000
    await recordSale(B, { lines: [{ item, quantity: 4, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: 2_000_000, method: 'cash' });
    await addExpense(B, 'Transport', 100_000);
    await writeOffStock(B, item, 1, 'Damaged');
    const r = await report();
    expect(r.sales).toBe(2_000_000);
    expect(r.costOfGoods).toBe(1_200_000);
    expect(r.grossProfit).toBe(800_000);
    expect(r.expenses).toBe(100_000);
    expect(r.stockLoss).toBe(300_000);
    expect(r.netProfit).toBe(400_000);
    expect(r.isEstimate).toBe(false);
  });

  it('drawings never reduce profit', async () => {
    const item = await product(B);
    await recordSale(B, { lines: [{ item, quantity: 1, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: 500_000, method: 'cash' });
    const before = (await report()).netProfit;
    await addDrawing(B, 100_000);
    const r = await report();
    expect(r.netProfit).toBe(before);
    expect(r.drawings).toBe(100_000);
  });

  it('flags an estimate when the cost is unknown', async () => {
    const item = await product(B, { cost_price_kobo: null });
    await recordSale(B, { lines: [{ item, quantity: 1, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: 500_000, method: 'cash' });
    expect((await report()).isEstimate).toBe(true);
  });

  it('a sold-below-cost item shows in lossItems', async () => {
    const item = await product(B);
    await recordSale(B, { lines: [{ item, quantity: 1, unit_price_kobo: 200_000 }], customerId: null, paid_kobo: 200_000, method: 'cash' });
    expect((await report()).lossItems.length).toBe(1);
  });

  it('periodRange starts weeks on Monday and months on the 1st', () => {
    expect(periodRange('today', '2026-12-16')).toEqual({ from: '2026-12-16', to: '2026-12-16' });
    expect(periodRange('week', '2026-12-16').from).toBe('2026-12-14'); // Wed -> Mon
    expect(periodRange('week', '2026-12-20').from).toBe('2026-12-14'); // Sun -> Mon
    expect(periodRange('month', '2026-12-16').from).toBe('2026-12-01');
  });
});

describe('restock and losses', () => {
  it('averages cost and undoing restores it', async () => {
    const item = await product(B); // 10 @ 3000
    const p = await recordPurchase(B, { item, unitName: 'piece', quantity: 10, unitCostKobo: 500_000, method: 'cash' });
    expect((await db.items.get(item.id))!.cost_price_kobo).toBe(400_000);
    expect((await stockOnHand(B)).get(item.id)).toBe(20);
    await undoPurchase(B, p);
    await undoPurchase(B, p); // twice is safe
    expect((await stockOnHand(B)).get(item.id)).toBe(10);
    expect((await db.items.get(item.id))!.cost_price_kobo).toBe(300_000);
    await expect(recordPurchase(B, { item, unitName: 'piece', quantity: 0, unitCostKobo: 1, method: 'cash' })).rejects.toThrow();
    await expect(recordPurchase(B, { item, unitName: 'piece', quantity: 1, unitCostKobo: 0, method: 'cash' })).rejects.toThrow();
  });

  it('cannot lose more than is on hand, and a loss can be undone once', async () => {
    const item = await product(B);
    await expect(writeOffStock(B, item, 11, 'Expired')).rejects.toThrow(/only have 10/);
    await expect(writeOffStock(B, item, 0, 'Expired')).rejects.toThrow();
    const loss = await writeOffStock(B, item, 4, 'Expired');
    expect((await stockOnHand(B)).get(item.id)).toBe(6);
    expect(visibleLosses(await db.stock_movements.toArray()).length).toBe(1);
    await undoStockLoss(B, loss);
    await undoStockLoss(B, loss);
    expect((await stockOnHand(B)).get(item.id)).toBe(10);
    expect(visibleLosses(await db.stock_movements.toArray()).length).toBe(0);
    expect((await report()).stockLoss).toBe(0);
  });
});

describe('expenses', () => {
  it('validates, undoes once and hides undone rows', async () => {
    await expect(addExpense(B, '  ', 100)).rejects.toThrow();
    await expect(addExpense(B, 'Rent', 0)).rejects.toThrow();
    const e = await addExpense(B, 'Rent', 500_000);
    await undoExpense(B, e);
    await undoExpense(B, e);
    expect(await db.expenses.count()).toBe(2);
    expect(visibleExpenses(await db.expenses.toArray()).length).toBe(0);
    expect((await report()).expenses).toBe(0);
    await expect(addDrawing(B, 0)).rejects.toThrow();
  });
});
