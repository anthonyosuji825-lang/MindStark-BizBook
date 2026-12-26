import Dexie from 'dexie';
import { db, saveRow, stamp, todayLagos } from './db';
import { lineTotal } from './money';
import type {
  Customer, Item, Kobo, Payment, PaymentMethod, Sale, SaleLine, StockMovement, Uuid,
} from './types';

// Every function here writes in ONE transaction, so a crash can never leave a sale
// without its stock movement or payment. Everything is queued for sync automatically.

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

export interface NewItemInput {
  name: string;
  base_unit: string;
  sell_price_kobo: Kobo;
  cost_price_kobo: Kobo | null;     // null = not known yet; profit shows as "estimated"
  opening_qty: number;              // how many the owner has right now
  reorder_level: number | null;
  kind?: 'product' | 'service';   // a service has no stock to count
}

export async function addItem(businessId: Uuid, input: NewItemInput): Promise<Item> {
  const name = input.name.trim();
  if (!name) throw new Error('Please enter the item name.');
  if (input.sell_price_kobo < 0) throw new Error('The selling price cannot be negative.');
  if (input.opening_qty < 0) throw new Error('Stock cannot be negative.');

  return db.transaction('rw', [db.items, db.stock_movements, db.outbox, db.meta], async () => {
    const item = await saveRow(
      'items',
      await stamp<Item>(businessId, {
        kind: input.kind ?? 'product',
        name,
        category: null,
        base_unit: input.base_unit.trim() || 'piece',
        sell_price_kobo: input.sell_price_kobo,
        cost_price_kobo: input.cost_price_kobo,
        tracks_stock: input.kind !== 'service',
        reorder_level: input.reorder_level,
        attrs: {},
      }),
    );
    if (input.opening_qty > 0) {
      await saveRow(
        'stock_movements',
        await stamp<StockMovement>(businessId, {
          item_id: item.id,
          change_qty: input.opening_qty,
          reason: 'opening',
          unit_cost_kobo: input.cost_price_kobo,
          reference_id: null,
          occurred_on: todayLagos(),
          note: null,
        }),
      );
    }
    return item;
  });
}

/** Stock on hand per item, worked out from the stock ledger. */
export async function stockOnHand(businessId: Uuid): Promise<Map<Uuid, number>> {
  const rows = await db.stock_movements
    .where('[business_id+occurred_on]')
    .between([businessId, Dexie.minKey], [businessId, Dexie.maxKey])
    .toArray();
  const totals = new Map<Uuid, number>();
  for (const m of rows) {
    if (m.deleted_at) continue;
    totals.set(m.item_id, (totals.get(m.item_id) ?? 0) + m.change_qty);
  }
  for (const [id, qty] of totals) totals.set(id, Math.round(qty * 1000) / 1000);
  return totals;
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

export async function addCustomer(
  businessId: Uuid,
  name: string,
  phone: string,
): Promise<Customer> {
  const clean = name.trim();
  if (!clean) throw new Error('Please enter the customer name.');
  return db.transaction('rw', [db.customers, db.outbox, db.meta], async () =>
    saveRow(
      'customers',
      await stamp<Customer>(businessId, {
        name: clean,
        phone: phone.trim() || null,
        notes: null,
        credit_limit_kobo: null,
      }),
    ),
  );
}

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------

export interface SaleLineInput {
  item: Item;
  quantity: number;                 // in the item's base unit
  unit_price_kobo: Kobo;
}

export interface SaleInput {
  lines: SaleLineInput[];
  customerId: Uuid | null;
  paid_kobo: Kobo;                  // 0 = all on credit
  method: PaymentMethod;
}

export async function recordSale(businessId: Uuid, input: SaleInput): Promise<Sale> {
  if (input.lines.length === 0) throw new Error('Add at least one item.');
  for (const l of input.lines) {
    if (!(l.quantity > 0)) throw new Error(`Check the quantity for ${l.item.name}.`);
    if (l.unit_price_kobo < 0) throw new Error(`Check the price for ${l.item.name}.`);
  }
  const total = input.lines.reduce((sum, l) => sum + lineTotal(l.quantity, l.unit_price_kobo), 0);
  if (total <= 0) throw new Error('The total must be more than zero.');
  if (input.paid_kobo < 0 || input.paid_kobo > total) {
    throw new Error('The amount paid cannot be more than the total.');
  }
  if (input.paid_kobo < total && !input.customerId) {
    throw new Error('Pick the customer who is owing.');
  }

  const today = todayLagos();
  return db.transaction(
    'rw',
    [db.sales, db.sale_lines, db.stock_movements, db.payments, db.outbox, db.meta],
    async () => {
      // Never sell more than is on the shelf. The check sits here so every way of selling obeys it.
      const have = await stockOnHand(businessId);
      const asked = new Map<Uuid, number>();
      for (const l of input.lines) if (l.item.tracks_stock) asked.set(l.item.id, (asked.get(l.item.id) ?? 0) + l.quantity);
      for (const l of input.lines) {
        const want = asked.get(l.item.id);
        if (want === undefined) continue;
        const left = have.get(l.item.id) ?? 0;
        if (want > left + 1e-9) {
          throw new Error(left > 0
            ? `Only ${left} ${l.item.name} in stock. Reduce the quantity.`
            : `${l.item.name} is out of stock. Restock it or count the shelf first.`);
        }
      }

      const sale = await saveRow(
        'sales',
        await stamp<Sale>(businessId, {
          customer_id: input.customerId,
          total_kobo: total,
          occurred_on: today,
          reverses_id: null,
          note: null,
        }),
      );

      for (const l of input.lines) {
        const line = await saveRow(
          'sale_lines',
          await stamp<SaleLine>(businessId, {
            sale_id: sale.id,
            item_id: l.item.id,
            unit_name: l.item.base_unit,
            quantity: l.quantity,
            unit_price_kobo: l.unit_price_kobo,
            unit_cost_kobo: l.item.cost_price_kobo,   // cost frozen at time of sale
            line_total_kobo: lineTotal(l.quantity, l.unit_price_kobo),
            staff_id: null,
            commission_kobo: 0,
          }),
        );
        if (l.item.tracks_stock) {
          await saveRow(
            'stock_movements',
            await stamp<StockMovement>(businessId, {
              item_id: l.item.id,
              change_qty: -l.quantity,
              reason: 'sale',
              unit_cost_kobo: l.item.cost_price_kobo,
              reference_id: line.id,
              occurred_on: today,
              note: null,
            }),
          );
        }
      }

      if (input.paid_kobo > 0) {
        await saveRow(
          'payments',
          await stamp<Payment>(businessId, {
            customer_id: input.customerId,
            sale_id: sale.id,
            amount_kobo: input.paid_kobo,
            method: input.method,
            occurred_on: today,
            reverses_id: null,
            note: null,
          }),
        );
      }
      return sale;
    },
  );
}