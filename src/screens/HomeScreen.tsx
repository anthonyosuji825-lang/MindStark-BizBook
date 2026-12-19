import { useEffect, useState } from 'react';
import SaleSheet from '../components/SaleSheet';
import { takesJobs } from '../lib/jobs';
import type { Perm } from '../lib/permissions';
import Icon, { type IconName } from '../components/Icon';
import Logo from '../components/Logo';
import { Tile } from '../components/ItemCards';
import { db, todayLagos } from '../db/db';
import { customerBalances } from '../db/debts';
import { hasPin } from '../db/pin';
import { formatNaira } from '../db/money';
import { periodRange, profitAndLoss, type ProfitReport } from '../db/reports';
import { requestSync, subscribeSyncStatus, type SyncStatus } from '../db/sync';
import { lowStockItems, type LowStockItem } from '../db/summary';
import type { Business, PaymentMethod, Sale } from '../db/types';
import { greeting } from '../lib/greeting';
import { useLive } from '../lib/useBusinessData';
import MobileDashboard from './MobileDashboard';
import { useIsDesktop } from '../lib/useIsDesktop';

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

type SaleInfo = { name: string; qty: number; more: number; paid: number; method: PaymentMethod | null; customer: string | null };
const METHOD_LABEL: Record<PaymentMethod, string> = { cash: 'Cash', transfer: 'Transfer', pos: 'POS' };

/** ₦45k, ₦1.2m: short enough to sit above a chart bar. */
function short(kobo: number): string {
  const n = Math.round(kobo / 100);
  if (n >= 1_000_000) return `₦${+(n / 1_000_000).toFixed(1)}m`;
  if (n >= 1_000) return `₦${+(n / 1_000).toFixed(1)}k`;
  return `₦${n}`;
}

