import { useEffect, useState } from 'react';
import { useVocab } from '../lib/vocabulary';
import { useKeyboardOpen } from '../lib/useKeyboardOpen';
import type { Business } from '../db/types';
import Logo from './Logo';
import type { Perm } from '../lib/permissions';
import { takesJobs } from '../lib/jobs';

export type View =
  | 'home' | 'sell' | 'items' | 'restock' | 'lost' | 'stockcount' | 'debts' | 'suppliers' | 'expenses'
  | 'profit' | 'summary' | 'settings' | 'profile' | 'business' | 'jobs' | 'team' | 'customers' | 'history' | 'archive' | 'salearchive' | 'notes' | 'schedule' | 'attendance' | 'policy' | 'roster' | 'alerts' | 'help' | 'customize';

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
const BASE_TABS: { key: View; label: string; match: View[] }[] = [
  { key: 'home', label: 'Home', match: ['home'] },
  { key: 'items', label: 'Items', match: ['items', 'restock', 'lost', 'stockcount'] },
  { key: 'sell', label: 'New sale', match: ['sell'] },
  { key: 'debts', label: 'Owing', match: ['debts', 'suppliers'] },
  { key: 'business', label: 'Business', match: ['business'] },
];

export function BottomNav({ view, go }: { view: View; go: (v: View) => void }) {
  const vocab = useVocab();
  const TABS = BASE_TABS.map((t) => (t.key === 'items' ? { ...t, label: vocab.items } : t.key === 'sell' ? { ...t, label: vocab.newSale } : t));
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
  roster: 'M4 5h16v15H4zM4 10h16M9 10v10M15 10v10M8 3v4M16 3v4',
  policy: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3M16 15l1.5 1.5L20 14',
  attendance: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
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
    { key: 'items', label: 'Items and stock', match: ['items', 'restock', 'lost', 'stockcount'] },
    { key: 'customers', label: 'Customers' },
    { key: 'debts', label: 'Who owes me', match: ['debts', 'suppliers'] },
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
    { key: 'attendance', label: 'Attendance' },
    { key: 'roster', label: 'Shift roster' },
    { key: 'policy', label: 'Business policy' },
    { key: 'team', label: 'Team' },
    { key: 'business', label: 'My businesses' },
    { key: 'help', label: 'Help and support' },
  ] },
];

const ROLE_LABEL: Record<string, string> = { owner: 'Owner', manager: 'Manager', staff: 'Staff' };

const SIDEBAR_KEY = 'bb_sidebar_collapsed';

/** Whether the desktop sidebar is folded down to icons. It is remembered on this device. */
function useCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_KEY) === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0'); } catch { /* private browsing: it just is not remembered */ }
  }, [collapsed]);
  return [collapsed, () => setCollapsed((c) => !c)];
}

