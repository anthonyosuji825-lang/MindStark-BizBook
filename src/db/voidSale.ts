import { db, reverseRow, saveRow, stamp } from './db';
import type { Payment, Sale, SaleLine, StockMovement } from './types';

export const MIN_REASON = 3;

/**
 * Cancels a sale with matching negative records, so it stops counting in sales, profit, stock and the
 * customer's debt. Nothing is deleted: the reason is kept on the cancelling record, and the sale
 * sits in the Archive until someone restores it.
 *
 * `returnStock: false` is for a dispute where the goods did not come back.
 */
export async function voidSale(sale: Sale, opts: { reason: string; returnStock?: boolean }): Promise<void> {
  const reason = opts.reason.trim();
  if (reason.length < MIN_REASON) throw new Error('Say why the sale is being cancelled.');
  const returnStock = opts.returnStock ?? true;

  await db.transaction('rw', [db.sales, db.sale_lines, db.payments, db.stock_movements, db.outbox, db.meta], async () => {
    const done = await db.sales.where('business_id').equals(sale.business_id)
      .filter((s) => s.reverses_id === sale.id).count();
    if (done > 0 || sale.reverses_id) return;

    const reversal = await reverseRow<Sale>('sales', sale as Sale & Record<string, unknown>, { note: reason });

    for (const line of await db.sale_lines.where('sale_id').equals(sale.id).toArray()) {
      const back = await saveRow('sale_lines', await stamp<SaleLine>(sale.business_id, {
        sale_id: reversal.id, item_id: line.item_id, unit_name: line.unit_name,
        quantity: -line.quantity, unit_price_kobo: line.unit_price_kobo, unit_cost_kobo: line.unit_cost_kobo,
        line_total_kobo: -line.line_total_kobo, staff_id: line.staff_id, commission_kobo: -line.commission_kobo,
      }));
      if (!returnStock) continue;
      // Put the goods back only if this line took them out.
      const moves = await db.stock_movements.where('business_id').equals(sale.business_id)
        .filter((m) => m.reference_id === line.id).toArray();
      for (const m of moves) {
        await saveRow('stock_movements', await stamp<StockMovement>(sale.business_id, {
          item_id: m.item_id, change_qty: -m.change_qty, reason: 'return', unit_cost_kobo: m.unit_cost_kobo,
          reference_id: back.id, occurred_on: sale.occurred_on, note: 'Sale cancelled',
        }));
      }
    }

    const paid = await db.payments.where('business_id').equals(sale.business_id)
      .filter((p) => p.sale_id === sale.id && !p.reverses_id && !p.deleted_at).toArray();
    for (const p of paid) {
      await reverseRow<Payment>('payments', { ...p, sale_id: reversal.id, reverses_id: p.id } as Payment & Record<string, unknown>);
    }
  });
}
