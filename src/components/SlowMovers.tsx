import { db } from '../db/db';
import { formatNaira } from '../db/money';
import { Tile } from './ItemCards';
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
    <section className="rounded-[20px] border border-[#E4DFCF] bg-[#FFFDF8] p-4 shadow-[0_1px_2px_rgba(29,42,34,0.05),0_8px_18px_-12px_rgba(29,42,34,0.22)] dark:border-[#2A3A30] dark:bg-[#18221C] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_10px_20px_-12px_rgba(0,0,0,0.8)]">
      <h2 className="text-[17px] font-extrabold">Not selling</h2>
      <p className="mb-3 mt-0.5 text-[13px] text-[#6A6F62] dark:text-[#9FAEA4]">In stock, but not sold in the last {DAYS} days. Your money is tied up in these.</p>
      <ul className="flex flex-col gap-2.5">
        {slow.map(({ item, qty }) => (
          <li key={item.id} className="flex items-center gap-3">
            <Tile name={item.name} size={38} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{item.name}</span>
              <span className="text-[12px] text-[#6A6F62] dark:text-[#9FAEA4]">{qty} in stock</span>
            </span>
            <span className="font-extrabold tabular-nums">{item.cost_price_kobo ? formatNaira(Math.round(qty * item.cost_price_kobo)) : ''}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
