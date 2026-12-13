import { db, reverseRow, saveRow, stamp, todayLagos } from './db';
import type { Expense, Kobo, OwnerDrawing, Uuid } from './types';

export async function addExpense(
  businessId: Uuid,
  category: string,
  amount: Kobo,
  note: string | null = null,
): Promise<Expense> {
  const clean = category.trim();
  if (!clean) throw new Error('Pick or type what the money was for.');
  if (!(amount > 0)) throw new Error('Type the amount first.');
  return db.transaction('rw', [db.expenses, db.outbox, db.meta], async () =>
    saveRow(
      'expenses',
      await stamp<Expense>(businessId, {
        category: clean,
        amount_kobo: amount,
        occurred_on: todayLagos(),
        method: null,
        reverses_id: null,
        note,
      }),
    ),
  );
}

/**
 * Undo = add an opposite entry. The original is never edited, so the books keep an honest
 * trail. Reports add the two together and get zero.
 */
export async function undoExpense(businessId: Uuid, expense: Expense): Promise<void> {
  await db.transaction('rw', [db.expenses, db.outbox, db.meta], async () => {
    const alreadyUndone = await db.expenses
      .where('business_id')
      .equals(businessId)
      .filter((e) => e.reverses_id === expense.id)
      .count();
    if (alreadyUndone > 0) return;
    await reverseRow<Expense>('expenses', expense as unknown as Expense & Record<string, unknown>);
  });
}

/** Cash or goods the owner took for personal use. Not an expense, never reduces profit. */
export async function addDrawing(
  businessId: Uuid,
  amount: Kobo,
  note: string | null = null,
): Promise<OwnerDrawing> {
  if (!(amount > 0)) throw new Error('Type the amount first.');
  return db.transaction('rw', [db.owner_drawings, db.outbox, db.meta], async () =>
    saveRow(
      'owner_drawings',
      await stamp<OwnerDrawing>(businessId, {
        amount_kobo: amount,
        occurred_on: todayLagos(),
        note,
      }),
    ),
  );
}

/** Expenses that have not been undone, newest first. */
export function visibleExpenses(rows: Expense[]): Expense[] {
  const live = rows.filter((r) => !r.deleted_at);
  const undone = new Set(live.map((r) => r.reverses_id).filter((id): id is string => !!id));
  return live
    .filter((r) => !r.reverses_id && !undone.has(r.id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}