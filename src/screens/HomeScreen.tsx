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

type SyncLook = { label: string; full: string; dot: string };

function syncMessage(s: SyncStatus | null): SyncLook {
  if (!s) return { label: '', full: '', dot: 'bg-gray-400' };
  if (s.stuck > 0) {
    return { label: `${s.stuck} not saved`, full: `${s.stuck} record(s) could not be saved to the cloud`, dot: 'bg-[#C0392B]' };
  }
  if (s.phase === 'offline') {
    const full = s.pending > 0
      ? `No network. ${s.pending} saved on this phone, will sync`
      : 'No network. Everything works, it will sync later';
    return { label: 'Offline', full, dot: 'bg-[#D9A21B]' };
  }
  if (s.phase === 'signed_out') return { label: 'Signed out', full: 'Signed out', dot: 'bg-gray-400' };
  if (s.pending > 0) {
    return s.phase === 'syncing'
      ? { label: 'Saving…', full: 'Saving to the cloud…', dot: 'bg-[#2F7DD1] animate-pulse' }
      : { label: `${s.pending} waiting`, full: `${s.pending} saved on this phone, will sync`, dot: 'bg-[#D9A21B]' };
  }
  return { label: 'All saved', full: 'All saved', dot: 'bg-[#1A9650]' };
}

