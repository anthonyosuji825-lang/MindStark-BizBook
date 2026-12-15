import type { Business } from '../db/types';
import Logo from './Logo';
import type { Perm } from '../lib/permissions';
import { takesJobs } from '../lib/jobs';

export type View =
  | 'home' | 'sell' | 'items' | 'restock' | 'lost' | 'debts' | 'expenses'
  | 'profit' | 'summary' | 'settings' | 'profile' | 'business' | 'jobs' | 'team';

const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  business: 'M4 9h16l-1-5H5L4 9zm1 0v11h14V9M9 20v-6h6v6',
  sell: 'M12 5v14M5 12h14',
  profile: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-4 4-6 8-6s7 2 8 6',
};

function Icon({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  );
}

const MOBILE = [['home', 'Home'], ['business', 'Business'], ['sell', 'New sale'], ['profile', 'Profile']] as const;

const SIDE: [View, string][] = [
  ['home', 'Home'], ['items', 'Items and stock'], ['debts', 'Who owes me'], ['expenses', 'Expenses'],
  ['profit', 'Profit and loss'], ['summary', "Today's summary"], ['business', 'My businesses'], ['profile', 'Profile'],
];

export function BottomNav({ view, go }: { view: View; go: (v: View) => void }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
      <div className="mx-auto grid max-w-sm grid-cols-4 gap-1 rounded-[26px] border border-[#E3EAE1] bg-white p-2 shadow-[0_8px_24px_rgba(14,26,19,0.12)]">
        {MOBILE.map(([key, label]) => (
          <button key={key} type="button" onClick={() => go(key)} aria-current={view === key ? 'page' : undefined}
            className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-[18px] text-xs font-semibold ${
              key === 'sell' ? 'bg-[#14653A] text-white' : view === key ? 'bg-[#E6F2E9] text-[#0F4A2C]' : 'text-[#5B6B60]'
            }`}>
            <Icon d={ICONS[key]} />
            {label}
          </button>
        ))}
      </div>
    </nav>
  );
}

const NEEDS: Record<string, Perm> = { expenses: 'expenses', profit: 'reports', summary: 'reports', team: 'team' };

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
