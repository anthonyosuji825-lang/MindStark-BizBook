import { db, saveRow } from './db';
import type { Item, Kobo } from './types';

export interface ItemChanges {
  name: string;
  sell_price_kobo: Kobo;
  cost_price_kobo: Kobo | null;     // null = still unknown
  reorder_level: number | null;
}

/**
 * Items are not money records, so they can be edited. Past sales keep the price and the
 * cost they were made with. A change here only affects sales from now on.
 */
export async function updateItem(item: Item, changes: ItemChanges): Promise<Item> {
  const name = changes.name.trim();
  if (!name) throw new Error('Please enter the item name.');
  if (changes.sell_price_kobo < 0) throw new Error('The selling price cannot be negative.');
  if (changes.cost_price_kobo !== null && changes.cost_price_kobo < 0) {
    throw new Error('The cost price cannot be negative.');
  }
  return db.transaction('rw', [db.items, db.outbox], async () =>
    saveRow('items', {
      ...item,
      name,
      sell_price_kobo: changes.sell_price_kobo,
      cost_price_kobo: changes.cost_price_kobo,
      reorder_level: changes.reorder_level,
    }),
  );
}

/**
 * Archiving takes an item out of New sale, stock lists and stock value. Nothing is deleted, so
 * past sales, receipts and reports still show it, and it can be brought back.
 */
export async function archiveItem(item: Item): Promise<Item> {
  return db.transaction('rw', [db.items, db.outbox], async () =>
    saveRow('items', { ...item, deleted_at: new Date().toISOString() }));
}

export async function restoreItem(item: Item): Promise<Item> {
  return db.transaction('rw', [db.items, db.outbox], async () =>
    saveRow('items', { ...item, deleted_at: null }));
}