// Ledger look: warm paper, thin rules, flat cards. Dark colours are set next to each light one.
const PAPER_EDGE = 'border border-[#E4DFCF] bg-[#FFFDF8] dark:border-[#2A3A30] dark:bg-[#18221C]';
// Soft shadows. In dark mode a plain shadow cannot be seen, so there is a faint top highlight as well.
const SHADOW = 'shadow-[0_1px_2px_rgba(29,42,34,0.05),0_8px_18px_-12px_rgba(29,42,34,0.22)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_10px_20px_-12px_rgba(0,0,0,0.8)]';
const SHADOW_LG = 'shadow-[0_1px_2px_rgba(29,42,34,0.06),0_16px_32px_-16px_rgba(29,42,34,0.3)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_18px_34px_-14px_rgba(0,0,0,0.85)]';
const PAPER = `${PAPER_EDGE} ${SHADOW}`;
const RULE = 'border-[#E4DFCF] dark:border-[#2A3A30]';
const MUTED = 'text-[#6A6F62] dark:text-[#9FAEA4]';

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
  const all: { key: string; icon: IconName; phone: string; title: string; sub: string; go: () => void; show: boolean }[] = [
    { key: 'exp', icon: 'expense', phone: 'Expense', title: 'Record an expense', sub: 'Rent, transport, supplies', go: onExpenses, show: can('expenses') },
    { key: 'items', icon: 'stock', phone: 'Items', title: 'Items and stock', sub: 'Prices, restock, stock levels', go: onItems, show: true },
    { key: 'debt', icon: 'debt', phone: 'Debts', title: 'Collect a debt', sub: owes, go: onDebts, show: true },
    { key: 'jobs', icon: 'job', phone: 'Jobs', title: 'Jobs', sub: 'Drop-offs and pickups', go: onJobs, show: jobs },
    { key: 'profit', icon: 'chart', phone: 'Profit', title: 'See profit and loss', sub: 'Today, week or month', go: onProfit, show: can('reports') },
    { key: 'sum', icon: 'summary', phone: 'Summary', title: 'Today’s summary', sub: 'The day at a glance', go: onSummary, show: can('reports') },
  ];
  const shortcuts = all.filter((x) => x.show);

  const attention: { key: string; icon: IconName; rule: string; title: string; sub: string; go: () => void }[] = [];
  if (pinSet === false) attention.push({ key: 'pin', icon: 'lock', rule: 'border-l-[#D9A21B]', title: 'Protect your books with a PIN', sub: 'It takes 10 seconds', go: onSettings });
  if (lowStock.length > 0) attention.push({ key: 'low', icon: 'alert', rule: 'border-l-[#C0392B]', title: `${lowStock.length} ${lowStock.length === 1 ? 'item is' : 'items are'} running low`, sub: lowStock.slice(0, 3).map((i) => i.name).join(', '), go: onItems });
  if (lateJobs > 0) attention.push({ key: 'jobs', icon: 'job', rule: 'border-l-[#D9A21B]', title: `${lateJobs} ${lateJobs === 1 ? 'job is' : 'jobs are'} past the pickup date`, sub: 'Check Jobs', go: onJobs });

  const first = name?.trim();
  const costs = week ? Math.max(0, week.sales - net) : 0;
  const todayName = bars.find((b) => b.date === today)?.label;
  const dateLine = new Intl.DateTimeFormat('en-NG', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' }).format(new Date());
  const profitTone = net < 0 ? 'text-[#A12A1D] dark:text-[#FFB4A8]' : 'text-[#14653A] dark:text-[#8FD6AC]';
  const syncButton = msg.label && (
    <button type="button" onClick={() => requestSync(0)} aria-label={`${msg.full}. Tap to sync now`} title={msg.full}
      className={`flex h-9 items-center gap-1.5 text-xs font-bold ${MUTED}`}>
      <span aria-hidden="true" className={`size-2 rounded-full ${msg.dot}`} />
      {msg.label}
    </button>
  );

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col gap-5 p-4 pt-[max(1rem,env(safe-area-inset-top))] lg:max-w-[1180px] lg:gap-6 lg:px-8 lg:py-7">
      <header className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <p className={`text-[11px] font-bold uppercase tracking-[0.14em] ${MUTED}`}>{dateLine}</p>
          {syncButton}
        </div>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="line-clamp-2 text-2xl font-extrabold leading-tight lg:hidden">{business.name}</h1>
            <h1 className="hidden text-[28px] font-extrabold leading-tight lg:block">{greeting()}{first ? `, ${first}` : ''}</h1>
            <p className={`mt-0.5 ${MUTED}`}>
              <span className="lg:hidden">{greeting()}{first ? `, ${first}` : ''}</span>
              <span className="hidden lg:inline">Here is how {business.name} is doing</span>
            </p>
          </div>
          <button type="button" onClick={onProfile} aria-label="Open profile" className="shrink-0 lg:hidden"><Logo business={business} size="size-12" /></button>
        </div>
      </header>

      {can('reports') && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-5 [&>*]:min-w-0">
          <button type="button" onClick={onProfit} className={`${PAPER_EDGE} ${SHADOW_LG} flex flex-col gap-3 rounded-[14px] p-4 text-left transition active:bg-[#F6F3EA] dark:active:bg-[#1D2A22] lg:col-span-2 lg:p-6`}>
            <span className="flex items-center justify-between gap-2">
              <span className={`text-[11px] font-bold uppercase tracking-[0.14em] ${MUTED}`}>{net < 0 ? 'Loss this week' : 'Profit this week'}</span>
              {change !== null && (
                <span className={`text-[13px] font-bold ${change >= 0 ? 'text-[#14653A] dark:text-[#8FD6AC]' : 'text-[#A12A1D] dark:text-[#FFB4A8]'}`}>
                  {change >= 0 ? '▲ ' : '▼ '}{Math.abs(change)}% vs last week
                </span>
              )}
            </span>

            <span>
              {week ? (
                <span className={`block text-[42px] font-extrabold leading-none tracking-tight tabular-nums lg:text-[52px] ${profitTone}`}>{formatNaira(Math.abs(net))}</span>
              ) : (
                <span className="block h-[42px] w-44 animate-pulse rounded bg-[#E4DFCF] dark:bg-[#2A3A30]" />
              )}
              {week?.isEstimate && (
                <span className="mt-2 block text-[13px] italic text-[#8A5A00] dark:text-[#FFD27A]">Estimate. Some items have no cost price yet.</span>
              )}
            </span>

            <span className={`flex flex-col gap-1.5 border-t pt-3 ${RULE}`}>
              <span className="flex items-baseline gap-2">
                <span>Sales</span>
                <span aria-hidden="true" className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-[#BDB7A3] dark:border-[#4A5E51]" />
                <span className="font-bold tabular-nums">{week ? formatNaira(week.sales) : '…'}</span>
              </span>
              <span className="flex items-baseline gap-2">
                <span>Costs</span>
                <span aria-hidden="true" className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-[#BDB7A3] dark:border-[#4A5E51]" />
                <span className="font-bold tabular-nums">{week ? `−${formatNaira(costs)}` : '…'}</span>
              </span>
            </span>

            <span aria-hidden="true" className={`border-t-[3px] border-double pt-3 ${RULE}`}>
              <span className="flex h-16 items-end gap-2.5 lg:h-[110px]">
                {bars.map((b) => {
                  const h = `${Math.max(6, Math.round((Math.max(0, b.total) / peak) * 100))}%`;
                  return (
                    <span key={b.date} className="flex h-full flex-1 items-end justify-center">
                      {b.future ? (
                        <span className="h-1.5 w-3/5 border-b border-dashed border-[#BDB7A3] dark:border-[#4A5E51]" />
                      ) : (
                        <span style={{ height: h }} className={`w-3/5 rounded-t-[3px] ${b.date === today ? 'bg-[#14653A] dark:bg-[#8FD6AC]' : 'bg-[#1D2A22]/20 dark:bg-white/25'}`} />
                      )}
                    </span>
                  );
                })}
              </span>
              <span className={`mt-1.5 flex gap-2.5 text-xs ${MUTED}`}>
                {bars.map((b) => <span key={b.date} className={`flex-1 text-center ${b.date === today ? 'font-extrabold text-[#14653A] dark:text-[#8FD6AC]' : ''}`}>{b.label}</span>)}
              </span>
            </span>
            <span className="sr-only">Sales each day this week{todayName ? `, today is ${todayName}` : ''}. See profit and loss.</span>
          </button>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-5">
            <button type="button" onClick={onSummary} className={`${PAPER} flex min-w-0 flex-col gap-0.5 rounded-xl border-l-[4px] border-l-[#14653A] p-3.5 text-left transition active:bg-[#F6F3EA] dark:border-l-[#8FD6AC] dark:active:bg-[#1D2A22] lg:justify-center`}>
              <span className={`text-[11px] font-bold uppercase tracking-[0.12em] ${MUTED}`}>Sold today</span>
              <span className="mt-1 truncate text-[22px] font-extrabold tabular-nums">{formatNaira(todayTotal)}</span>
              <span className={`text-[13px] ${MUTED}`}>{salesToday.length} {salesToday.length === 1 ? 'sale' : 'sales'}</span>
            </button>
            <button type="button" onClick={onDebts} className={`${PAPER} flex min-w-0 flex-col gap-0.5 rounded-xl border-l-[4px] border-l-[#D9A21B] p-3.5 text-left transition active:bg-[#F6F3EA] dark:border-l-[#D9A21B] dark:active:bg-[#1D2A22] lg:justify-center`}>
              <span className={`text-[11px] font-bold uppercase tracking-[0.12em] ${MUTED}`}>Owed to you</span>
              <span className="mt-1 truncate text-[22px] font-extrabold tabular-nums">{formatNaira(totalOwed.total)}</span>
              <span className={`text-[13px] ${MUTED}`}>{totalOwed.count} {totalOwed.count === 1 ? 'customer' : 'customers'}</span>
            </button>
          </div>
        </div>
      )}

      <section aria-label="Quick actions" className="flex flex-col gap-2.5">
        <h2 className={`text-[11px] font-bold uppercase tracking-[0.14em] ${MUTED}`}>Quick actions</h2>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 lg:gap-4">
          {shortcuts.map((x) => (
            <button key={x.key} type="button" onClick={x.go}
              className={`${PAPER} flex min-h-14 items-center gap-3 rounded-xl px-3.5 text-left font-bold transition active:bg-[#F6F3EA] dark:active:bg-[#1D2A22] lg:min-h-[72px] lg:px-4`}>
              <span className="shrink-0 text-[#14653A] dark:text-[#8FD6AC]"><Icon name={x.icon} size={22} /></span>
              <span className="min-w-0">
                <span className="block lg:hidden">{x.phone}</span>
                <span className="hidden lg:block">{x.title}</span>
                <span className={`hidden text-[13px] font-normal lg:block ${MUTED}`}>{x.sub}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start [&>*]:min-w-0">
        <section className="flex flex-col gap-2.5">
          <h2 className={`text-[11px] font-bold uppercase tracking-[0.14em] ${MUTED}`}>Needs attention</h2>
          <ul className={`${PAPER} overflow-hidden rounded-xl`}>
            {attention.length === 0 && (
              <li className={`flex items-center gap-3 border-l-[4px] border-l-[#14653A] p-3.5 dark:border-l-[#8FD6AC] ${MUTED}`}>
                <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                All clear. Nothing needs your attention.
              </li>
            )}
            {attention.map((a) => (
              <li key={a.key} className={`border-b last:border-b-0 ${RULE}`}>
                <button type="button" onClick={a.go} className={`flex min-h-16 w-full items-center gap-3 border-l-[4px] p-3.5 text-left transition active:bg-[#F6F3EA] dark:active:bg-[#1D2A22] ${a.rule}`}>
                  <span className={`shrink-0 ${MUTED}`}><Icon name={a.icon} size={20} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{a.title}</span>
                    <span className={`block truncate text-[13px] ${MUTED}`}>{a.sub}</span>
                  </span>
                  <span className={MUTED}><Icon name="chevron" size={18} /></span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between">
            <h2 className={`text-[11px] font-bold uppercase tracking-[0.14em] ${MUTED}`}>Recent sales</h2>
            {can('reports') && <button type="button" onClick={onSummary} className="min-h-9 text-sm font-bold text-[#14653A] dark:text-[#8FD6AC]">See all</button>}
          </div>
          {recent.length === 0 ? (
            <p className={`${PAPER} rounded-xl p-4 ${MUTED}`}>No sales yet. Tap New sale to start.</p>
          ) : (
            <ul className={`${PAPER} overflow-hidden rounded-xl`}>
              {recent.map((s) => {
                const cancelled = undone.has(s.id);
                return (
                  <li key={s.id} className={`border-b last:border-b-0 ${RULE}`}>
                    <button type="button" onClick={() => setOpenSale(s)} className="flex min-h-16 w-full items-center gap-3 px-3.5 py-2.5 text-left transition active:bg-[#F6F3EA] dark:active:bg-[#1D2A22]">
                      <span className={`w-11 shrink-0 text-[13px] tabular-nums ${MUTED}`}>
                        <span className="block font-bold">{new Date(s.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}</span>
                        {s.occurred_on !== today && (
                          <span className="block text-xs">{new Date(`${s.occurred_on}T00:00:00`).toLocaleDateString('en-NG', { weekday: 'short' })}</span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate font-semibold ${cancelled ? MUTED : ''}`}>{what.get(s.id) ?? 'Sale'}</span>
                        {cancelled && <span className="block text-xs font-bold uppercase tracking-wide text-[#A12A1D] dark:text-[#FFB4A8]">Cancelled</span>}
                      </span>
                      <span className={`font-extrabold tabular-nums ${cancelled ? `line-through ${MUTED}` : ''}`}>{formatNaira(s.total_kobo)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {openSale && <SaleSheet canCancel={can('cancel')} sale={openSale} cancelled={undone.has(openSale.id)} onClose={() => setOpenSale(null)} />}
    </main>
  );
}
