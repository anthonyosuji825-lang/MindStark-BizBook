// The end-of-day cash check. The sums are the same as before; what is new is that every count is kept,
// with who counted and what the gap was, so the owner can see it from their own phone.
import { db, saveRow, stamp } from './db';
import { formatNaira, nairaToKobo } from './money';
import type { CashCount, IsoDate, Member, Uuid } from './types';

/** What the day's records say went in and out of the drawer. An expense with no method recorded is counted as cash. */
export async function cashMovement(businessId: Uuid, date: IsoDate): Promise<{ cashIn: number; cashOut: number }> {
  const today = <T extends { occurred_on: string; deleted_at?: string | null }>(rows: T[]) => rows.filter((r) => r.occurred_on === date && !r.deleted_at);
  const payments = today(await db.payments.where('business_id').equals(businessId).toArray());
  const expenses = today(await db.expenses.where('business_id').equals(businessId).toArray());
  const purchases = today(await db.purchases.where('business_id').equals(businessId).toArray());
  return {
    cashIn: payments.filter((p) => p.method === 'cash').reduce((a, p) => a + p.amount_kobo, 0),
    cashOut: expenses.filter((e) => !e.method || e.method === 'cash').reduce((a, e) => a + e.amount_kobo, 0)
      + purchases.filter((p) => p.method === 'cash').reduce((a, p) => a + p.total_kobo, 0),
  };
}

export const expectedCash = (opening: number, cashIn: number, cashOut: number, taken: number) => opening + cashIn - cashOut - taken;

/** The cash left in the drawer after the last count before this day: a good starting figure, the person can change it. */
export async function suggestedOpening(businessId: Uuid, date: IsoDate): Promise<number | null> {
  const before = (await db.cash_counts.where('business_id').equals(businessId).toArray())
    .filter((c) => !c.deleted_at && c.count_date < date)
    .sort((a, b) => b.count_date.localeCompare(a.count_date) || b.created_at.localeCompare(a.created_at))[0];
  return before ? Math.max(0, before.counted_kobo - before.taken_kobo) : null;
}

export interface CountInput { opening: string; taken: string; counted: string; note?: string }

/** Save a count. Amounts are in naira as typed; the sums use the day's records as they are right now. */
export async function saveCount(businessId: Uuid, me: Pick<Member, 'user_id'>, date: IsoDate, input: CountInput): Promise<CashCount> {
  const opening = nairaToKobo(input.opening.trim() || '0');
  const taken = nairaToKobo(input.taken.trim() || '0');
  const counted = nairaToKobo(input.counted.trim());
  if (opening === null || taken === null || counted === null || input.counted.trim() === '') throw new Error('Enter the amounts as numbers.');
  if (opening < 0 || taken < 0 || counted < 0) throw new Error('Amounts cannot be below zero.');
  const note = input.note?.trim() || null;
  if (note && note.length > 200) throw new Error('Keep the note under 200 letters.');
  const { cashIn, cashOut } = await cashMovement(businessId, date);
  const expected = expectedCash(opening, cashIn, cashOut, taken);
  const row = await stamp<CashCount>(businessId, {
    count_date: date, opening_kobo: opening, taken_kobo: taken, counted_kobo: counted, cash_in_kobo: cashIn, cash_out_kobo: cashOut,
    expected_kobo: expected, gap_kobo: counted - expected, note, counted_by: me.user_id, created_by: me.user_id,
  });
  return db.transaction('rw', [db.cash_counts, db.outbox, db.meta], () => saveRow('cash_counts', row));
}

export interface CountView extends CashCount { name: string }

/** Counts for a day, newest first. Staff see only their own; the owner and managers see everyone's. */
export async function countsOn(businessId: Uuid, date: IsoDate, me: Pick<Member, 'role' | 'user_id'>): Promise<CountView[]> {
  const who = new Map((await db.members.where('business_id').equals(businessId).toArray()).map((m) => [m.user_id, m.display_name]));
  return (await db.cash_counts.where('business_id').equals(businessId).toArray())
    .filter((c) => !c.deleted_at && c.count_date === date && (me.role !== 'staff' || c.counted_by === me.user_id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((c) => ({ ...c, name: who.get(c.counted_by)?.split(' ')[0] || 'Someone' }));
}

/** The last count of the day is the one that counts. */
export const latestCount = (counts: CountView[]) => counts[0];

/** "It balances.", "₦2,000 is missing.", "₦500 extra." */
export const gapText = (gap: number) => (gap === 0 ? 'It balances.' : gap < 0 ? `${formatNaira(-gap)} is missing.` : `${formatNaira(gap)} extra.`);

/** "Cash: ₦120,000 counted, ₦2,000 short (Grace)". */
export function cashLine(c: Pick<CountView, 'counted_kobo' | 'gap_kobo' | 'name'>, naira: (k: number) => string): string {
  const gap = c.gap_kobo === 0 ? 'balances' : c.gap_kobo < 0 ? `${naira(-c.gap_kobo)} short` : `${naira(c.gap_kobo)} extra`;
  return `Cash counted: ${naira(c.counted_kobo)}, ${gap} (${c.name})`;
}
