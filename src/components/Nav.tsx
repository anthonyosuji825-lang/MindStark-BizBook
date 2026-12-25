import { useKeyboardOpen } from '../lib/useKeyboardOpen';
import type { Business } from '../db/types';
import Logo from './Logo';
import type { Perm } from '../lib/permissions';
import { takesJobs } from '../lib/jobs';

export type View =
  | 'home' | 'sell' | 'items' | 'restock' | 'lost' | 'debts' | 'expenses'
  | 'profit' | 'summary' | 'settings' | 'profile' | 'business' | 'jobs' | 'team' | 'customers' | 'history' | 'archive' | 'salearchive' | 'notes' | 'schedule' | 'alerts' | 'help' | 'customize';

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

export function BottomNav({ view, go }: { view: View; go: (v: View) => void }) {
  const typing = useKeyboardOpen();
  return (
    <nav aria-label="Main" aria-hidden={typing} className={`fixed inset-x-0 bottom-0 z-40 border-t border-[#E4DFCF] bg-[#FFFDF8] pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_28px_-18px_rgba(29,42,34,0.4)] dark:border-[#2A3A30] dark:bg-[#18221C] dark:shadow-[0_-12px_28px_-14px_rgba(0,0,0,0.85)] lg:hidden transition duration-200 ${typing ? 'pointer-events-none invisible translate-y-[150%] opacity-0' : ''}`}>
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

const NEEDS: Record<string, Perm> = { expenses: 'expenses', profit: 'reports', summary: 'today', archive: 'reports', salearchive: 'cancel', team: 'team' };

// Fine-line icons for the desktop sidebar.
const SIDE_PATHS: Partial<Record<View, string>> = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  history: 'M4 4v4h4M4.6 8A8 8 0 114 12M12 8v4.2l3 1.8',
  items: 'M3 7l9-4 9 4-9 4-9-4zm0 0v10l9 4 9-4V7M12 11v10',
  customers: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-4 4-6 8-6s7 2 8 6',
  debts: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  expenses: 'M12 3v18M17 7H9.5a3 3 0 000 6h5a3 3 0 010 6H6',
  profit: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
  summary: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3',
  archive: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z',
  jobs: 'M4 8h16v12H4zM9 8V5h6v3',
  salearchive: 'M3 4h18v4H3zM5 8v11h14V8M10 12h4',
  notes: 'M5 3h14v14l-4 4H5zM15 21v-4h4M8 8h8M8 12h5',
  schedule: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  help: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.6 9.6a2.5 2.5 0 114.2 1.8c-.9.7-1.8 1.2-1.8 2.4M12 17h.01',
  team: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3 3-5 6-5s6 2 6 5M17 11a3 3 0 100-6M21 20c0-2-1-4-3-5',
  business: 'M4 9l1.6-5h12.8L20 9M4 9a2.7 2.7 0 005.3 0 2.7 2.7 0 005.4 0A2.7 2.7 0 0020 9M5 11.5V20h14v-8.5M10 20v-5h4v5',
  profile: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6',
};

type Entry = { key: View; label: string; match?: View[] };
const GROUPS: { title?: string; items: Entry[] }[] = [
  { items: [{ key: 'home', label: 'Home' }] },
  { title: 'Sell and stock', items: [
    { key: 'history', label: 'Sales history' },
    { key: 'salearchive', label: 'Archive' },
    { key: 'notes', label: 'Notes' },
    { key: 'items', label: 'Items and stock', match: ['items', 'restock', 'lost'] },
    { key: 'customers', label: 'Customers' },
    { key: 'debts', label: 'Who owes me' },
    { key: 'jobs', label: 'Jobs' },
  ] },
  { title: 'Money', items: [
    { key: 'expenses', label: 'Expenses' },
    { key: 'profit', label: 'Profit and loss' },
    { key: 'summary', label: "Today's summary" },
    { key: 'archive', label: 'Summary history' },
  ] },
  { title: 'Manage', items: [
    { key: 'schedule', label: 'Schedule' },
    { key: 'team', label: 'Team' },
    { key: 'business', label: 'My businesses' },
    { key: 'help', label: 'Help and support' },
  ] },
];

const ROLE_LABEL: Record<string, string> = { owner: 'Owner', manager: 'Manager', staff: 'Staff' };

export function SideNav({ business, view, go, can, name, role, notesOn = false, notesWaiting = 0 }: {
  business: Business; view: View; go: (v: View) => void; can: (p: Perm) => boolean; name?: string; role?: string;
  notesOn?: boolean; notesWaiting?: number;
}) {
  const jobs = takesJobs(business.business_type);
  const visible = (e: Entry) => (e.key !== 'jobs' || jobs) && (e.key !== 'team' || can('team')) && (e.key !== 'notes' || notesOn) && (!NEEDS[e.key] || can(NEEDS[e.key]));
  const who = name?.trim() || 'Profile';
  const onProfile = view === 'profile' || view === 'settings';

  return (
    <nav aria-label="Main" className="sticky top-0 hidden h-screen w-[264px] shrink-0 flex-col border-r border-[#E4DFCF] bg-[#FFFDF8] text-[#1D2A22] shadow-[1px_0_0_rgba(255,255,255,0.6),10px_0_30px_-24px_rgba(29,42,34,0.35)] dark:border-[#2A3A30] dark:bg-[#18221C] dark:text-[#E6EFE9] dark:shadow-none lg:flex">
      <div className="flex flex-col gap-3 p-4 pb-2">
        <button type="button" onClick={() => go('business')}
          className="flex items-center gap-3 rounded-[16px] border border-[#E4DFCF] bg-[#F6F3EA] p-2.5 text-left shadow-[0_1px_2px_rgba(29,42,34,0.05)] transition hover:bg-[#F1EDE0] dark:border-[#2A3A30] dark:bg-[#101712] dark:hover:bg-[#141D17]">
          <Logo business={business} size="size-11" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-extrabold leading-tight">{business.name}</span>
            <span className="block text-[12px] text-[#6A6F62] dark:text-[#9FAEA4]">Switch business</span>
          </span>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0 text-[#6A6F62] dark:text-[#9FAEA4]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 9l4-4 4 4M8 15l4 4 4-4" /></svg>
        </button>
        <button type="button" onClick={() => go('sell')}
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#14653A] to-[#0F4A2C] font-extrabold text-white shadow-[0_14px_26px_-10px_rgba(15,74,44,0.75),0_2px_4px_rgba(15,74,44,0.3)] transition hover:brightness-110 active:scale-[0.98]">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d={ICONS.sell} /></svg>
          New sale
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 pb-3 pt-1">
        {GROUPS.map((g) => {
          const items = g.items.filter(visible);
          if (items.length === 0) return null;
          return (
            <div key={g.title ?? 'top'} className="flex flex-col gap-0.5">
              {g.title && <p className="px-3 pb-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#6A6F62] dark:text-[#9FAEA4]">{g.title}</p>}
              {items.map((e) => {
                const active = (e.match ?? [e.key]).includes(view);
                return (
                  <button key={e.key} type="button" onClick={() => go(e.key)} aria-current={active ? 'page' : undefined}
                    className={`relative flex min-h-10 items-center gap-3 rounded-xl px-3 text-left text-[15px] transition ${active
                      ? 'bg-[#14653A]/[0.09] font-extrabold text-[#14653A] dark:bg-[#8FD6AC]/12 dark:text-[#8FD6AC]'
                      : 'font-semibold text-[#3B4A40] hover:bg-[#1D2A22]/[0.05] dark:text-[#C9D6CD] dark:hover:bg-white/[0.06]'}`}>
                    {active && <span aria-hidden="true" className="absolute inset-y-2 -left-3 w-1 rounded-r-full bg-[#14653A] dark:bg-[#8FD6AC]" />}
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[22px] shrink-0" fill="none" stroke="currentColor"
                      strokeWidth={active ? 2.2 : 1.8} strokeLinecap="round" strokeLinejoin="round"><path d={SIDE_PATHS[e.key]} /></svg>
                    {e.label}
                    {e.key === 'notes' && notesWaiting > 0 && <span className="ml-auto rounded-full bg-[#14653A] px-2 py-0.5 text-[12px] font-bold text-white dark:bg-[#8FD6AC] dark:text-[#0F4A2C]">{notesWaiting}</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      <div className="border-t border-[#E4DFCF] p-3 dark:border-[#2A3A30]">
        <button type="button" onClick={() => go('profile')} aria-current={onProfile ? 'page' : undefined}
          className={`flex w-full items-center gap-3 rounded-[14px] p-2 text-left transition ${onProfile ? 'bg-[#14653A]/[0.09] dark:bg-[#8FD6AC]/12' : 'hover:bg-[#1D2A22]/[0.05] dark:hover:bg-white/[0.06]'}`}>
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#DDF0E2] font-extrabold text-[#0F4A2C]">{who.charAt(0).toUpperCase()}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold leading-tight">{who}</span>
            <span className="block text-[12px] text-[#6A6F62] dark:text-[#9FAEA4]">{role ? `${ROLE_LABEL[role] ?? role} · ` : ''}Profile and settings</span>
          </span>
        </button>
      </div>
    </nav>
  );
}
