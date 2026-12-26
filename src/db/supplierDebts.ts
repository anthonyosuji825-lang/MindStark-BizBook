import { db, reverseRow, saveRow, stamp, todayLagos } from './db';
import type { Kobo, PaymentMethod, SupplierDebt, SupplierPayment, Uuid } from './types';

// Money the business owes suppliers. Only the owner and managers use this.
// It is a list of what is owed, not an expense: stock bought on credit already reaches profit when it is sold,
// so paying the supplier must not be counted a second time.

const clean = (s: string) => s.trim().replace(/\s+/g, ' ');

export interface DebtView {
  debt: SupplierDebt;         // the original entry
  supplier: string;
  amount: Kobo;               // what was owed
  paid: Kobo;                 // payments so far, after any that were undone
  balance: Kobo;              // amount - paid
  payments: SupplierPayment[]; // payments still standing, newest first
  cancelled: boolean;
  dueIn: number | null;       // days until due: negative when late, null if no date
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export async function addSupplierDebt(
  businessId: Uuid,
  input: { supplier: string; amount_kobo: Kobo; due_on?: string | null; description?: string },
): Promise<SupplierDebt> {
  const supplier = clean(input.supplier);
  if (!supplier) throw new Error('Type the name of the supplier.');
  if (supplier.length > 80) throw new Error('That supplier name is too long.');
  if (!(input.amount_kobo > 0)) throw new Error('Type how much you owe.');
  const due = input.due_on || null;
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error('Check the due date.');
  const description = clean(input.description ?? '').slice(0, 200) || null;
  return db.transaction('rw', [db.supplier_debts, db.outbox, db.meta], async () =>
    saveRow('supplier_debts', await stamp<SupplierDebt>(businessId, {
      supplier, description, amount_kobo: input.amount_kobo, occurred_on: todayLagos(), due_on: due, reverses_id: null,
    })));
}

export async function paySupplier(
  businessId: Uuid, debtId: Uuid, amount: Kobo, method: PaymentMethod | null = null, note = '',
): Promise<SupplierPayment> {
  if (!(amount > 0)) throw new Error('Type how much you paid.');
  return db.transaction('rw', [db.supplier_debts, db.supplier_payments, db.outbox, db.meta], async () => {
    const view = (await listSupplierDebts(businessId)).find((v) => v.debt.id === debtId);
    if (!view || view.cancelled) throw new Error('That debt could not be found.');
    if (amount > view.balance) throw new Error('That is more than is still owed.');
    return saveRow('supplier_payments', await stamp<SupplierPayment>(businessId, {
      debt_id: debtId, amount_kobo: amount, method, occurred_on: todayLagos(), reverses_id: null, note: clean(note).slice(0, 200) || null,
    }));
  });
}

/** Cancel a debt entered by mistake. Only while nothing has been paid on it. */
export async function cancelSupplierDebt(businessId: Uuid, debtId: Uuid): Promise<void> {
  await db.transaction('rw', [db.supplier_debts, db.supplier_payments, db.outbox, db.meta], async () => {
    const view = (await listSupplierDebts(businessId)).find((v) => v.debt.id === debtId);
    if (!view || view.cancelled) return;
    if (view.payments.length > 0) throw new Error('Undo the payments first, then cancel the debt.');
    await reverseRow<SupplierDebt>('supplier_debts', view.debt as unknown as SupplierDebt & Record<string, unknown>);
  });
}

/** Undo a payment entered by mistake. The debt goes back up by that amount. */
export async function undoSupplierPayment(businessId: Uuid, payment: SupplierPayment): Promise<void> {
  await db.transaction('rw', [db.supplier_payments, db.outbox, db.meta], async () => {
    const done = await db.supplier_payments.where('debt_id').equals(payment.debt_id).filter((p) => p.reverses_id === payment.id).count();
    if (done > 0) return;
    await reverseRow<SupplierPayment>('supplier_payments', payment as unknown as SupplierPayment & Record<string, unknown>);
  });
  void businessId;
}

/** Every debt with what has been paid, newest first. Cancelled debts are included, marked cancelled. */
export async function listSupplierDebts(businessId: Uuid, today = todayLagos()): Promise<DebtView[]> {
  const debts = (await db.supplier_debts.where('business_id').equals(businessId).toArray()).filter((d) => !d.deleted_at);
  const pays = (await db.supplier_payments.where('business_id').equals(businessId).toArray()).filter((p) => !p.deleted_at);
  const reversed = new Set(debts.filter((d) => d.reverses_id).map((d) => d.reverses_id as string));
  const undone = new Set(pays.filter((p) => p.reverses_id).map((p) => p.reverses_id as string));
  return debts
    .filter((d) => !d.reverses_id)
    .map((debt): DebtView => {
      const mine = pays.filter((p) => p.debt_id === debt.id);
      const paid = mine.reduce((sum, p) => sum + p.amount_kobo, 0);
      const cancelled = reversed.has(debt.id);
      const balance = cancelled ? 0 : debt.amount_kobo - paid;
      return {
        debt, supplier: debt.supplier, amount: debt.amount_kobo, paid, balance, cancelled,
        payments: mine.filter((p) => !p.reverses_id && !undone.has(p.id)).sort((a, b) => b.created_at.localeCompare(a.created_at)),
        dueIn: debt.due_on && balance > 0 ? daysBetween(today, debt.due_on) : null,
      };
    })
    .sort((a, b) => b.debt.created_at.localeCompare(a.debt.created_at));
}

export const totalOwed = (views: DebtView[]): Kobo => views.reduce((sum, v) => sum + v.balance, 0);

/** Open debts, the ones due soonest (or already late) first; debts with no date come last. */
export const openDebts = (views: DebtView[]): DebtView[] =>
  views.filter((v) => !v.cancelled && v.balance > 0)
    .sort((a, b) => (a.dueIn ?? 1e9) - (b.dueIn ?? 1e9) || b.balance - a.balance);

export function dueText(dueIn: number | null): string {
  if (dueIn === null) return 'No due date';
  if (dueIn < -1) return `${-dueIn} days late`;
  if (dueIn === -1) return '1 day late';
  if (dueIn === 0) return 'Due today';
  if (dueIn === 1) return 'Due tomorrow';
  return `Due in ${dueIn} days`;
}
