import { useEffect, useState } from 'react';
import SaleSheet from '../components/SaleSheet';
import { takesJobs } from '../lib/jobs';
import type { Perm } from '../lib/permissions';
import Icon, { type IconName } from '../components/Icon';
import Logo from '../components/Logo';
import { db, todayLagos } from '../db/db';
import { customerBalances } from '../db/debts';
import { hasPin } from '../db/pin';
import { formatNaira } from '../db/money';
import { periodRange, profitAndLoss, type ProfitReport } from '../db/reports';
import { requestSync, subscribeSyncStatus, type SyncStatus } from '../db/sync';
import { lowStockItems, type LowStockItem } from '../db/summary';
import type { Business, Sale } from '../db/types';
import { greeting } from '../lib/greeting';
import { useLive } from '../lib/useBusinessData';

function useSyncStatus(): SyncStatus | null {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  useEffect(() => subscribeSyncStatus(setStatus), []);
  return status;
}

type SyncLook = { label: string; full: string; tone: string; dot: string };

function syncMessage(s: SyncStatus | null): SyncLook {
  const green = 'bg-green-100 text-green-900';
  const amber = 'bg-[#FFF4DC] text-[#7A4B00]';
  const gray = 'bg-gray-100 text-gray-700';
  if (!s) return { label: '', full: '', tone: gray, dot: 'bg-gray-500' };
  if (s.stuck > 0) {
    const full = `${s.stuck} record(s) could not be saved to the cloud`;
    return { label: `${s.stuck} not saved`, full, tone: 'bg-[#FFE7E3] text-[#A12A1D]', dot: 'bg-[#A12A1D]' };
  }
  if (s.phase === 'offline') {
    const full = s.pending > 0
      ? `No network. ${s.pending} saved on this phone, will sync`
      : 'No network. Everything works, it will sync later';
    return { label: 'Offline', full, tone: amber, dot: 'bg-[#C98A12]' };
  }
  if (s.phase === 'signed_out') return { label: 'Signed out', full: 'Signed out', tone: gray, dot: 'bg-gray-500' };
  if (s.pending > 0) {
    return s.phase === 'syncing'
      ? { label: 'Saving…', full: 'Saving to the cloud…', tone: 'bg-blue-100 text-blue-900', dot: 'bg-blue-600 animate-pulse' }
      : { label: `${s.pending} waiting`, full: `${s.pending} saved on this phone, will sync`, tone: amber, dot: 'bg-[#C98A12]' };
  }
  return { label: 'All saved', full: 'All saved', tone: green, dot: 'bg-[#1A9650]' };
}

/** Soft coloured chips for the quick actions. The dark colours are set here because they are new. */
const TINT: Record<string, string> = {
  green: 'bg-[#E6F2E9] text-[#14653A]',
  amber: 'bg-[#FFF4DC] text-[#7A4B00]',
  blue: 'bg-[#E4EEF9] text-[#1D4E89] dark:bg-[#1B2C42] dark:text-[#9CC4F2]',
  violet: 'bg-[#EEE9FA] text-[#4B3A8F] dark:bg-[#2A2442] dark:text-[#C3B5F5]',
};

const CARD = 'border border-[#E3EAE1] bg-white shadow-[0_1px_2px_rgba(14,26,19,0.04)]';

