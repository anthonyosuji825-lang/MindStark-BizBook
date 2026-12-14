import { db, reverseRow, saveRow, stamp, todayLagos } from './db';
import { weightedAverageCost } from './money';
import type {
  Item, ItemUnit, Kobo, PaymentMethod, Purchase, StockMovement, Uuid,
} from './types';

// Restocking adds stock AND keeps the item's cost honest.
// Cost is a weighted average, so a price change (say cement going up) is blended in
// instead of distorting profit. Past sales keep the cost they were sold at.

const alive = <T extends { deleted_at: string | null }>(rows: T[]): T[] =>
  rows.filter((r) => !r.deleted_at);

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export interface RestockInput {
  item: Item;
  unitName: string;            // the item's base unit, or a pack such as "carton"
  quantity: number;            // how many of that unit were bought
  unitCostKobo: Kobo;          // cost of ONE of that unit (one carton, not one piece)
  method: PaymentMethod;
}

export async function recordPurchase(businessId: Uuid, input: RestockInput): Promise<Purchase> {
  if (!(input.quantity > 0)) throw new Error('Enter how many you bought.');
  if (!(input.unitCostKobo > 0)) throw new Error('Enter what you paid for each one.');

  return db.transaction(
    'rw',
    [db.items, db.item_units, db.purchases, db.stock_movements, db.outbox, db.meta],
    async () => {
      const item = await db.items.get(input.item.id);
      if (!item) throw new Error('That item could not be found.');

      let factor = 1;
      if (input.unitName !== item.base_unit) {
        const unit = await db.item_units
          .where('item_id').equals(item.id)
          .filter((u) => u.unit_name === input.unitName && !u.deleted_at)
          .first();
        if (!unit) throw new Error(`"${input.unitName}" is not set up for this item.`);
        factor = unit.factor_to_base;
      }

      const baseQty = round3(input.quantity * factor);
      const costPerBase = Math.round(input.unitCostKobo / factor);

      const history = alive(await db.stock_movements.where('item_id').equals(item.id).toArray());
      const onHand = history.reduce((sum, m) => sum + m.change_qty, 0);
      const newCost = weightedAverageCost(onHand, item.cost_price_kobo, baseQty, costPerBase);

      const today = todayLagos();
      const purchase = await saveRow(
        'purchases',
        await stamp<Purchase>(businessId, {
          item_id: item.id,
          supplier: null,
          unit_name: input.unitName,
          quantity: input.quantity,
          unit_cost_kobo: input.unitCostKobo,
          total_kobo: Math.round(input.quantity * input.unitCostKobo),
          occurred_on: today,
          method: input.method,
          reverses_id: null,
        }),
      );
      await saveRow(
        'stock_movements',
        await stamp<StockMovement>(businessId, {
          item_id: item.id,
          change_qty: baseQty,
          reason: 'purchase',
          unit_cost_kobo: costPerBase,
          reference_id: purchase.id,
          occurred_on: today,
          note: null,
        }),
      );
      await saveRow('items', { ...item, cost_price_kobo: newCost });
      return purchase;
    },
  );
}

/**
 * Rebuild the average cost by replaying the stock history in order.
 * Purchases that were undone are ignored. Returns null if there is no cost history.
 */
async function replayAverageCost(itemId: Uuid): Promise<Kobo | null> {
  const moves = alive(await db.stock_movements.where('item_id').equals(itemId).toArray())
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const undone = new Set(
    moves
      .filter((m) => m.reason === 'adjustment' && m.note === 'restock undone')
      .map((m) => m.reference_id),
  );
  let qty = 0;
  let cost: Kobo | null = null;
  for (const m of moves) {
    if (m.reference_id && undone.has(m.reference_id)) continue;
    const addsCost =
      m.change_qty > 0 && (m.reason === 'purchase' || m.reason === 'opening') && m.unit_cost_kobo !== null;
    if (addsCost) cost = weightedAverageCost(qty, cost, m.change_qty, m.unit_cost_kobo as number);
    qty += m.change_qty;
  }
  return cost;
}

/** Undo a restock: opposite purchase entry, opposite stock entry, cost recalculated. */
export async function undoPurchase(businessId: Uuid, purchase: Purchase): Promise<void> {
  await db.transaction(
    'rw',
    [db.items, db.purchases, db.stock_movements, db.outbox, db.meta],
    async () => {
      const already = await db.purchases
        .where('item_id').equals(purchase.item_id)
        .filter((p) => p.reverses_id === purchase.id)
        .count();
      if (already > 0) return;

      await reverseRow<Purchase>('purchases', purchase as unknown as Purchase & Record<string, unknown>);

      const originals = await db.stock_movements
        .where('item_id').equals(purchase.item_id)
        .filter((m) => m.reference_id === purchase.id && m.reason === 'purchase' && m.change_qty > 0)
        .toArray();
      for (const m of originals) {
        await saveRow(
          'stock_movements',
          await stamp<StockMovement>(businessId, {
            item_id: m.item_id,
            change_qty: -m.change_qty,
            reason: 'adjustment',
            unit_cost_kobo: m.unit_cost_kobo,
            reference_id: purchase.id,
            occurred_on: todayLagos(),
            note: 'restock undone',
          }),
        );
      }

      // If the item has no other cost history, its cost is left as it is (edit it by hand).
      const rebuilt = await replayAverageCost(purchase.item_id);
      const item = await db.items.get(purchase.item_id);
      if (item && rebuilt !== null) await saveRow('items', { ...item, cost_price_kobo: rebuilt });
    },
  );
}

/** Let an item be bought by a bigger pack, e.g. 1 carton = 24 pieces. */
export async function addItemUnit(
  businessId: Uuid,
  item: Item,
  unitName: string,
  factorToBase: number,
): Promise<ItemUnit> {
  const name = unitName.trim();
  if (!name) throw new Error('Enter the name of the pack, for example carton.');
  if (name.toLowerCase() === item.base_unit.toLowerCase()) {
    throw new Error(`That is already the unit you sell by (${item.base_unit}).`);
  }
  if (!(factorToBase > 0)) throw new Error(`Enter how many ${item.base_unit} are in one ${name}.`);

  return db.transaction('rw', [db.item_units, db.outbox, db.meta], async () => {
    const existing = await db.item_units
      .where('item_id').equals(item.id)
      .filter((u) => !u.deleted_at && u.unit_name.toLowerCase() === name.toLowerCase())
      .count();
    if (existing > 0) throw new Error(`${name} is already set up for this item.`);
    return saveRow(
      'item_units',
      await stamp<ItemUnit>(businessId, {
        item_id: item.id,
        unit_name: name,
        factor_to_base: factorToBase,
        sell_price_kobo: null,
      }),
    );
  });
}