function dayLabel(day: string, today: string): string {
  if (day === today) return 'Today';
  const y = new Date(`${today}T00:00:00Z`);
  y.setUTCDate(y.getUTCDate() - 1);
  if (day === y.toISOString().slice(0, 10)) return 'Yesterday';
  return new Intl.DateTimeFormat('en-NG', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
}

export default function HomeScreen(props: Parameters<typeof DesktopHome>[0]) {
  const desktop = useIsDesktop();
  return desktop ? <DesktopHome {...props} /> : <MobileDashboard {...props} />;
}

function DesktopHome({
  business, can, name, onProfile, onJobs, onItems, onDebts, onExpenses, onProfit, onSummary, onHistory, onSettings,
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
  onHistory: () => void;
  onArchive: () => void;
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
  const recent = sales.filter((s) => !s.reverses_id).slice(0, 6);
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
    const out = new Map<string, SaleInfo>();
    for (const sale of recent) {
      const lines = await db.sale_lines.where('sale_id').equals(sale.id).toArray();
      const firstItem = lines[0] ? (await db.items.get(lines[0].item_id))?.name ?? 'Item' : 'Sale';
      const pays = (await db.payments.where('sale_id').equals(sale.id).toArray()).filter((p) => !p.deleted_at);
      const reversed = new Set(pays.map((p) => p.reverses_id).filter((id): id is string => !!id));
      const real = pays.filter((p) => !p.reverses_id && !reversed.has(p.id));
      const customer = sale.customer_id ? (await db.customers.get(sale.customer_id))?.name ?? null : null;
      out.set(sale.id, {
        name: firstItem,
        qty: lines[0]?.quantity ?? 0,
        more: Math.max(0, lines.length - 1),
        paid: real.reduce((sum, p) => sum + p.amount_kobo, 0),
        method: real[0]?.method ?? null,
        customer,
      });
    }
    return out;
  }, new Map<string, SaleInfo>(), [recent.map((s) => s.id).join()]);

  const today = todayLagos();
  const days = recent.reduce<{ day: string; index: number; rows: Sale[]; count: number; total: number }[]>((acc, s) => {
    let g = acc[acc.length - 1];
    if (!g || g.day !== s.occurred_on) { g = { day: s.occurred_on, index: acc.length, rows: [], count: 0, total: 0 }; acc.push(g); }
    g.rows.push(s);
    if (!undone.has(s.id)) { g.count += 1; g.total += s.total_kobo; }
    return acc;
  }, []);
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
    <main className="mx-auto flex w-full flex-1 max-w-sm flex-col gap-5 p-4 pt-[max(1rem,env(safe-area-inset-top))] lg:max-w-[1180px] lg:gap-6 lg:px-8 lg:py-7">
      <header className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <p className={`text-[11px] font-bold uppercase tracking-[0.14em] ${MUTED}`}>{dateLine}</p>
          {syncButton}
        </div>
        {/* Phone: the person comes first, the business sits under them as a badge. */}
        <div className="mt-1 flex items-center gap-3.5 lg:hidden">
          <button type="button" onClick={onProfile} aria-label="Open profile" className="shrink-0 rounded-[20px] shadow-[0_8px_18px_-8px_rgba(20,101,58,0.55)] ring-2 ring-[#FFFDF8] dark:ring-[#18221C]">
            <Logo business={business} size="size-14" />
          </button>
          <div className="min-w-0 flex-1">
            {first ? (
              <>
                <p className={`text-[13px] font-semibold ${MUTED}`}>{greeting()}</p>
                <h1 className="truncate text-[28px] font-extrabold leading-[1.1] tracking-tight">{first}</h1>
                <span className={`${PAPER} mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-bold shadow-none`}>
                  <span className="shrink-0 text-[#14653A] dark:text-[#8FD6AC]"><Icon name="stock" size={14} /></span>
                  <span className="truncate">{business.name}</span>
                </span>
              </>
            ) : (
              <>
                <p className={`text-[13px] font-semibold ${MUTED}`}>{greeting()}</p>
                <h1 className="line-clamp-2 text-2xl font-extrabold leading-tight">{business.name}</h1>
              </>
            )}
          </div>
        </div>
        <div className="hidden lg:block">
          <h1 className="text-[28px] font-extrabold leading-tight">{greeting()}{first ? `, ${first}` : ''}</h1>
          <p className={`mt-0.5 ${MUTED}`}>Here is how {business.name} is doing</p>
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
              <span className="flex h-[84px] items-end gap-2.5 lg:h-[130px]">
                {bars.map((b) => {
                  const isToday = b.date === today;
                  return (
                    <span key={b.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                      {b.future ? (
                        <span className="h-1.5 w-3/5 border-b border-dashed border-[#BDB7A3] dark:border-[#4A5E51]" />
                      ) : (
                        <>
                          {isToday && b.total > 0 && <span className="text-[10px] font-extrabold leading-none tabular-nums text-[#14653A] dark:text-[#8FD6AC]">{short(b.total)}</span>}
                          <span style={{ height: `${Math.max(4, Math.round((Math.max(0, b.total) / peak) * 56))}px` }}
                            className={`w-3/5 rounded-t-[3px] ${isToday ? 'bg-gradient-to-t from-[#14653A] to-[#2C9A62] dark:from-[#5FBF8A] dark:to-[#8FD6AC]' : 'bg-[#1D2A22]/20 dark:bg-white/25'}`} />
                        </>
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

          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-1 lg:gap-5">
            {[
              { key: 'sold', shimmer: 'bb-sheen-green', icon: 'chart' as IconName, label: 'Sold today', value: formatNaira(todayTotal), sub: `${salesToday.length} ${salesToday.length === 1 ? 'sale' : 'sales'}`, go: onSummary },
              { key: 'owed', shimmer: 'bb-sheen-amber', icon: 'debt' as IconName, label: 'Owed to you', value: formatNaira(totalOwed.total), sub: `${totalOwed.count} ${totalOwed.count === 1 ? 'customer' : 'customers'}`, go: onDebts },
            ].map((c) => (
              <button key={c.key} type="button" onClick={c.go}
                className={`bb-sheen ${c.shimmer} ${PAPER_EDGE} ${SHADOW_LG} flex min-w-0 flex-col gap-3 rounded-[18px] p-4 text-left transition active:scale-[0.98] active:bg-[#F6F3EA] dark:active:bg-[#1D2A22] lg:justify-center lg:active:scale-100`}>
                <span className="flex items-center justify-between gap-2">
                  <span className={`whitespace-nowrap text-[11px] font-bold uppercase tracking-[0.1em] ${MUTED}`}>{c.label}</span>
                  <span className="flex size-8 shrink-0 max-[380px]:hidden items-center justify-center rounded-full bg-[#1D2A22]/[0.06] text-[#1D2A22]/70 dark:bg-white/10 dark:text-white/70"><Icon name={c.icon} size={16} /></span>
                </span>
                <span>
                  <span className="block truncate text-[24px] font-extrabold leading-none tabular-nums">{c.value}</span>
                  <span className={`mt-1.5 block text-[13px] ${MUTED}`}>{c.sub}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <section aria-label="Quick actions" className="flex flex-col gap-2.5">
        <h2 className={`text-[11px] font-bold uppercase tracking-[0.14em] ${MUTED}`}>Quick actions</h2>
        <div className="grid grid-cols-3 gap-2.5 lg:gap-4">
          {shortcuts.map((x) => (
            <button key={x.key} type="button" onClick={x.go}
              className={`${PAPER} flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-xl px-2 text-center font-bold transition active:scale-[0.97] active:bg-[#F6F3EA] dark:active:bg-[#1D2A22] lg:min-h-[72px] lg:flex-row lg:justify-start lg:gap-3 lg:px-4 lg:text-left lg:active:scale-100`}>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC] lg:size-auto lg:bg-transparent lg:dark:bg-transparent"><Icon name={x.icon} size={20} /></span>
              <span className="min-w-0">
                <span className="block text-[13px] lg:hidden">{x.phone}</span>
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
            <button type="button" onClick={onHistory} className="min-h-9 text-sm font-bold text-[#14653A] dark:text-[#8FD6AC]">See all</button>
          </div>
          {recent.length === 0 ? (
            <div className={`${PAPER} flex flex-col items-center gap-1 rounded-xl px-4 py-8 text-center`}>
              <span className="flex size-12 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name="plus" size={24} /></span>
              <span className="mt-2 font-extrabold">No sales yet</span>
              <span className={`text-[13px] ${MUTED}`}>Tap New sale to record your first one.</span>
            </div>
          ) : (
            <div className={`${PAPER} overflow-hidden rounded-xl`}>
              {days.map((d) => (
                <div key={d.day}>
                  <div className={`flex items-baseline gap-2 border-b bg-[#F6F3EA] px-3.5 py-2 dark:bg-[#141D17] ${RULE} ${d.index > 0 ? 'border-t' : ''}`}>
                    <span className="text-[11px] font-extrabold uppercase tracking-[0.12em]">{dayLabel(d.day, today)}</span>
                    <span aria-hidden="true" className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-[#BDB7A3] dark:border-[#4A5E51]" />
                    <span className={`text-[13px] font-bold tabular-nums ${MUTED}`}>{d.count} {d.count === 1 ? 'sale' : 'sales'} · {formatNaira(d.total)}</span>
                  </div>
                  <ul>
                    {d.rows.map((s) => {
                      const cancelled = undone.has(s.id);
                      const info = what.get(s.id);
                      const owing = info ? Math.max(0, s.total_kobo - info.paid) : 0;
                      const status = !info || cancelled ? null
                        : owing === 0 ? { text: info.method ? `Paid · ${METHOD_LABEL[info.method]}` : 'Paid', cls: 'text-[#14653A] bg-[#14653A]/10 dark:text-[#8FD6AC] dark:bg-[#8FD6AC]/15' }
                        : info.paid > 0 ? { text: `Owes ${short(owing)}`, cls: 'text-[#8A5A00] bg-[#D9A21B]/20 dark:text-[#FFD27A] dark:bg-[#D9A21B]/20' }
                        : { text: 'On credit', cls: 'text-[#8A5A00] bg-[#D9A21B]/20 dark:text-[#FFD27A] dark:bg-[#D9A21B]/20' };
                      return (
                        <li key={s.id} className={`border-b last:border-b-0 ${RULE}`}>
                          <button type="button" onClick={() => setOpenSale(s)} className="flex min-h-[72px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition active:bg-[#F6F3EA] dark:active:bg-[#1D2A22]">
                            <span className={`relative shrink-0 ${cancelled ? 'opacity-40 grayscale' : ''}`}>
                              <Tile name={info?.name ?? 'Sale'} size={42} />
                              {info && info.more > 0 && (
                                <span className="absolute -bottom-1 -right-1.5 rounded-full border-2 border-[#FFFDF8] bg-[#1D2A22] px-1.5 text-[10px] font-extrabold leading-4 text-white dark:border-[#18221C] dark:bg-[#8FD6AC] dark:text-[#101712]">+{info.more}</span>
                              )}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className={`block truncate font-bold ${cancelled ? MUTED : ''}`}>
                                {info ? (info.qty > 0 ? `${info.qty} × ${info.name}` : info.name) : 'Sale'}
                              </span>
                              <span className={`mt-1 flex items-center gap-1.5 text-[12px] ${MUTED}`}>
                                <span className="shrink-0 whitespace-nowrap tabular-nums">{new Date(s.created_at).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}</span>
                                {cancelled ? (
                                  <span className="shrink-0 rounded-full bg-[#A12A1D]/10 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-[#A12A1D] dark:bg-[#FFB4A8]/15 dark:text-[#FFB4A8]">Cancelled</span>
                                ) : status && (
                                  <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${status.cls}`}>{status.text}</span>
                                )}
                                {info?.customer && <span className="min-w-0 truncate">{info.customer}</span>}
                              </span>
                            </span>
                            <span className={`text-[17px] font-extrabold tabular-nums ${cancelled ? `line-through ${MUTED}` : ''}`}>{formatNaira(s.total_kobo)}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {openSale && <SaleSheet canCancel={can('cancel')} sale={openSale} cancelled={undone.has(openSale.id)} onClose={() => setOpenSale(null)} />}
    </main>
  );
}