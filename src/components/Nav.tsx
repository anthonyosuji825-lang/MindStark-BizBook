import type { Business } from '../db/types';
import Logo from './Logo';
import type { Perm } from '../lib/permissions';
import { takesJobs } from '../lib/jobs';

export type View =
  | 'home' | 'sell' | 'items' | 'restock' | 'lost' | 'debts' | 'expenses'
  | 'profit' | 'summary' | 'settings' | 'profile' | 'business' | 'jobs' | 'team' | 'customers' | 'history' | 'archive';

const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  sell: 'M12 5v14M5 12h14',
};

// The tab you are on is drawn solid. That is the only sign of where you are, so every tab shares one colour.
const CUT = 'stroke-[#FFFDF8] dark:stroke-[#18221C]';
function TabIcon({ tab, active }: { tab: View; active: boolean }) {
  const base = { 'aria-hidden': true, viewBox: '0 0 24 24', className: 'size-[24px]', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  if (!active) {
    const d: Record<string, string> = {
      home: ICONS.home,
      items: 'M3 7l9-4 9 4-9 4-9-4zm0 0v10l9 4 9-4V7M12 11v10',
      debts: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
      business: 'M4 9l1.6-5h12.8L20 9M4 9a2.7 2.7 0 005.3 0 2.7 2.7 0 005.4 0A2.7 2.7 0 0020 9M5 11.5V20h14v-8.5M10 20v-5h4v5',
    };
    return <svg {...base} fill="none" stroke="currentColor" strokeWidth="2"><path d={d[tab]} /></svg>;
  }
  if (tab === 'home') return <svg {...base} fill="currentColor" stroke="currentColor" strokeWidth="1.6"><path d="M12 3.4l8.4 7.4V20a.8.8 0 01-.8.8H15v-5.4H9v5.4H4.4a.8.8 0 01-.8-.8v-9.2z" /></svg>;
  if (tab === 'items') return (
    <svg {...base} fill="currentColor" stroke="currentColor" strokeWidth="1.6">
      <path d="M3.4 7.2L12 3.4l8.6 3.8v9.6L12 20.6l-8.6-3.8z" />
      <path className={CUT} fill="none" strokeWidth="1.8" d="M3.6 7.3L12 11l8.4-3.7M12 11v9.4" />
    </svg>
  );
  if (tab === 'debts') return (
    <svg {...base} fill="currentColor" stroke="currentColor" strokeWidth="1.6">
      <path d="M6 3.8h12v16.4l-3-2-3 2-3-2-3 2z" />
      <path className={CUT} fill="none" strokeWidth="1.8" d="M9 8.5h6M9 12.5h6" />
    </svg>
  );
  return (
    <svg {...base} fill="currentColor" stroke="currentColor" strokeWidth="1.6">
      <path d="M4.2 9.2L5.8 4.4h12.4l1.6 4.8a2.6 2.6 0 01-5.1.7 2.6 2.6 0 01-5.4 0 2.6 2.6 0 01-5.1-.7z" />
      <path d="M5.2 11.6a3.8 3.8 0 003.4-.5 3.8 3.8 0 006.8 0 3.8 3.8 0 003.4.5V20a.8.8 0 01-.8.8H6a.8.8 0 01-.8-.8z" />
      <path className={CUT} fill="none" strokeWidth="1.8" d="M10 20.6v-5h4v5" />
    </svg>
  );
}

// Two tabs, the raised New sale button in the exact middle, two tabs.
const TABS: { key: View; label: string; match: View[] }[] = [
  { key: 'home', label: 'Home', match: ['home'] },
  { key: 'items', label: 'Items', match: ['items', 'restock', 'lost'] },
  { key: 'sell', label: 'New sale', match: ['sell'] },
  { key: 'debts', label: 'Owing', match: ['debts'] },
  { key: 'business', label: 'Business', match: ['business'] },
];

const SIDE: [View, string][] = [
  ['home', 'Home'], ['history', 'Sales history'], ['items', 'Items and stock'], ['debts', 'Who owes me'], ['customers', 'Customers'], ['expenses', 'Expenses'],
  ['profit', 'Profit and loss'], ['summary', "Today's summary"], ['archive', 'Summary history'], ['business', 'My businesses'], ['profile', 'Profile'],
];

export function BottomNav({ view, go }: { view: View; go: (v: View) => void }) {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E4DFCF] bg-[#FFFDF8] pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_28px_-18px_rgba(29,42,34,0.4)] dark:border-[#2A3A30] dark:bg-[#18221C] dark:shadow-[0_-12px_28px_-14px_rgba(0,0,0,0.85)] lg:hidden">
      <div className="mx-auto grid max-w-sm grid-cols-5">
        {TABS.map((t) => {
          if (t.key === 'sell') {
            return (
              <button key={t.key} type="button" onClick={() => go('sell')}
                className="group relative flex min-h-[64px] flex-col items-center justify-end pb-1.5 text-[11px] font-bold tracking-wide text-[#14653A] dark:text-[#8FD6AC]">
                <span className="absolute -top-7 flex size-16 items-center justify-center rounded-full bg-gradient-to-b from-[#22935A] to-[#0F4A2C] text-white ring-[5px] ring-[#FFFDF8] shadow-[0_14px_26px_-8px_rgba(15,74,44,0.7),inset_0_1px_0_rgba(255,255,255,0.3)] transition group-active:scale-95 dark:ring-[#18221C] dark:shadow-[0_14px_28px_-6px_rgba(0,0,0,0.85),0_0_22px_-4px_rgba(47,168,102,0.5),inset_0_1px_0_rgba(255,255,255,0.25)]">
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d={ICONS.sell} /></svg>
                </span>
                {t.label}
              </button>
            );
          }
          const active = t.match.includes(view);
          return (
            <button key={t.key} type="button" onClick={() => go(t.key)} aria-current={active ? 'page' : undefined}
              className="relative flex min-h-[64px] flex-col items-center justify-center gap-1 text-[11px] font-bold tracking-wide text-[#4F5648] transition active:scale-95 dark:text-[#B4C3B9]">
              <TabIcon tab={t.key} active={active} />
              {t.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

const NEEDS: Record<string, Perm> = { expenses: 'expenses', profit: 'reports', summary: 'reports', archive: 'reports', team: 'team' };

export function SideNav({ business, view, go, can }: {
  business: Business; view: View; go: (v: View) => void; can: (p: Perm) => boolean;
}) {
  return (
    <nav className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col gap-1 overflow-y-auto bg-[#0F4A2C] p-5 text-white lg:flex">
      <button type="button" onClick={() => go('profile')} className="mb-3 flex items-center gap-3 text-left">
        <Logo business={business} />
        <span className="font-extrabold">{business.name}</span>
      </button>
      <button type="button" onClick={() => go('sell')}
        className="mb-2.5 min-h-12 rounded-[14px] bg-white font-extrabold text-[#0F4A2C]">
        New sale
      </button>
      {(takesJobs(business.business_type) ? [SIDE[0], ['jobs', 'Jobs'] as [View, string], ...SIDE.slice(1)] : SIDE)
        .concat(can('team') ? [['team', 'Team'] as [View, string]] : [])
        .filter(([key]) => !NEEDS[key] || can(NEEDS[key])).map(([key, label]) => (
        <button key={key} type="button" onClick={() => go(key)} aria-current={view === key ? 'page' : undefined}
          className={`min-h-11 rounded-xl px-3.5 text-left ${view === key ? 'bg-[#1F6B45] font-semibold' : 'text-[#CFE7D7] hover:bg-[#175A39]'}`}>
          {label}
        </button>
      ))}
    </nav>
  );
}
