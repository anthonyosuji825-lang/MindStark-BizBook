import { db, saveRow, stamp } from './db';
import { stockOnHand } from './actions';
import { MIN_REASON } from './voidSale';
import type { Payment, Sale, SaleLine, StockMovement, Uuid } from './types';

const TAG = 'restored:';

/** A restored sale carries a tag in its note, so every phone can tell which archived sale it came from. */
export function restoredFrom(sale: Pick<Sale, 'note'>): { id: Uuid; note: string } | null {
  const n = sale.note ?? '';
  if (!n.startsWith(TAG)) return null;
  const [id, ...rest] = n.slice(TAG.length).split('|');
  return { id, note: rest.join('|') };
}

export interface ArchivedSale {
  sale: Sale;                 // the original sale
  reversal: Sale;             // the cancelling record: holds the reason, who and when
  reason: string | null;      // null for sales cancelled before reasons were kept
  restoredAs: Sale | null;    // the new sale made when it was restored
  restoreNote: string | null;
  goodsReturned: boolean;
}

/** Every cancelled sale, newest cancellation first, with what happened to it since. */
export async function listArchive(businessId: Uuid): Promise<ArchivedSale[]> {
  const sales = await db.sales.where('business_id').equals(businessId).filter((s) => !s.deleted_at).toArray();
  const byId = new Map(sales.map((s) => [s.id, s]));
  const restored = new Map<Uuid, Sale>();
  for (const s of sales) {
    const r = restoredFrom(s);
    if (r) restored.set(r.id, s);
  }
  const out: ArchivedSale[] = [];
  for (const rev of sales.filter((s) => s.reverses_id)) {
    const original = byId.get(rev.reverses_id!);
    if (!original) continue;
    const back = restored.get(original.id) ?? null;
    const lines = await db.sale_lines.where('sale_id').equals(rev.id).toArray();
    const ids = new Set(lines.map((l) => l.id));
    const goodsReturned = (await db.stock_movements.where('business_id').equals(businessId)
      .filter((m) => !!m.reference_id && ids.has(m.reference_id)).count()) > 0;
    out.push({
      sale: original, reversal: rev, reason: rev.note?.trim() || null,
      restoredAs: back, restoreNote: back ? restoredFrom(back)!.note || null : null, goodsReturned,
    });
  }
  return out.sort((a, b) => b.reversal.created_at.localeCompare(a.reversal.created_at));
}

/**
 * Puts an archived sale back. It is recorded again as a normal sale on its original day, with its
 * original prices, costs and payments, so it counts in reports, stock and debts again. The archived
 * entry stays, so the history shows it was cancelled and restored, and why.
 */
export async function restoreSale(sale: Sale, note: string): Promise<Sale> {
  const why = note.trim();
  if (why.length < MIN_REASON) throw new Error('Say why the sale is being restored.');

  return db.transaction('rw', [db.sales, db.sale_lines, db.payments, db.stock_movements, db.items, db.outbox, db.meta], async () => {
    const all = await db.sales.where('business_id').equals(sale.business_id).filter((s) => !s.deleted_at).toArray();
    const reversal = all.find((s) => s.reverses_id === sale.id);
    if (!reversal) throw new Error('This sale is not in the Archive.');
    if (all.some((s) => restoredFrom(s)?.id === sale.id)) throw new Error('This sale has already been restored.');

    const originalLines = await db.sale_lines.where('sale_id').equals(sale.id).toArray();
    const backLines = await db.sale_lines.where('sale_id').equals(reversal.id).toArray();
    const movesOf = async (lineId: string) =>
      db.stock_movements.where('business_id').equals(sale.business_id).filter((m) => m.reference_id === lineId).toArray();

    // Goods only go out again if they were put back when the sale was cancelled.
    const plan: { line: SaleLine; moves: StockMovement[] }[] = [];
    const used = new Set<string>();
    for (const line of originalLines) {
      const back = backLines.find((b) => !used.has(b.id) && b.item_id === line.item_id && b.quantity === -line.quantity);
      if (back) used.add(back.id);
      plan.push({ line, moves: back ? await movesOf(back.id) : [] });
    }

    const need = new Map<string, number>();
    for (const { moves } of plan) for (const m of moves) need.set(m.item_id, (need.get(m.item_id) ?? 0) + m.change_qty);
    const have = await stockOnHand(sale.business_id);
    for (const [itemId, qty] of need) {
      const onHand = have.get(itemId) ?? 0;
      if (qty > onHand) {
        const item = await db.items.get(itemId);
        throw new Error(`Not enough ${item?.name ?? 'stock'} to restore this sale. It needs ${qty} and you have ${onHand}.`);
      }
    }

    const fresh = await saveRow('sales', await stamp<Sale>(sale.business_id, {
      customer_id: sale.customer_id, total_kobo: sale.total_kobo, occurred_on: sale.occurred_on,
      reverses_id: null, note: `${TAG}${sale.id}|${why}`,
    }));
    for (const { line, moves } of plan) {
      const copy = await saveRow('sale_lines', await stamp<SaleLine>(sale.business_id, {
        sale_id: fresh.id, item_id: line.item_id, unit_name: line.unit_name, quantity: line.quantity,
        unit_price_kobo: line.unit_price_kobo, unit_cost_kobo: line.unit_cost_kobo, line_total_kobo: line.line_total_kobo,
        staff_id: line.staff_id, commission_kobo: line.commission_kobo,
      }));
      for (const m of moves) {
        await saveRow('stock_movements', await stamp<StockMovement>(sale.business_id, {
          item_id: m.item_id, change_qty: -m.change_qty, reason: 'sale', unit_cost_kobo: m.unit_cost_kobo,
          reference_id: copy.id, occurred_on: sale.occurred_on, note: null,
        }));
      }
    }
    for (const p of await db.payments.where('business_id').equals(sale.business_id)
      .filter((x) => x.sale_id === reversal.id && !x.deleted_at).toArray()) {
      await saveRow('payments', await stamp<Payment>(sale.business_id, {
        customer_id: p.customer_id, sale_id: fresh.id, amount_kobo: -p.amount_kobo, method: p.method,
        occurred_on: p.occurred_on, reverses_id: null, note: null,
      }));
    }
    return fresh;
  });
}