export default function HomeScreen({
  business, can, name, onProfile, onJobs, onItems, onDebts, onExpenses, onProfit, onSummary, onSettings,
}: {
  business: Business;
  can: (p: Perm) => boolean;
  name?: string;
  onProfile: () => void;
  onJobs: () => void;
  onItems: () => void;
  onDebts: () => void;
  onExpenses: () => void;
  onProfit: () => void;
  onSummary: () => void;
  onSettings: () => void;
}) {
  const status = useSyncStatus();
  const sales = useLive<Sale[]>(
    async () => {
      const rows = await db.sales.where('business_id').equals(business.id).reverse().sortBy('created_at');
      return rows.filter((s) => !s.deleted_at);
    },
    [],
    [business.id],
  );
  const [openSale, setOpenSale] = useState<Sale | null>(null);
  const undone = new Set(sales.map((s) => s.reverses_id));
  const recent = sales.filter((s) => !s.reverses_id).slice(0, 5);
  const totalOwed = useLive(
    async () => {
      let total = 0;
      let count = 0;
      for (const balance of (await customerBalances(business.id)).values()) {
        if (balance > 0) { total += balance; count += 1; }
      }
      return { total, count };
    },
    { total: 0, count: 0 },
    [business.id],
  );
  const week = useLive<ProfitReport | null>(
    () => {
      const { from, to } = periodRange('week');
      return profitAndLoss(business.id, from, to);
    },
    null,
    [business.id],
  );

  const lastWeek = useLive<ProfitReport | null>(
    () => {
      const { from, to } = periodRange('week');
      const shift = (d: string, days: number) => {
        const x = new Date(`${d}T00:00:00Z`);
        x.setUTCDate(x.getUTCDate() + days);
        return x.toISOString().slice(0, 10);
      };
      // The same number of days as this week so far, so the comparison is fair.
      const span = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
      return profitAndLoss(business.id, shift(from, -7), shift(from, -7 + span));
    },
    null,
    [business.id],
  );
  const pinSet = useLive<boolean | null>(() => hasPin(), null, []);
  const lowStock = useLive<LowStockItem[]>(() => lowStockItems(business.id), [], [business.id]);
  const lateJobs = useLive(async () => {
    const t = todayLagos();
    return (await db.jobs.where('business_id').equals(business.id).toArray())
      .filter((j) => !j.deleted_at && j.status !== 'collected' && j.due_on && j.due_on < t).length;
  }, 0, [business.id]);
  const what = useLive(async () => {
    const out = new Map<string, string>();
    for (const sale of recent) {
      const lines = await db.sale_lines.where('sale_id').equals(sale.id).toArray();
      const first = lines[0] ? (await db.items.get(lines[0].item_id))?.name ?? 'Item' : 'Sale';
      out.set(sale.id, lines[0] ? `${lines[0].quantity} × ${first}${lines.length > 1 ? ` +${lines.length - 1} more` : ''}` : first);
    }
    return out;
  }, new Map<string, string>(), [recent.map((s) => s.id).join()]);

  const today = todayLagos();
  const salesToday = sales.filter((s) => s.occurred_on === today && !s.reverses_id && !undone.has(s.id));
  const todayTotal = sales.filter((s) => s.occurred_on === today).reduce((sum, s) => sum + s.total_kobo, 0);
  const msg = syncMessage(status);

  const { from } = periodRange('week');
  const bars = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${from}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    const date = d.toISOString().slice(0, 10);
    const total = sales.filter((s) => s.occurred_on === date).reduce((sum, s) => sum + s.total_kobo, 0);
    return { date, total, label: 'MTWTFSS'[i], future: date > today };
  });
  const peak = Math.max(1, ...bars.map((b) => b.total));
  const net = week?.netProfit ?? 0;
  const before = lastWeek?.netProfit ?? 0;
  const change = before > 0 ? Math.round(((net - before) / before) * 100) : null;

  const jobs = takesJobs(business.business_type);
  const owes = `${totalOwed.count} ${totalOwed.count === 1 ? 'customer owes' : 'customers owe'} you`;
  const all: { key: string; icon: IconName; tint: string; phone: string; title: string; sub: string; go: () => void; show: boolean }[] = [
    { key: 'exp', icon: 'expense', tint: 'amber', phone: 'Expense', title: 'Record an expense', sub: 'Rent, transport, supplies', go: onExpenses, show: can('expenses') },
    { key: 'items', icon: 'stock', tint: 'green', phone: 'Items', title: 'Items and stock', sub: 'Prices, restock, stock levels', go: onItems, show: true },
    { key: 'debt', icon: 'debt', tint: 'blue', phone: 'Debts', title: 'Collect a debt', sub: owes, go: onDebts, show: true },
    { key: 'jobs', icon: 'job', tint: 'violet', phone: 'Jobs', title: 'Jobs', sub: 'Drop-offs and pickups', go: onJobs, show: jobs },
    { key: 'profit', icon: 'chart', tint: 'green', phone: 'Profit', title: 'See profit and loss', sub: 'Today, week or month', go: onProfit, show: can('reports') },
    { key: 'sum', icon: 'summary', tint: 'blue', phone: 'Summary', title: 'Today’s summary', sub: 'The day at a glance', go: onSummary, show: can('reports') },
  ];
  const shortcuts = all.filter((x) => x.show);

  const attention: { key: string; icon: IconName; tone: string; title: string; sub: string; go: () => void }[] = [];
  if (pinSet === false) attention.push({ key: 'pin', icon: 'lock', tone: 'bg-[#FFF4DC] text-[#7A4B00]', title: 'Protect your books with a PIN', sub: 'It takes 10 seconds', go: onSettings });
  if (lowStock.length > 0) attention.push({ key: 'low', icon: 'alert', tone: 'bg-[#FFE7E3] text-[#A12A1D]', title: `${lowStock.length} ${lowStock.length === 1 ? 'item is' : 'items are'} running low`, sub: lowStock.slice(0, 3).map((i) => i.name).join(', '), go: onItems });
  if (lateJobs > 0) attention.push({ key: 'jobs', icon: 'job', tone: 'bg-[#FFF4DC] text-[#7A4B00]', title: `${lateJobs} ${lateJobs === 1 ? 'job is' : 'jobs are'} past the pickup date`, sub: 'Check Jobs', go: onJobs });

  const first = name?.trim();
  const costs = week ? Math.max(0, week.sales - net) : 0;
  const todayName = bars.find((b) => b.date === today)?.label;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col gap-5 p-4 pt-[max(1rem,env(safe-area-inset-top))] lg:max-w-[1180px] lg:gap-6 lg:px-8 lg:py-7">
      <header className="flex items-center gap-3">
        <button type="button" onClick={onProfile} aria-label="Open profile" className="shrink-0 rounded-[14px] ring-2 ring-[#E6F2E9] lg:hidden"><Logo business={business} /></button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] text-[#5B6B60] lg:hidden">{greeting()}{first ? `, ${first}` : ''}</p>
          <h1 className="line-clamp-2 text-xl font-extrabold leading-tight lg:hidden">{business.name}</h1>
          <h1 className="hidden text-[28px] font-extrabold leading-tight lg:block">{greeting()}{first ? `, ${first}` : ''}</h1>
          <p className="mt-1 hidden text-[#5B6B60] lg:block">Here is how {business.name} is doing</p>
        </div>
        {msg.label && (
          <button type="button" onClick={() => requestSync(0)} aria-label={`${msg.full}. Tap to sync now`} title={msg.full}
            className={`flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold ${msg.tone}`}>
            <span aria-hidden="true" className={`size-2 rounded-full ${msg.dot}`} />
            {msg.label}
          </button>
        )}
      </header>

      {can('reports') && (
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3 lg:gap-5 [&>*]:min-w-0">
          <button type="button" onClick={onProfit}
            className="relative flex flex-col gap-4 overflow-hidden rounded-[28px] p-5 text-left text-white shadow-[0_18px_40px_-18px_rgba(15,74,44,0.75)] transition active:scale-[0.99] lg:col-span-2 lg:p-7"
            style={{ background: 'linear-gradient(155deg,#0F4A2C 0%,#14653A 62%,#1C7A49 100%)' }}>
            <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-[#2FA866]/30 blur-3xl" />
            <span className="relative flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#CFE7D7]">{net < 0 ? 'Loss this week' : 'Profit this week'}</span>
              {change !== null && (
                <span className="rounded-full bg-white/[0.16] px-2.5 py-1 text-[13px] font-semibold">
                  {change >= 0 ? '↑ +' : '↓ '}{change}% vs last week
                </span>
              )}
            </span>
            <span className="relative">
              {week ? (
                <span className="block text-[44px] font-extrabold leading-[1.05] tracking-tight lg:text-[56px]">{formatNaira(Math.abs(net))}</span>
              ) : (
                <span className="block h-[46px] w-44 animate-pulse rounded-xl bg-white/20 lg:h-[59px]" />
              )}
              {week?.isEstimate && (
                <span className="mt-1.5 block text-[13px] text-[#FFD27A]">Estimate. Some items have no cost price yet.</span>
              )}
            </span>

            <span className="relative grid grid-cols-2 gap-2.5">
              <span className="rounded-2xl bg-white/[0.12] px-3.5 py-2.5">
                <span className="block text-xs text-[#CFE7D7]">Sales</span>
                <span className="block font-extrabold">{week ? formatNaira(week.sales) : '…'}</span>
              </span>
              <span className="rounded-2xl bg-white/[0.12] px-3.5 py-2.5">
                <span className="block text-xs text-[#CFE7D7]">Costs</span>
                <span className="block font-extrabold">{week ? formatNaira(costs) : '…'}</span>
              </span>
            </span>

            <span aria-hidden="true" className="relative">
              <span className="flex h-20 items-end gap-2 lg:h-[120px] lg:gap-2.5">
                {bars.map((b) => (
                  <span key={b.date} className="flex-1 rounded-[8px]" style={{
                    height: `${Math.max(6, Math.round((Math.max(0, b.total) / peak) * 100))}%`,
                    background: b.date === today ? '#FFD27A' : b.future ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.30)',
                  }} />
                ))}
              </span>
              <span className="mt-1.5 flex gap-2 text-xs text-[#CFE7D7] lg:gap-2.5">
                {bars.map((b) => <span key={b.date} className={`flex-1 text-center ${b.date === today ? 'font-extrabold text-[#FFD27A]' : ''}`}>{b.label}</span>)}
              </span>
            </span>
            <span className="sr-only">Sales each day this week{todayName ? `, today is ${todayName}` : ''}. See profit and loss.</span>
          </button>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-5">
            <button type="button" onClick={onSummary} className={`${CARD} flex min-w-0 flex-col gap-1 rounded-[22px] p-4 text-left transition active:scale-[0.98] lg:justify-center`}>
              <span className="flex items-center gap-2 text-[13px] font-semibold text-[#5B6B60]">
                <span className={`flex size-7 items-center justify-center rounded-lg ${TINT.green}`}><Icon name="summary" size={16} /></span>
                Sold today
              </span>
              <span className="mt-1 truncate text-2xl font-extrabold">{formatNaira(todayTotal)}</span>
              <span className="text-[13px] text-[#5B6B60]">{salesToday.length} {salesToday.length === 1 ? 'sale' : 'sales'}</span>
            </button>
            <button type="button" onClick={onDebts} className="flex min-w-0 flex-col gap-1 rounded-[22px] border border-[#F3DFAE] bg-[#FFF4DC] p-4 text-left text-[#7A4B00] transition active:scale-[0.98] lg:justify-center">
              <span className="flex items-center gap-2 text-[13px] font-semibold">
                <span className="flex size-7 items-center justify-center rounded-lg bg-[#FFE7B0] text-[#7A4B00] dark:bg-[#5A4820] dark:text-[#FFD27A]"><Icon name="debt" size={16} /></span>
                Owed to you
              </span>
              <span className="mt-1 truncate text-2xl font-extrabold">{formatNaira(totalOwed.total)}</span>
              <span className="text-[13px]">{totalOwed.count} {totalOwed.count === 1 ? 'customer' : 'customers'}</span>
            </button>
          </div>
        </div>
      )}

      <section aria-label="Quick actions" className="flex flex-col gap-2.5">
        <h2 className="text-[17px] font-extrabold lg:hidden">Quick actions</h2>
        <div className="-mx-4 flex scroll-pl-4 snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-4 lg:overflow-visible lg:px-0 lg:pb-0">
          {shortcuts.map((x) => (
            <button key={x.key} type="button" onClick={x.go}
              className="group flex min-h-11 w-[78px] shrink-0 snap-start flex-col lg:w-auto items-center gap-1.5 text-[13px] font-semibold lg:min-h-[72px] lg:flex-row lg:gap-3.5 lg:rounded-[20px] lg:border lg:border-[#E3EAE1] lg:bg-white lg:p-4 lg:text-left lg:text-base lg:transition lg:hover:border-[#B9C6B8]">
              <span className={`flex size-14 items-center justify-center rounded-[20px] transition group-active:scale-95 lg:size-12 lg:rounded-[14px] ${TINT[x.tint]}`}>
                <Icon name={x.icon} size={24} />
              </span>
              <span className="lg:flex lg:flex-col">
                <span className="lg:hidden">{x.phone}</span>
                <span className="hidden font-extrabold lg:inline">{x.title}</span>
                <span className="hidden text-[13px] font-normal text-[#5B6B60] lg:block">{x.sub}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start [&>*]:min-w-0">
        <section className="flex flex-col gap-2.5">
          <h2 className="text-[17px] font-extrabold">Needs attention</h2>
          {attention.length === 0 && (
            <p className={`${CARD} flex items-center gap-3 rounded-[20px] p-4 text-[#5B6B60]`}>
              <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${TINT.green}`}>
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
              </span>
              All clear. Nothing needs your attention right now.
            </p>
          )}
          {attention.map((a) => (
            <button key={a.key} type="button" onClick={a.go} className={`${CARD} flex min-h-16 w-full items-center gap-3 rounded-[20px] p-3 text-left transition active:scale-[0.99]`}>
              <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${a.tone}`}><Icon name={a.icon} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{a.title}</span>
                <span className="block truncate text-[13px] text-[#5B6B60]">{a.sub}</span>
              </span>
              <span className="text-[#5B6B60]"><Icon name="chevron" size={18} /></span>
            </button>
          ))}
        </section>

        <section className="flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[17px] font-extrabold">Recent sales</h2>
            {can('reports') && <button type="button" onClick={onSummary} className="min-h-9 text-sm font-semibold text-[#14653A]">See all</button>}
          </div>
          {recent.length === 0 ? (
            <p className={`${CARD} rounded-[20px] p-4 text-[#5B6B60]`}>No sales yet. Tap New sale to start.</p>
          ) : (
            <ul className={`${CARD} overflow-hidden rounded-[22px]`}>
              {recent.map((s) => (
                <li key={s.id} className="border-b border-[#E3EAE1] last:border-b-0">
                  <button type="button" onClick={() => setOpenSale(s)} className="flex min-h-16 w-full items-center gap-3 px-3.5 py-2.5 text-left transition active:bg-[#E6F2E9]/60">
                    <span aria-hidden="true" className={`flex size-11 shrink-0 items-center justify-center rounded-full font-extrabold ${undone.has(s.id) ? 'bg-gray-100 text-gray-500' : 'bg-[#E6F2E9] text-[#0F4A2C]'}`}>
                      {(what.get(s.id) ?? '?').replace(/^[\d.]+ × /, '').charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{what.get(s.id) ?? 'Sale'}</span>
                      <span className="block text-[13px] text-[#5B6B60]">
                        {new Date(s.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}
                        {undone.has(s.id) ? ' · Cancelled' : ''}
                      </span>
                    </span>
                    <span className={`font-extrabold ${undone.has(s.id) ? 'text-gray-500 line-through' : ''}`}>{formatNaira(s.total_kobo)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {openSale && <SaleSheet canCancel={can('cancel')} sale={openSale} cancelled={undone.has(openSale.id)} onClose={() => setOpenSale(null)} />}
    </main>
  );
}
