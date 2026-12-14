import { db, saveRow, stamp, todayLagos } from './db';
import type { Item, StockMovement, Uuid } from './types';

// Expired, damaged or stolen stock is recorded as a LOSS instead of quietly disappearing.
// The profit and loss report counts it (valued at what the goods cost).

export const LOSS_REASONS = ['Expired', 'Damaged', 'Stolen or missing', 'Other'] as const;

const alive = <T extends { deleted_at: string | null }>(rows: T[]): T[] =>
  rows.filter((r) => !r.deleted_at);

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export async function writeOffStock(
  businessId: Uuid,
  item: Item,
  quantity: number,
  reason: string,
): Promise<StockMovement> {
  if (!(quantity > 0)) throw new Error('Enter how many were lost.');
  return db.transaction('rw', [db.items, db.stock_movements, db.outbox, db.meta], async () => {
    const fresh = await db.items.get(item.id);
    if (!fresh) throw new Error('That item could not be found.');
    const history = alive(await db.stock_movements.where('item_id').equals(item.id).toArray());
    const onHand = round3(history.reduce((sum, m) => sum + m.change_qty, 0));
    if (quantity > onHand) {
      throw new Error(`You only have ${onHand} ${fresh.base_unit} in stock.`);
    }
    return saveRow(
      'stock_movements',
      await stamp<StockMovement>(businessId, {
        item_id: fresh.id,
        change_qty: -quantity,
        reason: 'write_off',
        unit_cost_kobo: fresh.cost_price_kobo,   // frozen: what the lost goods cost
        reference_id: null,
        occurred_on: todayLagos(),
        note: reason,
      }),
    );
  });
}

/**
 * Undo = an opposite entry on the same day as the original, so reports net to zero.
 * Nothing is deleted.
 */
export async function undoStockLoss(businessId: Uuid, loss: StockMovement): Promise<void> {
  await db.transaction('rw', [db.stock_movements, db.outbox, db.meta], async () => {
    const already = await db.stock_movements
      .where('item_id').equals(loss.item_id)
      .filter((m) => m.reference_id === loss.id && m.reason === 'write_off' && m.change_qty > 0)
      .count();
    if (already > 0) return;
    await saveRow(
      'stock_movements',
      await stamp<StockMovement>(businessId, {
        item_id: loss.item_id,
        change_qty: -loss.change_qty,
        reason: 'write_off',
        unit_cost_kobo: loss.unit_cost_kobo,
        reference_id: loss.id,
        occurred_on: loss.occurred_on,
        note: 'loss undone',
      }),
    );
  });
}

/** Losses that have not been undone, newest first. */
export function visibleLosses(rows: StockMovement[]): StockMovement[] {
  const live = alive(rows);
  const undone = new Set(
    live
      .filter((m) => m.reason === 'write_off' && m.change_qty > 0 && m.reference_id)
      .map((m) => m.reference_id),
  );
  return live
    .filter((m) => m.reason === 'write_off' && m.change_qty < 0 && !undone.has(m.id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}