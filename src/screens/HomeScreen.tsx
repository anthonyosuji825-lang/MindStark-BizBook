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

function shiftDay(d: string, days: number): string {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + days);
  return x.toISOString().slice(0, 10);
}

const MAX_WEEKS = 52;
const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NG', { ...opts, timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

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
  const recent = sales.filter((s) => !s.reverses_id).slice(0, 8);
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
  // 0 = this week, 1 = last week, and so on. Desktop only: the phone swipes instead.
  const [wk, setWk] = useState(0);
  const week = useLive<ProfitReport | null>(
    () => {
      const { from, to } = periodRange('week');
      const f = shiftDay(from, -7 * wk);
      return profitAndLoss(business.id, f, wk === 0 ? to : shiftDay(f, 6));
    },
    null,
    [business.id, wk],
  );
  const lastWeek = useLive<ProfitReport | null>(
    () => {
      const { from, to } = periodRange('week');
      const f = shiftDay(from, -7 * wk);
      // The same number of days as this week so far, so the comparison is fair.
      const span = wk === 0 ? Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) : 6;
      return profitAndLoss(business.id, shiftDay(f, -7), shiftDay(f, -7 + span));
    },
    null,
    [business.id, wk],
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

  const weekFrom = shiftDay(periodRange('week').from, -7 * wk);
  const bars = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDay(weekFrom, i);
    const total = sales.filter((s) => s.occurred_on === date && !s.reverses_id && !undone.has(s.id)).reduce((sum, s) => sum + s.total_kobo, 0);
    return { date, total, dow: fmtDay(date, { weekday: 'short' }), num: fmtDay(date, { day: 'numeric' }), future: date > today };
  });
  const peak = Math.max(1, ...bars.map((b) => b.total));
  const net = week?.netProfit ?? 0;
  const before = lastWeek?.netProfit ?? 0;
  const change = before > 0 ? Math.round(((net - before) / before) * 100) : null;
  const weekName = wk === 0 ? 'this week' : wk === 1 ? 'last week' : `${fmtDay(weekFrom, { day: 'numeric', month: 'short' })} to ${fmtDay(shiftDay(weekFrom, 6), { day: 'numeric', month: 'short' })}`;
  const weekRange = `${fmtDay(weekFrom, { day: 'numeric', month: 'short' })} – ${fmtDay(shiftDay(weekFrom, 6), { day: 'numeric', month: 'short' })}`;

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
  const dateLine = new Intl.DateTimeFormat('en-NG', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' }).format(new Date());
  const profitTone = net < 0 ? 'text-[#A12A1D] dark:text-[#FFB4A8]' : 'text-[#14653A] dark:text-[#8FD6AC]';
  const EYEBROW = `text-[11px] font-extrabold uppercase tracking-[0.14em] ${MUTED}`;
  const ARROW = `flex size-9 items-center justify-center rounded-full border bg-[#FFFDF8] transition hover:bg-[#F6F3EA] disabled:opacity-30 disabled:hover:bg-[#FFFDF8] dark:bg-[#18221C] dark:hover:bg-[#1D2A22] dark:disabled:hover:bg-[#18221C] ${RULE}`;
  const gridLabels = [peak, peak / 2, 0];

  return (
    <main className="@container mx-auto flex w-full max-w-[1320px] flex-1 flex-col gap-6 px-8 py-8">
      <header className="flex items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-4">
          <button type="button" onClick={onProfile} aria-label="Open profile" className="shrink-0 rounded-[22px] shadow-[0_10px_20px_-8px_rgba(20,101,58,0.55)] ring-2 ring-[#FFFDF8] transition hover:-translate-y-0.5 dark:ring-[#18221C]">
            <Logo business={business} size="size-16" />
          </button>
          <div className="min-w-0">
            <p className={EYEBROW}>{dateLine}</p>
            <h1 className="mt-1 truncate text-[30px] font-extrabold leading-tight tracking-tight">{greeting()}{first ? `, ${first}` : ''}</h1>
            <span className={`${PAPER} mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-bold shadow-none`}>
              <span className="shrink-0 text-[#14653A] dark:text-[#8FD6AC]"><Icon name="stock" size={14} /></span>
              <span className="truncate">{business.name}</span>
            </span>
          </div>
        </div>
        {msg.label && (
          <button type="button" onClick={() => requestSync(0)} aria-label={`${msg.full}. Click to sync now`} title={msg.full}
            className={`${PAPER} flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-[13px] font-bold transition hover:bg-[#F6F3EA] dark:hover:bg-[#1D2A22]`}>
            <span aria-hidden="true" className={`size-2 rounded-full ${msg.dot}`} />
            {msg.label}
          </button>
        )}
      </header>

      {can('reports') && (
        <div className="grid grid-cols-1 gap-6 @[880px]:grid-cols-3 [&>*]:min-w-0">
          <section aria-label="Profit this week" className={`${PAPER_EDGE} ${SHADOW_LG} flex flex-col gap-5 rounded-[18px] p-7 @[880px]:col-span-2`}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className={EYEBROW}>{net < 0 ? 'Loss' : 'Profit'} · {weekName}</p>
                <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  {week ? (
                    <span className={`text-[56px] font-extrabold leading-none tracking-tight tabular-nums ${profitTone}`}>{formatNaira(Math.abs(net))}</span>
                  ) : (
                    <span className="block h-[56px] w-56 animate-pulse rounded bg-[#E4DFCF] dark:bg-[#2A3A30]" />
                  )}
                  {change !== null && (
                    <span className={`rounded-full px-2.5 py-1 text-[13px] font-extrabold ${change >= 0 ? 'bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]' : 'bg-[#A12A1D]/10 text-[#A12A1D] dark:bg-[#FFB4A8]/15 dark:text-[#FFB4A8]'}`}>
                      {change >= 0 ? '▲ ' : '▼ '}{Math.abs(change)}% vs {wk === 0 ? 'last week' : 'the week before'}
                    </span>
                  )}
                </div>
                {week?.isEstimate && <p className="mt-2 text-[13px] italic text-[#8A5A00] dark:text-[#FFD27A]">Estimate. Some items have no cost price yet.</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button type="button" aria-label="Previous week" disabled={wk >= MAX_WEEKS} onClick={() => setWk((w) => Math.min(MAX_WEEKS, w + 1))} className={ARROW}>
                  <span className="rotate-180"><Icon name="chevron" size={18} /></span>
                </button>
                <span className="min-w-[104px] text-center text-[13px] font-bold tabular-nums">{weekRange}</span>
                <button type="button" aria-label="Next week" disabled={wk === 0} onClick={() => setWk((w) => Math.max(0, w - 1))} className={ARROW}>
                  <Icon name="chevron" size={18} />
                </button>
              </div>
            </div>

            <div className={`grid grid-cols-2 gap-x-8 border-y py-3.5 ${RULE}`}>
              {[['Sales', week ? formatNaira(week.sales) : '…'], ['Costs', week ? `−${formatNaira(costs)}` : '…']].map(([k, v]) => (
                <span key={k} className="flex items-baseline gap-2">
                  <span>{k}</span>
                  <span aria-hidden="true" className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-[#BDB7A3] dark:border-[#4A5E51]" />
                  <span className="font-extrabold tabular-nums">{v}</span>
                </span>
              ))}
            </div>

            <div role="img" aria-label={`Sales each day, ${weekRange}`} className="flex gap-3">
              <div aria-hidden="true" className={`flex w-12 shrink-0 flex-col justify-between pb-[34px] pt-[22px] text-right text-[11px] tabular-nums ${MUTED}`}>
                {gridLabels.map((v, i) => <span key={i} className="leading-none">{short(v)}</span>)}
              </div>
              <div className="relative flex h-[250px] flex-1 gap-3">
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-[34px] top-[22px] flex flex-col justify-between">
                  <span className="border-t border-dashed border-[#E4DFCF] dark:border-[#2A3A30]" />
                  <span className="border-t border-dashed border-[#E4DFCF] dark:border-[#2A3A30]" />
                  <span className="border-t border-[#D5CFBB] dark:border-[#3A4E41]" />
                </div>
                {bars.map((b) => {
                  const isToday = b.date === today;
                  return (
                    <div key={b.date} title={b.future ? `${b.dow} ${b.num}` : `${b.dow} ${b.num}: ${formatNaira(b.total)}`} className="relative flex h-full min-w-0 flex-1 flex-col items-center">
                      <span className={`flex h-[22px] items-center text-[12px] font-extrabold tabular-nums ${isToday ? 'text-[#14653A] dark:text-[#8FD6AC]' : MUTED}`}>{!b.future && b.total > 0 ? short(b.total) : ''}</span>
                      <span className="flex min-h-0 w-full flex-1 items-end justify-center">
                        {b.future ? (
                          <span className="w-1/2 border-b border-dashed border-[#BDB7A3] dark:border-[#4A5E51]" />
                        ) : (
                          <span style={{ height: `${Math.max(1.5, (b.total / peak) * 100)}%` }}
                            className={`w-[52%] max-w-[64px] rounded-t-[5px] ${isToday ? 'bg-gradient-to-t from-[#14653A] to-[#2C9A62] shadow-[0_8px_16px_-8px_rgba(20,101,58,0.6)] dark:from-[#5FBF8A] dark:to-[#8FD6AC]' : 'bg-[#1D2A22]/20 dark:bg-white/25'}`} />
                        )}
                      </span>
                      <span className={`flex h-[34px] flex-col items-center justify-end text-[12px] leading-tight ${isToday ? 'font-extrabold text-[#14653A] dark:text-[#8FD6AC]' : MUTED}`}>
                        <span>{b.dow}</span>
                        <span className="text-[11px] opacity-80">{b.num}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <button type="button" onClick={onProfit} className="-mb-1 self-start text-sm font-bold text-[#14653A] hover:underline dark:text-[#8FD6AC]">See full profit and loss</button>
          </section>

          <div className="grid grid-cols-2 gap-6 @[880px]:grid-cols-1">
            {[
              { key: 'sold', shimmer: 'bb-sheen-green', icon: 'chart' as IconName, label: 'Sold today', value: formatNaira(todayTotal), sub: `${salesToday.length} ${salesToday.length === 1 ? 'sale' : 'sales'} so far`, go: onSummary },
              { key: 'owed', shimmer: 'bb-sheen-amber', icon: 'debt' as IconName, label: 'Owed to you', value: formatNaira(totalOwed.total), sub: `${totalOwed.count} ${totalOwed.count === 1 ? 'customer' : 'customers'}`, go: onDebts },
            ].map((c) => (
              <button key={c.key} type="button" onClick={c.go}
                className={`bb-sheen ${c.shimmer} ${PAPER_EDGE} ${SHADOW_LG} flex min-w-0 flex-col justify-center gap-3 rounded-[18px] p-6 text-left transition hover:-translate-y-0.5`}>
                <span className="flex items-center justify-between gap-2">
                  <span className={EYEBROW}>{c.label}</span>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#1D2A22]/[0.06] text-[#1D2A22]/70 dark:bg-white/10 dark:text-white/70"><Icon name={c.icon} size={18} /></span>
                </span>
                <span>
                  <span className="block truncate text-[34px] font-extrabold leading-none tracking-tight tabular-nums">{c.value}</span>
                  <span className={`mt-2 block text-[13px] ${MUTED}`}>{c.sub}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <section aria-label="Quick actions" className="flex flex-col gap-3">
        <h2 className={EYEBROW}>Quick actions</h2>
        <div className="grid grid-cols-2 gap-4 @[760px]:grid-cols-3">
          {shortcuts.map((x) => (
            <button key={x.key} type="button" onClick={x.go}
              className={`${PAPER} flex min-h-[78px] items-center gap-4 rounded-[16px] px-4 text-left transition hover:-translate-y-0.5 hover:bg-[#F6F3EA] dark:hover:bg-[#1D2A22]`}>
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name={x.icon} size={22} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{x.title}</span>
                <span className={`block truncate text-[13px] ${MUTED}`}>{x.sub}</span>
              </span>
              <span className={MUTED}><Icon name="chevron" size={18} /></span>
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Needs attention" className="flex flex-col gap-3">
        <h2 className={EYEBROW}>Needs attention</h2>
        {attention.length === 0 ? (
          <div className={`${PAPER} flex items-center gap-3 rounded-[16px] border-l-[4px] border-l-[#14653A] p-4 dark:border-l-[#8FD6AC] ${MUTED}`}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
            All clear. Nothing needs your attention.
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 @[760px]:grid-cols-2 @[1040px]:grid-cols-3">
            {attention.map((a) => (
              <li key={a.key}>
                <button type="button" onClick={a.go} className={`${PAPER} flex min-h-[76px] w-full items-center gap-3 rounded-[16px] border-l-[4px] p-4 text-left transition hover:-translate-y-0.5 hover:bg-[#F6F3EA] dark:hover:bg-[#1D2A22] ${a.rule}`}>
                  <span className={`shrink-0 ${MUTED}`}><Icon name={a.icon} size={22} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{a.title}</span>
                    <span className={`block truncate text-[13px] ${MUTED}`}>{a.sub}</span>
                  </span>
                  <span className={MUTED}><Icon name="chevron" size={18} /></span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className={EYEBROW}>Recent sales</h2>
          <button type="button" onClick={onHistory} className="min-h-9 text-sm font-bold text-[#14653A] hover:underline dark:text-[#8FD6AC]">See all</button>
        </div>
        {recent.length === 0 ? (
          <div className={`${PAPER} flex flex-col items-center gap-1 rounded-[18px] px-4 py-12 text-center`}>
            <span className="flex size-12 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name="plus" size={24} /></span>
            <span className="mt-2 font-extrabold">No sales yet</span>
            <span className={`text-[13px] ${MUTED}`}>Click New sale to record your first one.</span>
          </div>
        ) : (
          <div className={`${PAPER} overflow-hidden rounded-[18px]`}>
            <div className={`hidden grid-cols-[42px_minmax(0,1.5fr)_minmax(0,1fr)_84px_136px_112px] items-center gap-4 border-b px-5 py-2.5 text-[11px] font-extrabold uppercase tracking-[0.12em] @[860px]:grid ${RULE} ${MUTED}`}>
              <span aria-hidden="true" />
              <span>Item</span>
              <span>Customer</span>
              <span>Time</span>
              <span>Payment</span>
              <span className="text-right">Amount</span>
            </div>
            {days.map((d) => (
              <div key={d.day}>
                <div className={`flex items-baseline gap-2 border-b bg-[#F6F3EA] px-5 py-2.5 dark:bg-[#141D17] ${RULE} ${d.index > 0 ? 'border-t' : ''}`}>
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
                    const time = new Date(s.created_at).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' });
                    return (
                      <li key={s.id} className={`border-b last:border-b-0 ${RULE}`}>
                        <button type="button" onClick={() => setOpenSale(s)}
                          className="grid min-h-[68px] w-full grid-cols-[42px_minmax(0,1fr)_auto_auto] items-center gap-4 px-5 py-2.5 text-left transition hover:bg-[#F6F3EA] @[860px]:grid-cols-[42px_minmax(0,1.5fr)_minmax(0,1fr)_84px_136px_112px] dark:hover:bg-[#1D2A22]">
                          <span className={`relative ${cancelled ? 'opacity-40 grayscale' : ''}`}>
                            <Tile name={info?.name ?? 'Sale'} size={42} />
                            {info && info.more > 0 && (
                              <span className="absolute -bottom-1 -right-1.5 rounded-full border-2 border-[#FFFDF8] bg-[#1D2A22] px-1.5 text-[10px] font-extrabold leading-4 text-white dark:border-[#18221C] dark:bg-[#8FD6AC] dark:text-[#101712]">+{info.more}</span>
                            )}
                          </span>
                          <span className="min-w-0">
                            <span className={`block truncate font-bold ${cancelled ? MUTED : ''}`}>
                              {info ? (info.qty > 0 ? `${info.qty} × ${info.name}` : info.name) : 'Sale'}
                            </span>
                            <span className={`mt-0.5 block truncate text-[12px] tabular-nums @[860px]:hidden ${MUTED}`}>{time}{info?.customer ? ` · ${info.customer}` : ''}</span>
                          </span>
                          <span className={`hidden truncate text-[14px] @[860px]:block ${MUTED}`}>{info?.customer ?? '·'}</span>
                          <span className={`hidden text-[14px] tabular-nums @[860px]:block ${MUTED}`}>{time}</span>
                          <span>
                            {cancelled ? (
                              <span className="rounded-full bg-[#A12A1D]/10 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-[#A12A1D] dark:bg-[#FFB4A8]/15 dark:text-[#FFB4A8]">Cancelled</span>
                            ) : status && (
                              <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-bold ${status.cls}`}>{status.text}</span>
                            )}
                          </span>
                          <span className={`text-right text-[17px] font-extrabold tabular-nums ${cancelled ? `line-through ${MUTED}` : ''}`}>{formatNaira(s.total_kobo)}</span>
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

      {openSale && <SaleSheet canCancel={can('cancel')} sale={openSale} cancelled={undone.has(openSale.id)} onClose={() => setOpenSale(null)} />}
    </main>
  );
}
