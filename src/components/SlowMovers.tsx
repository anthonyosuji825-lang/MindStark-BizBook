import { db } from '../db/db';
import { formatNaira } from '../db/money';
import { useItems, useLive, useStock } from '../lib/useBusinessData';

const DAYS = 30;

export default function SlowMovers({ businessId }: { businessId: string }) {
  const items = useItems(businessId);
  const stock = useStock(businessId);
  const soldRecently = useLive(async () => {
    const since = new Date(Date.now() - DAYS * 86_400_000).toISOString().slice(0, 10);
    const sales = await db.sales.where('business_id').equals(businessId)
      .filter((s) => s.occurred_on >= since && !s.reverses_id && !s.deleted_at).primaryKeys();
    const lines = await db.sale_lines.where('sale_id').anyOf(sales).toArray();
    return new Set(lines.map((l) => l.item_id));
  }, new Set<string>(), [businessId]);

  const slow = items
    .filter((i) => i.tracks_stock && (stock.get(i.id) ?? 0) > 0 && !soldRecently.has(i.id))
    .map((i) => ({ item: i, qty: stock.get(i.id) ?? 0 }))
    .sort((a, b) => b.qty * (b.item.cost_price_kobo ?? 0) - a.qty * (a.item.cost_price_kobo ?? 0))
    .slice(0, 8);
  if (slow.length === 0) return null;

  return (
    <section className="rounded-2xl border border-[#E3EAE1] bg-white p-4">
      <h2 className="mb-1 text-lg font-semibold">Not selling</h2>
      <p className="mb-2 text-sm text-gray-600">In stock, but not sold in the last {DAYS} days. Your money is tied up in these.</p>
      {slow.map(({ item, qty }) => (
        <p key={item.id} className="flex justify-between gap-3 py-1">
          <span>{item.name} ({qty})</span>
          <span>{item.cost_price_kobo ? formatNaira(Math.round(qty * item.cost_price_kobo)) : ''}</span>
        </p>
      ))}
    </section>
  );
}
