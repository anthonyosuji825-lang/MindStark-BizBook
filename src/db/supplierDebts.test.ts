import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { addSupplierDebt, cancelSupplierDebt, dueText, listSupplierDebts, openDebts, paySupplier, totalOwed, undoSupplierPayment } from './supplierDebts';
import { makeBusiness, resetDb } from '../test/helpers';

const B = 'biz-1';
beforeEach(async () => { await resetDb(); await makeBusiness(B); });

describe('supplier debts', () => {
  it('needs a supplier and an amount', async () => {
    await expect(addSupplierDebt(B, { supplier: ' ', amount_kobo: 100 })).rejects.toThrow(/supplier/i);
    await expect(addSupplierDebt(B, { supplier: 'Dangote', amount_kobo: 0 })).rejects.toThrow(/how much/i);
    expect(await db.supplier_debts.count()).toBe(0);
  });

  it('tracks what is still owed as payments come in', async () => {
    const d = await addSupplierDebt(B, { supplier: 'Mama Ngozi Wholesale', amount_kobo: 5_000_000 });
    await paySupplier(B, d.id, 2_000_000, 'transfer');
    const [v] = await listSupplierDebts(B);
    expect(v.paid).toBe(2_000_000);
    expect(v.balance).toBe(3_000_000);
    await paySupplier(B, d.id, 3_000_000);
    expect(totalOwed(await listSupplierDebts(B))).toBe(0);
    expect(openDebts(await listSupplierDebts(B))).toHaveLength(0);
  });

  it('refuses to pay more than is owed', async () => {
    const d = await addSupplierDebt(B, { supplier: 'X', amount_kobo: 100_000 });
    await expect(paySupplier(B, d.id, 100_001)).rejects.toThrow(/more than/i);
    expect(await db.supplier_payments.count()).toBe(0);
  });

  it('undoing a payment puts the amount back and keeps both rows', async () => {
    const d = await addSupplierDebt(B, { supplier: 'X', amount_kobo: 100_000 });
    const p = await paySupplier(B, d.id, 40_000);
    await undoSupplierPayment(B, p);
    await undoSupplierPayment(B, p); // twice does nothing more
    const [v] = await listSupplierDebts(B);
    expect(v.balance).toBe(100_000);
    expect(v.payments).toHaveLength(0);
    expect(await db.supplier_payments.count()).toBe(2);
  });

  it('cancels a mistake only when nothing was paid', async () => {
    const d = await addSupplierDebt(B, { supplier: 'X', amount_kobo: 100_000 });
    const p = await paySupplier(B, d.id, 10_000);
    await expect(cancelSupplierDebt(B, d.id)).rejects.toThrow(/Undo the payments/);
    await undoSupplierPayment(B, p);
    await cancelSupplierDebt(B, d.id);
    const [v] = await listSupplierDebts(B);
    expect(v.cancelled).toBe(true);
    expect(totalOwed([v])).toBe(0);
    await expect(paySupplier(B, d.id, 1)).rejects.toThrow(/could not be found/);
  });

  it('puts late and soon-due debts first and words the due date', async () => {
    const today = '2026-12-26';
    await addSupplierDebt(B, { supplier: 'Later', amount_kobo: 100, due_on: '2027-01-30' });
    await addSupplierDebt(B, { supplier: 'None', amount_kobo: 100 });
    await addSupplierDebt(B, { supplier: 'Late', amount_kobo: 100, due_on: '2026-12-20' });
    const open = openDebts(await listSupplierDebts(B, today));
    expect(open.map((v) => v.supplier)).toEqual(['Late', 'Later', 'None']);
    expect(dueText(open[0].dueIn)).toBe('6 days late');
    expect(dueText(0)).toBe('Due today');
    expect(dueText(1)).toBe('Due tomorrow');
    expect(dueText(null)).toBe('No due date');
  });
});
