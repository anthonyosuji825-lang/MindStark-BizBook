import type { View } from './Nav';

/** Owner and managers switch between what customers owe them and what they owe suppliers. */
export default function OwingTabs({ view, go }: { view: View; go: (v: View) => void }) {
  const tabs: [View, string][] = [['debts', 'Customers owe me'], ['suppliers', 'I owe suppliers']];
  return (
    <div role="tablist" className="grid grid-cols-2 gap-1 rounded-[14px] bg-[#EAE5D6] p-1 dark:bg-[#223027]">
      {tabs.map(([key, label]) => (
        <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => go(key)}
          className={`min-h-11 rounded-[11px] px-2 text-[15px] font-semibold ${view === key ? 'bg-[#14653A] text-white' : ''}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