export function SideNav({ business, view, go, can, name, role, notesOn = false, notesWaiting = 0 }: {
  business: Business; view: View; go: (v: View) => void; can: (p: Perm) => boolean; name?: string; role?: string;
  notesOn?: boolean; notesWaiting?: number;
}) {
  const vocab = useVocab();
  const groups = GROUPS.map((g) => ({
    ...g,
    title: g.title === 'Sell and stock' ? vocab.sellGroup : g.title,
    items: g.items.map((e) => (e.key === 'history' ? { ...e, label: vocab.history } : e.key === 'items' ? { ...e, label: vocab.itemsAndStock }
      : e.key === 'customers' ? { ...e, label: vocab.customers } : e.key === 'jobs' ? { ...e, label: vocab.job.title } : e)),
  }));
  const [collapsed, toggle] = useCollapsed();
  const jobs = takesJobs(business.business_type);
  const visible = (e: Entry) => (e.key !== 'jobs' || jobs) && (e.key !== 'team' || can('team')) && (e.key !== 'notes' || notesOn) && (!NEEDS[e.key] || can(NEEDS[e.key]));
  const who = name?.trim() || 'Profile';
  const onProfile = view === 'profile' || view === 'settings';
  const roleText = `${role ? `${ROLE_LABEL[role] ?? role} · ` : ''}Profile and settings`;

  return (
    <nav aria-label="Main" className={`sticky top-0 z-30 hidden h-screen shrink-0 transition-[width] duration-200 ease-out lg:block ${collapsed ? 'w-[76px]' : 'w-[264px]'}`}>
      <div className="flex h-full w-full flex-col overflow-hidden bg-[linear-gradient(180deg,#154D2D_0%,#0F3D24_55%,#0A3220_100%)] text-[#E4F1E8] shadow-[10px_0_30px_-22px_rgba(10,50,32,0.85)]">
        {/* Business and the main action */}
        <div className={`flex flex-col gap-3 pb-2 pt-4 ${collapsed ? 'items-center px-3' : 'px-4'}`}>
          <button type="button" onClick={() => go('business')}
            aria-label={`${business.name}. Switch business`} title={collapsed ? `${business.name} · Switch business` : undefined}
            className={`flex items-center rounded-2xl bg-white/[0.07] text-left ring-1 ring-white/10 transition hover:bg-white/[0.12] ${collapsed ? 'p-1.5' : 'w-full gap-3 p-2.5'}`}>
            <Logo business={business} size="size-10" />
            {!collapsed && (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-extrabold leading-tight text-white">{business.name}</span>
                  <span className="block text-[12px] text-[#9CC3A8]">Switch business</span>
                </span>
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0 text-[#9CC3A8]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 9l4-4 4 4M8 15l4 4 4-4" /></svg>
              </>
            )}
          </button>

          <button type="button" onClick={() => go('sell')} aria-label={vocab.newSale} title={collapsed ? vocab.newSale : undefined}
            className={`flex items-center justify-center rounded-2xl bg-gradient-to-b from-[#F8D56A] to-[#DE9A1E] font-extrabold text-[#3A2600] shadow-[0_14px_26px_-10px_rgba(222,154,30,0.6),inset_0_1px_0_rgba(255,255,255,0.35)] transition hover:brightness-105 active:scale-[0.98] ${collapsed ? 'size-12' : 'min-h-12 w-full gap-2'}`}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round"><path d={ICONS.sell} /></svg>
            {!collapsed && vocab.newSale}
          </button>
        </div>

        {/* The screens */}
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto overflow-x-hidden px-3 pb-3 pt-2 [scrollbar-color:rgba(255,255,255,0.25)_transparent] [scrollbar-width:thin]">
          {groups.map((g) => {
            const items = g.items.filter(visible);
            if (items.length === 0) return null;
            return (
              <div key={g.title ?? 'top'} className="flex flex-col gap-0.5">
                {g.title && (collapsed
                  ? <span aria-hidden="true" className="mx-3 mb-1 mt-1 h-px bg-white/10" />
                  : <p className="px-3 pb-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#9CC3A8]">{g.title}</p>)}
                {items.map((e) => {
                  const active = (e.match ?? [e.key]).includes(view);
                  const waiting = e.key === 'notes' && notesWaiting > 0;
                  return (
                    <button key={e.key} type="button" onClick={() => go(e.key)} aria-current={active ? 'page' : undefined}
                      aria-label={waiting ? `${e.label}, ${notesWaiting} new` : e.label} title={collapsed ? e.label : undefined}
                      className={`relative flex min-h-11 w-full items-center whitespace-nowrap rounded-xl text-left text-[15px] transition ${collapsed ? 'justify-center' : 'gap-3 px-3'} ${active
                        ? 'bg-white/[0.13] font-extrabold text-white'
                        : 'font-semibold text-[#CFE3D5] hover:bg-white/[0.07] hover:text-white'}`}>
                      {active && <span aria-hidden="true" className="absolute inset-y-2 -left-3 w-1 rounded-r-full bg-[#8FD6AC]" />}
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[22px] shrink-0" fill="none" stroke="currentColor"
                        strokeWidth={active ? 2.2 : 1.8} strokeLinecap="round" strokeLinejoin="round"><path d={SIDE_PATHS[e.key]} /></svg>
                      {!collapsed && <span className="min-w-0 flex-1 truncate">{e.label}</span>}
                      {waiting && !collapsed && <span className="rounded-full bg-[#8FD6AC] px-2 py-0.5 text-[12px] font-bold text-[#0F4A2C]">{notesWaiting}</span>}
                      {waiting && collapsed && <span aria-hidden="true" className="absolute right-2 top-2 size-2.5 rounded-full bg-[#F6CB4F] ring-2 ring-[#0F3D24]" />}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* You */}
        <div className="border-t border-white/10 p-3">
          <button type="button" onClick={() => go('profile')} aria-current={onProfile ? 'page' : undefined}
            aria-label={`${who}. ${roleText}`} title={collapsed ? `${who} · ${roleText}` : undefined}
            className={`flex w-full items-center rounded-[14px] p-2 text-left transition ${collapsed ? 'justify-center' : 'gap-3'} ${onProfile ? 'bg-white/[0.13]' : 'hover:bg-white/[0.07]'}`}>
            <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#DDF0E2] font-extrabold text-[#0F4A2C] ring-2 ring-white/15">{who.charAt(0).toUpperCase()}</span>
            {!collapsed && (
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold leading-tight text-white">{who}</span>
                <span className="block truncate text-[12px] text-[#9CC3A8]">{roleText}</span>
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Fold or open the sidebar */}
      <button type="button" onClick={toggle} aria-expanded={!collapsed} aria-label={collapsed ? 'Open the sidebar' : 'Fold the sidebar'}
        title={collapsed ? 'Open the sidebar' : 'Fold the sidebar'}
        className="absolute -right-3 top-8 z-10 grid size-6 place-items-center rounded-full bg-[#FFFBF1] text-[#14653A] shadow-[0_2px_8px_rgba(0,0,0,0.3)] ring-1 ring-[#EADFC4] transition hover:scale-110 hover:bg-white">
        <svg aria-hidden="true" viewBox="0 0 24 24" className={`size-3.5 transition-transform ${collapsed ? '' : 'rotate-180'}`} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
      </button>
    </nav>
  );
}
