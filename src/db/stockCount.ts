// Stock count: someone counts what is on the shelf, and BizBook shows where that differs from its own figures.
// The owner or a manager can adjust the stock straight away. A count by staff waits for their review.
// What is missing goes in as a loss (valued at cost, like any lost stock), and what is extra goes in as an adjustment.
import { allowed } from '../lib/permissions';
import { stockOnHand } from './actions';
import { db, saveRow, stamp, todayLagos } from './db';
import type { Item, Member, StockCount, StockCountLine, StockMovement, Uuid } from './types';

type Who = Pick<Member, 'role' | 'user_id' | 'permissions'>;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const TABLES = [db.stock_counts, db.stock_movements, db.items, db.outbox, db.meta];

export const canReviewCounts = (me: Pick<Member, 'role'>) => me.role === 'owner' || me.role === 'manager';
export const canCount = (me: Who) => me.role === 'owner' || allowed(me, 'stock');

/** counted minus system. Below zero is missing, above is extra. */
export const diffOf = (l: Pick<StockCountLine, 'system_qty' | 'counted_qty'>) => round3(l.counted_qty - l.system_qty);
/** What the gap is worth, at cost. */
export const valueOf = (l: StockCountLine) => Math.round(Math.abs(diffOf(l)) * l.cost_kobo);

/** The items that can be counted, with what BizBook says is on hand. */
export async function countableItems(businessId: Uuid): Promise<{ item: Item; onHand: number }[]> {
  const stock = await stockOnHand(businessId);
  return (await db.items.where('business_id').equals(businessId).toArray())
    .filter((i) => !i.deleted_at && i.tracks_stock)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((item) => ({ item, onHand: stock.get(item.id) ?? 0 }));
}

export interface CountEntry { itemId: Uuid; counted: number }

/** Write the adjustments for a count. Only the difference found at the count is moved, so sales made since do not matter. */
async function adjustStock(count: StockCount, businessId: Uuid): Promise<void> {
  for (const l of count.lines) {
    const d = diffOf(l);
    if (d === 0) continue;
    await saveRow('stock_movements', await stamp<StockMovement>(businessId, {
      item_id: l.item_id, change_qty: d,
      reason: d < 0 ? 'write_off' : 'adjustment',
      unit_cost_kobo: l.cost_kobo > 0 ? l.cost_kobo : null,
      reference_id: count.id, occurred_on: todayLagos(),
      note: d < 0 ? 'Stock count: missing' : 'Stock count: extra',
    }));
  }
}

/**
 * Save a count. The owner or a manager chooses whether to adjust the stock now; staff counts wait for review.
 * Items that were left blank are simply not counted.
 */
export async function submitCount(businessId: Uuid, me: Who, entries: CountEntry[], opts: { note?: string; adjust?: boolean } = {}, now = new Date()): Promise<StockCount> {
  if (!canCount(me)) throw new Error('You cannot count stock.');
  const note = opts.note?.trim() || null;
  if (note && note.length > 300) throw new Error('Keep the note under 300 letters.');
  const byItem = new Map<Uuid, number>();
  for (const e of entries) {
    if (!Number.isFinite(e.counted) || e.counted < 0) throw new Error('Counts cannot be below zero.');
    byItem.set(e.itemId, round3(e.counted));
  }
  if (byItem.size === 0) throw new Error('Count at least one item.');
  if (byItem.size > 2000) throw new Error('That is too many items for one count. Count a section at a time.');

  return db.transaction('rw', TABLES, async () => {
    const available = new Map((await countableItems(businessId)).map((x) => [x.item.id, x]));
    const lines: StockCountLine[] = [];
    for (const [itemId, counted] of byItem) {
      const found = available.get(itemId);
      if (!found) throw new Error('One of those items is no longer there.');
      lines.push({ item_id: itemId, name: found.item.name, unit: found.item.base_unit, system_qty: round3(found.onHand), counted_qty: counted, cost_kobo: found.item.cost_price_kobo ?? 0 });
    }
    lines.sort((a, b) => a.name.localeCompare(b.name));
    const differ = lines.filter((l) => diffOf(l) !== 0);
    const loss = differ.filter((l) => diffOf(l) < 0).reduce((s, l) => s + valueOf(l), 0);
    const extra = differ.filter((l) => diffOf(l) > 0).reduce((s, l) => s + valueOf(l), 0);
    const reviewer = canReviewCounts(me);
    const status = reviewer ? (opts.adjust === false && differ.length > 0 ? 'dismissed' : 'applied') : differ.length === 0 ? 'applied' : 'pending';
    const settled = status !== 'pending';
    const row = await stamp<StockCount>(businessId, {
      count_date: todayLagos(), counted_by: me.user_id, status, lines,
      counted_items: lines.length, differ_items: differ.length, loss_kobo: loss, extra_kobo: extra, note,
      reviewed_by: settled && reviewer ? me.user_id : null, reviewed_at: settled && reviewer ? now.toISOString() : null,
      created_by: me.user_id,
    });
    const saved = await saveRow('stock_counts', row);
    if (status === 'applied') await adjustStock(saved, businessId);
    return saved;
  });
}

async function pendingFresh(c: StockCount): Promise<StockCount> {
  const stored = await db.stock_counts.get(c.id);
  if (!stored || stored.deleted_at) throw new Error('This count is no longer there.');
  if (stored.status !== 'pending') throw new Error('This count has already been dealt with.');
  return stored;
}

/** Adjust the stock to match a count that was waiting. */
export async function applyCount(c: StockCount, me: Who, now = new Date()): Promise<StockCount> {
  if (!canReviewCounts(me)) throw new Error('Only the owner or a manager can adjust the stock.');
  return db.transaction('rw', TABLES, async () => {
    const stored = await pendingFresh(c);
    const saved = await saveRow('stock_counts', { ...stored, status: 'applied' as const, reviewed_by: me.user_id, reviewed_at: now.toISOString() });
    await adjustStock(saved, stored.business_id);
    return saved;
  });
}

/** Keep the record but leave the stock as it is. */
export async function dismissCount(c: StockCount, me: Who, now = new Date()): Promise<StockCount> {
  if (!canReviewCounts(me)) throw new Error('Only the owner or a manager can do this.');
  return db.transaction('rw', TABLES, async () => {
    const stored = await pendingFresh(c);
    return saveRow('stock_counts', { ...stored, status: 'dismissed' as const, reviewed_by: me.user_id, reviewed_at: now.toISOString() });
  });
}

export interface CountView extends StockCount { name: string }

/** Past counts, newest first. Staff see only their own. */
export async function listCounts(businessId: Uuid, me: Pick<Member, 'role' | 'user_id'>): Promise<CountView[]> {
  const who = new Map((await db.members.where('business_id').equals(businessId).toArray()).map((m) => [m.user_id, m.display_name]));
  return (await db.stock_counts.where('business_id').equals(businessId).toArray())
    .filter((c) => !c.deleted_at && (canReviewCounts(me) || c.counted_by === me.user_id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((c) => ({ ...c, name: who.get(c.counted_by)?.split(' ')[0] || 'Someone' }));
}
