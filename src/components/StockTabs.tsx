import type { View } from './Nav';

const TABS: [View, string][] = [['items', 'Items'], ['restock', 'Restock'], ['lost', 'Lost stock']];

/** Items, Restock and Lost stock live together; this switches between them. */
export default function StockTabs({ view, go }: { view: View; go: (v: View) => void }) {
  return (
    <div role="tablist" className="grid grid-cols-3 gap-1 rounded-[14px] bg-[#E8EEE6] p-1">
      {TABS.map(([key, label]) => (
        <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => go(key)}
          className={`min-h-11 rounded-[11px] font-semibold ${view === key ? 'bg-[#14653A] text-white' : ''}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
