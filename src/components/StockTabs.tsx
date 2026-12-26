import { db } from '../db/db';
import { useLive } from '../lib/useBusinessData';
import { useVocab } from '../lib/vocabulary';
import type { View } from './Nav';

/** Items, Restock and Lost stock live together; this switches between them. */
export default function StockTabs({ view, go }: { view: View; go: (v: View) => void }) {
  const vocab = useVocab();
  // A laundry or salon has services, not stock. It still gets the tabs if it also keeps items it counts.
  const counted = useLive(async () => (await db.items.where('business_id').equals(vocab.businessId).toArray())
    .filter((i) => !i.deleted_at && i.tracks_stock).length, 0, [vocab.businessId]);
  if (!vocab.stockTabs && counted === 0 && view === 'items') return null;
  const tabs: [View, string][] = [['items', vocab.items], ['restock', 'Restock'], ['lost', 'Lost stock'], ['stockcount', 'Count']];
  return (
    <div role="tablist" className="grid grid-cols-4 gap-1 rounded-[14px] bg-[#E8EEE6] p-1">
      {tabs.map(([key, label]) => (
        <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => go(key)}
          className={`min-h-11 rounded-[11px] font-semibold ${view === key ? 'bg-[#14653A] text-white' : ''}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
