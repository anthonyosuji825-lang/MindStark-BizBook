import { useEffect, useState, type ReactNode } from 'react';
import SaleSheet from '../components/SaleSheet';
import { takesJobs } from '../lib/jobs';
import type { Perm } from '../lib/permissions';
import Icon, { type IconName } from '../components/Icon';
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
import { useBackupNudge } from '../lib/useBackupNudge';
import HeaderWave from '../components/HeaderWave';
import InstallCard from '../components/InstallCard';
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

// ---------------------------------------------------------------------------
// Look. Cream paper, deep green, warm gold: the same as the phone dashboard.
// Dark colours are set next to each light one.
// ---------------------------------------------------------------------------
const CARD =
  'rounded-[24px] border border-[#EADFC4]/80 bg-[#FFFBF1] shadow-[0_1px_2px_rgba(60,45,10,0.05),0_16px_32px_-18px_rgba(60,45,10,0.3)] dark:border-[#2A3A30] dark:bg-[#18221C] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_14px_28px_-14px_rgba(0,0,0,0.8)]';
const INK = 'text-[#16301F] dark:text-[#E7EFE8]';
const MUTED = 'text-[#6A6F62] dark:text-[#9FAEA4]';
const GREEN_TEXT = 'text-[#14653A] dark:text-[#8FD6AC]';
const RULE = 'border-[#EADFC4] dark:border-[#2A3A30]';
const EYEBROW = `text-[11px] font-extrabold uppercase tracking-[0.14em] ${MUTED}`;
const UP_GOOD = 'text-[#14803F] dark:text-[#6EE7A0]';
const DOWN_BAD = 'text-[#B3261E] dark:text-[#FFB4A8]';
const UP_WARN = 'text-[#B7760A] dark:text-[#FFD27A]';

type SaleInfo = { name: string; qty: number; more: number; paid: number; method: PaymentMethod | null; customer: string | null };
const METHOD_LABEL: Record<PaymentMethod, string> = { cash: 'Cash', transfer: 'Transfer', pos: 'POS' };

/** ₦45k, ₦1.2m: short enough for a chip. */
function short(kobo: number): string {
  const n = Math.round(kobo / 100);
  if (n >= 1_000_000) return `₦${+(n / 1_000_000).toFixed(1)}m`;
  if (n >= 1_000) return `₦${+(n / 1_000).toFixed(1)}k`;
  return `₦${n}`;
}
function tickLabel(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${+(n / 1_000).toFixed(1)}K`;
  return `${n}`;
}
/** Rounds up to 1, 2, 2.5, 5 or 10 times a power of ten, so chart lines land on clean numbers. */
function niceStep(x: number): number {
  const p = 10 ** Math.floor(Math.log10(x));
  const f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
/** A long amount gets a smaller font so it never spills out of its card. */
function fitPx(text: string, base: number): string {
  const n = text.length;
  return `${Math.round(base * (n <= 8 ? 1 : n <= 10 ? 0.84 : n <= 12 ? 0.7 : 0.6))}px`;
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
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** The same stretch of last month as this month so far, so the comparison is fair. */
function lastMonthRange(from: string, to: string): { from: string; to: string } {
  const f = new Date(`${from}T00:00:00Z`);
  const start = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() - 1, 1));
  const end = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), 0));
  const same = new Date(start);
  same.setUTCDate(1 + daysBetween(from, to));
  return { from: start.toISOString().slice(0, 10), to: (same < end ? same : end).toISOString().slice(0, 10) };
}
const pct = (now: number, before: number): number | null => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
const arrow = (p: number) => `${p >= 0 ? '↑ +' : '↓ '}${Math.abs(p)}%`;

const MAX_WEEKS = 52;
const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NG', { ...opts, timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

// ---------------------------------------------------------------------------
// Drawings
// ---------------------------------------------------------------------------
const svgBase = { 'aria-hidden': true, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', className: 'size-full' } as const;
const BarsIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-full" fill="currentColor">
    <rect x="3" y="12" width="5" height="9" rx="1.4" /><rect x="9.5" y="7" width="5" height="14" rx="1.4" /><rect x="16" y="3" width="5" height="18" rx="1.4" />
  </svg>
);
const CartIcon = () => (
  <svg {...svgBase}>
    <path d="M3 4h2.2l2.1 10.4a1 1 0 0 0 1 .8h8.4a1 1 0 0 0 1-.8L19.4 8H6.4" /><circle cx="9.5" cy="19" r="1.3" /><circle cx="16.5" cy="19" r="1.3" />
  </svg>
);
const CoinsIcon = () => (
  <svg {...svgBase}>
    <ellipse cx="12" cy="6.5" rx="7" ry="3" /><path d="M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" />
  </svg>
);
const BoltIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-full" fill="#E9A81C"><path d="M13.2 2 5 13.4h5.6L9.8 22 19 10.2h-5.7L13.2 2Z" /></svg>
);

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------
export default function HomeScreen(props: Parameters<typeof DesktopHome>[0]) {
  const desktop = useIsDesktop();
  return desktop ? <DesktopHome {...props} /> : <MobileDashboard {...props} />;
}

type WeekDay = { date: string; sales: number; costs: number };

function DesktopHome({
  business, can, name, onProfile, onJobs, onItems, onDebts, onExpenses, onProfit, onSummary, onHistory, onArchive, onSaleArchive, onNotes, notesOn, notesWaiting, onSchedule, scheduleSoon, onSettings,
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
  onSaleArchive: () => void;
  onNotes: () => void;
  notesOn: boolean;
  notesWaiting: number;
  onSchedule: () => void;
  scheduleSoon: { id: string; title: string; when: string }[];
  onSettings: () => void;
}) {
  const status = useSyncStatus();
  const today = todayLagos();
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

  const todayReport = useLive<ProfitReport | null>(
    () => (can('today') ? profitAndLoss(business.id, todayLagos(), todayLagos()) : Promise.resolve(null)),
    null,
    [business.id],
  );

  // 0 = this week, 1 = last week, and so on. The arrows on the chart move it.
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
      const span = wk === 0 ? daysBetween(from, to) : 6;
      return profitAndLoss(business.id, shiftDay(f, -7), shiftDay(f, -7 + span));
    },
    null,
    [business.id, wk],
  );
  const month = useLive<ProfitReport | null>(() => {
    const r = periodRange('month');
    return profitAndLoss(business.id, r.from, r.to);
  }, null, [business.id]);
  const lastMonth = useLive<ProfitReport | null>(() => {
    const r = periodRange('month');
    const p = lastMonthRange(r.from, r.to);
    return profitAndLoss(business.id, p.from, p.to);
  }, null, [business.id]);

  // Sales and costs for each day of the week on show.
  const weekFrom = shiftDay(periodRange('week').from, -7 * wk);
  const daily = useLive<WeekDay[]>(async () => {
    const to = shiftDay(weekFrom, 6);
    const lo = [business.id, weekFrom];
    const hi = [business.id, to];
    const [daySales, dayExpenses] = await Promise.all([
      db.sales.where('[business_id+occurred_on]').between(lo, hi, true, true).toArray(),
      db.expenses.where('[business_id+occurred_on]').between(lo, hi, true, true).toArray(),
    ]);
    const liveSales = daySales.filter((s) => !s.deleted_at);
    const lines = await db.sale_lines.where('sale_id').anyOf(liveSales.map((s) => s.id)).toArray();
    const rows = new Map<string, WeekDay>();
    for (let i = 0; i < 7; i += 1) {
      const date = shiftDay(weekFrom, i);
      rows.set(date, { date, sales: 0, costs: 0 });
    }
    const dayOf = new Map(liveSales.map((s) => [s.id, s.occurred_on]));
    for (const s of liveSales) {
      const row = rows.get(s.occurred_on);
      if (row) row.sales += s.total_kobo;
    }
    for (const l of lines) {
      if (l.deleted_at) continue;
      const day = dayOf.get(l.sale_id);
      const row = day ? rows.get(day) : undefined;
      if (row) row.costs += (l.unit_cost_kobo === null ? 0 : Math.round(l.quantity * l.unit_cost_kobo)) + l.commission_kobo;
    }
    for (const e of dayExpenses) {
      if (e.deleted_at) continue;
      const row = rows.get(e.occurred_on);
      if (row) row.costs += e.amount_kobo;
    }
    return [...rows.values()];
  }, [], [business.id, weekFrom]);

  const stockCount = useLive(async () => {
    const rows = await db.items.toArray();
    return rows.filter((i) => i.business_id === business.id && !i.deleted_at && i.tracks_stock).length;
  }, 0, [business.id]);
  const pinSet = useLive<boolean | null>(() => hasPin(), null, []);
  const backupNudge = useBackupNudge(business.id, can('reports'));
  const lowStock = useLive<LowStockItem[]>(() => lowStockItems(business.id), [], [business.id]);
  const lateJobs = useLive(async () => {
    return (await db.jobs.where('business_id').equals(business.id).toArray())
      .filter((j) => !j.deleted_at && j.status !== 'collected' && j.due_on && j.due_on < today).length;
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

  // ---- figures ----
  const net = week?.netProfit ?? 0;
  const loss = net < 0;
  const costs = week ? Math.max(0, week.sales - net) : 0;
  const before = lastWeek?.netProfit ?? 0;
  const change = before > 0 ? Math.round(((net - before) / before) * 100) : null;
  const netText = formatNaira(Math.abs(net));
  const weekRange = `${fmtDay(weekFrom, { day: 'numeric', month: 'short' })} – ${fmtDay(shiftDay(weekFrom, 6), { day: 'numeric', month: 'short' })}`;
  const weekName = wk === 0 ? 'This week' : wk === 1 ? 'Last week' : weekRange;

  const monthSales = month?.sales ?? 0;
  const monthCosts = month ? Math.max(0, month.sales - month.netProfit) : 0;
  const lastMonthCosts = lastMonth ? Math.max(0, lastMonth.sales - lastMonth.netProfit) : 0;
  const salesChange = month && lastMonth ? pct(monthSales, lastMonth.sales) : null;
  const costsChange = month && lastMonth ? pct(monthCosts, lastMonthCosts) : null;

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDay(weekFrom, i);
    const d = daily.find((x) => x.date === date);
    return {
      date,
      weekday: fmtDay(date, { weekday: 'short' }),
      num: fmtDay(date, { day: 'numeric' }),
      sales: Math.max(0, d?.sales ?? 0),
      costs: Math.max(0, d?.costs ?? 0),
      future: date > today,
      isToday: date === today,
    };
  });
  const peakNaira = Math.max(0, ...weekDays.flatMap((d) => [d.sales, d.costs])) / 100;
  const step = niceStep(Math.max(peakNaira, 3000) / 3);
  const top = step * 3;
  const ticks = [top, step * 2, step, 0];
  const tickAt = [100, 66.666, 33.333, 0];

  const first = name?.trim();
  const initial = (first || business.name).charAt(0).toUpperCase();
  const dateLine = new Intl.DateTimeFormat('en-NG', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' }).format(new Date());

  const attention: { key: string; icon: IconName; rule: string; title: string; sub: string; go: () => void }[] = [];
  if (pinSet === false) attention.push({ key: 'pin', icon: 'lock', rule: 'border-l-[#D9A21B]', title: 'Protect your books with a PIN', sub: 'It takes 10 seconds', go: onSettings });
  if (backupNudge) attention.push({ key: 'backup', icon: 'download', rule: 'border-l-[#D9A21B]', title: 'Save a backup of your records', sub: backupNudge, go: onSettings });
  if (lowStock.length > 0) attention.push({ key: 'low', icon: 'alert', rule: 'border-l-[#C0392B]', title: `${lowStock.length} ${lowStock.length === 1 ? 'item is' : 'items are'} running low`, sub: lowStock.slice(0, 3).map((i) => i.name).join(', '), go: onItems });
  if (notesWaiting > 0) attention.push({ key: 'notes', icon: 'note', rule: 'border-l-[#14653A]', title: `${notesWaiting} new ${notesWaiting === 1 ? 'note' : 'notes'} from your team`, sub: 'Tap to read', go: onNotes });
  if (scheduleSoon.length > 0) attention.push({ key: 'schedule', icon: 'calendar', rule: 'border-l-[#14653A]', title: scheduleSoon.length === 1 ? scheduleSoon[0].title : `${scheduleSoon.length} things coming up`, sub: scheduleSoon.length === 1 ? scheduleSoon[0].when : scheduleSoon.slice(0, 2).map((i) => `${i.title}, ${i.when.toLowerCase()}`).join(' · '), go: onSchedule });
  if (lateJobs > 0) attention.push({ key: 'jobs', icon: 'job', rule: 'border-l-[#D9A21B]', title: `${lateJobs} ${lateJobs === 1 ? 'job is' : 'jobs are'} past the pickup date`, sub: 'Check Jobs', go: onJobs });

  const actions: { key: string; icon: IconName; label: string; go: () => void; show: boolean }[] = [
    { key: 'exp', icon: 'expense', label: 'Record expense', go: onExpenses, show: can('expenses') },
    { key: 'sum', icon: 'summary', label: 'Today’s summary', go: onSummary, show: can('today') },
    { key: 'items', icon: 'stock', label: `Manage stock${stockCount > 0 ? ` · ${stockCount}` : ''}`, go: onItems, show: true },
    { key: 'hist', icon: 'items', label: 'Sales history', go: onHistory, show: true },
    { key: 'salearchive', icon: 'archive', label: 'Archive', go: onSaleArchive, show: can('cancel') },
    { key: 'notes', icon: 'note', label: `Notes${notesWaiting > 0 ? ` · ${notesWaiting}` : ''}`, go: onNotes, show: notesOn },
    { key: 'schedule', icon: 'calendar', label: 'Schedule', go: onSchedule, show: true },
    { key: 'debt', icon: 'debt', label: 'Collect debts', go: onDebts, show: true },
    { key: 'jobs', icon: 'job', label: 'Jobs', go: onJobs, show: takesJobs(business.business_type) },
    { key: 'profit', icon: 'chart', label: 'View reports', go: onProfit, show: can('reports') },
    { key: 'archive', icon: 'folder', label: 'Summary history', go: onArchive, show: can('reports') },
  ];
  const shortcuts = actions.filter((a) => a.show);

  const kpis: { key: string; tone: 'green' | 'gold'; icon: ReactNode; label: string; value: string; note: string; noteCls: string; go: () => void }[] = [
    { key: 'sold', tone: 'green', icon: <CartIcon />, label: 'Sold today', value: formatNaira(todayTotal), note: `${salesToday.length} ${salesToday.length === 1 ? 'sale' : 'sales'} so far`, noteCls: MUTED, go: onSummary },
    { key: 'msales', tone: 'green', icon: <BarsIcon />, label: 'Sales this month', value: month ? formatNaira(monthSales) : '…',
      note: salesChange === null ? 'This month' : `${arrow(salesChange)} vs last month`, noteCls: salesChange === null ? MUTED : salesChange >= 0 ? UP_GOOD : DOWN_BAD, go: onProfit },
    { key: 'mcosts', tone: 'gold', icon: <CoinsIcon />, label: 'Costs this month', value: month ? formatNaira(monthCosts) : '…',
      note: costsChange === null ? 'This month' : `${arrow(costsChange)} vs last month`, noteCls: costsChange === null ? MUTED : costsChange > 0 ? UP_WARN : UP_GOOD, go: can('expenses') ? onExpenses : onProfit },
    { key: 'owed', tone: 'gold', icon: <Icon name="debt" size={22} />, label: 'Owed to you', value: formatNaira(totalOwed.total),
      note: `${totalOwed.count} ${totalOwed.count === 1 ? 'customer' : 'customers'}`, noteCls: MUTED, go: onDebts },
  ];

  return (
    <>
      {/* Page colour behind everything, so the cream runs edge to edge. */}
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-gradient-to-b from-[#FDF8EA] to-[#F6EED8] dark:from-[#101712] dark:to-[#101712]" />

      <div className={`relative w-full overflow-x-clip ${INK}`}>
        <HeaderWave size="desktop" />

        <main className="@container relative mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-8 py-8">
          {/* Header */}
          <header className="relative flex items-start justify-between gap-6">
            <div className="min-w-0">
              <p className={EYEBROW}>{dateLine}</p>
              <h1 className="mt-2 truncate text-[40px] font-extrabold leading-[1.08] tracking-tight">
                {greeting()}{first ? `, ${first}` : ''} <span aria-hidden="true" className="inline-block text-[34px]">👋</span>
              </h1>
              <p className="mt-2 font-serif text-[19px] italic opacity-85">Here’s how {business.name} is doing.</p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {msg.label && (
                <button type="button" onClick={() => requestSync(0)} aria-label={`${msg.full}. Click to sync now`} title={msg.full}
                  className={`flex h-10 items-center gap-2 rounded-full bg-[#FFFBF1]/90 px-4 text-[13px] font-bold shadow-sm ring-1 ring-[#EADFC4] transition hover:bg-white dark:bg-[#18221C] dark:ring-[#2A3A30] dark:hover:bg-[#1D2A22] ${MUTED}`}>
                  <span aria-hidden="true" className={`size-2 rounded-full ${msg.dot}`} />
                  {msg.label}
                </button>
              )}
              <button type="button" onClick={onProfile} aria-label="Open profile"
                className="grid size-12 place-items-center rounded-full bg-gradient-to-b from-[#1F6B3F] to-[#0F4A2C] text-xl font-semibold text-white shadow-[0_10px_20px_-8px_rgba(15,74,44,0.8)] ring-2 ring-[#FDF8EA] transition hover:-translate-y-0.5 dark:ring-[#101712]">
                {initial}
              </button>
            </div>
          </header>

          <InstallCard businessId={business.id} />

          {!can('reports') && can('today') && (
            <section aria-label="Today's profit" className="relative overflow-hidden rounded-[28px] bg-[linear-gradient(135deg,#1D5E39_0%,#12452A_55%,#0A3220_100%)] p-8 text-white shadow-[0_28px_48px_-24px_rgba(10,50,32,0.9)] ring-1 ring-white/10">
              <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-[#F2C14E]/15 blur-3xl" />
              <div className="relative flex flex-wrap items-end justify-between gap-6">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-[#F6D77A]">Today</p>
                  <p className="mt-1 text-[17px] font-semibold text-white/85">{(todayReport?.netProfit ?? 0) < 0 ? 'Net Loss' : 'Net Profit'}</p>
                  <p className={`whitespace-nowrap text-[44px] font-extrabold leading-[1.1] tracking-tight tabular-nums ${(todayReport?.netProfit ?? 0) < 0 ? 'text-[#FFB4A8]' : 'text-[#FFE9A8]'}`}>
                    {todayReport ? formatNaira(todayReport.netProfit) : '…'}
                  </p>
                  {todayReport?.isEstimate && <p className="mt-1 text-[13px] italic text-[#FFD27A]">Estimate: some items have no cost price yet.</p>}
                </div>
                <div className="flex gap-10">
                  <div><p className="text-[14px] text-white/80">Sales</p><p className="text-[24px] font-extrabold tabular-nums">{todayReport ? formatNaira(todayReport.sales) : '…'}</p></div>
                  <div><p className="text-[14px] text-white/80">Costs</p><p className="text-[24px] font-extrabold tabular-nums">{todayReport ? formatNaira(Math.max(0, todayReport.sales - todayReport.netProfit)) : '…'}</p></div>
                </div>
              </div>
            </section>
          )}

          {!can('reports') && (
            <section aria-label="Weekly performance" className={`${CARD} flex flex-col p-6`}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2.5 whitespace-nowrap text-[18px] font-extrabold">
                  <span className={`block size-6 ${GREEN_TEXT}`}><BarsIcon /></span>
                  Weekly Performance
                </h2>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" aria-label="Previous week" disabled={wk >= MAX_WEEKS} onClick={() => setWk((w) => Math.min(MAX_WEEKS, w + 1))}
                    className={`grid size-9 place-items-center rounded-full border bg-[#FFFDF6] transition enabled:hover:bg-[#F6EFDA] disabled:opacity-30 dark:bg-[#1D2A22] dark:enabled:hover:bg-[#233229] ${RULE}`}>
                    <span className="rotate-180"><Icon name="chevron" size={18} /></span>
                  </button>
                  <span className="min-w-[96px] whitespace-nowrap text-center text-[13px] font-bold tabular-nums">{weekRange}</span>
                  <button type="button" aria-label="Next week" disabled={wk === 0} onClick={() => setWk((w) => Math.max(0, w - 1))}
                    className={`grid size-9 place-items-center rounded-full border bg-[#FFFDF6] transition enabled:hover:bg-[#F6EFDA] disabled:opacity-30 dark:bg-[#1D2A22] dark:enabled:hover:bg-[#233229] ${RULE}`}>
                    <Icon name="chevron" size={18} />
                  </button>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-center gap-6 text-[13px]">
                <span className="flex items-center gap-2"><span className="size-3.5 rounded-full bg-[#1D5E39] dark:bg-[#5FBF8A]" />Sales</span>
                <span className="flex items-center gap-2"><span className="size-3.5 rounded-full bg-[#EBB63E]" />Costs</span>
              </div>
              <div role="img" aria-label={`Sales and costs each day, ${weekRange}`} className="mt-4 flex">
                <div className="relative h-[210px] w-11 shrink-0 text-[11px] tabular-nums">
                  {ticks.map((t, i) => (
                    <span key={t} style={{ bottom: `${tickAt[i]}%` }} className="absolute right-2 translate-y-1/2 whitespace-nowrap leading-none">{tickLabel(t)}</span>
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="relative h-[210px]">
                    {tickAt.map((p) => <span key={p} style={{ bottom: `${p}%` }} className="absolute inset-x-0 border-t border-[#16301F]/10 dark:border-white/10" />)}
                    <div className="absolute inset-0 flex">
                      {weekDays.map((d) => (
                        <div key={d.date} title={d.future ? `${d.weekday} ${d.num}` : `${d.weekday} ${d.num}: sales ${formatNaira(d.sales)}, costs ${formatNaira(d.costs)}`} className="flex h-full min-w-0 flex-1 items-end justify-center gap-[3px]">
                          {!d.future && (
                            <>
                              <span style={{ height: `${d.sales > 0 ? Math.max(1.5, (d.sales / 100 / top) * 100) : 0}%` }} className="w-4 rounded-t-[5px] bg-gradient-to-b from-[#2E7D4F] to-[#134A2B] dark:from-[#8FD6AC] dark:to-[#3F9B68]" />
                              <span style={{ height: `${d.costs > 0 ? Math.max(1.5, (d.costs / 100 / top) * 100) : 0}%` }} className="w-4 rounded-t-[5px] bg-gradient-to-b from-[#F6C75A] to-[#DE9A1E]" />
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="mt-2 flex">
                    {weekDays.map((d) => (
                      <div key={d.date} className={`min-w-0 flex-1 text-center leading-tight ${d.isToday ? `font-extrabold ${GREEN_TEXT}` : ''}`}>
                        <span className="block text-[12px]">{d.weekday}</span>
                        <span className={`block text-[11px] ${d.isToday ? '' : MUTED}`}>{d.num}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <ul className="sr-only">
                {weekDays.filter((d) => !d.future).map((d) => <li key={d.date}>{d.weekday} {d.num}: sales {formatNaira(d.sales)}, costs {formatNaira(d.costs)}</li>)}
              </ul>
            </section>
          )}

          {can('reports') && (
            <>
              {/* Profit and the week's chart */}
              <div className="grid grid-cols-1 gap-6 @[1000px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] [&>*]:min-w-0">
                <section aria-label="Profit" className="relative flex flex-col overflow-hidden rounded-[28px] bg-[linear-gradient(135deg,#1D5E39_0%,#12452A_55%,#0A3220_100%)] p-8 text-white shadow-[0_28px_48px_-24px_rgba(10,50,32,0.9)] ring-1 ring-white/10">
                  <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-[#F2C14E]/15 blur-3xl" />

                  <div className="relative flex items-center justify-between gap-3">
                    <span className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full border border-white/25 bg-white/[0.06] px-4 text-[14px] font-semibold text-[#F6D77A]">
                      <span className="block size-4"><BarsIcon /></span>
                      {weekName}
                    </span>
                    {week?.isEstimate && (
                      <span className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-b from-[#FBE8B0] to-[#F2C96B] pl-4 pr-3 text-[14px] font-bold text-[#4A2E00]">
                        Profit estimate
                        <span aria-hidden="true" className="grid size-5 place-items-center rounded-full bg-[#5C3A00] text-[12px] font-extrabold italic leading-none text-[#FBE8B0]">i</span>
                      </span>
                    )}
                  </div>

                  <div className="relative mt-9 grid grid-cols-[minmax(0,1.2fr)_1px_minmax(0,1fr)] gap-8">
                    <div className="min-w-0">
                      <p className="text-[17px] font-semibold text-white/85">{loss ? 'Net Loss' : 'Net Profit'}</p>
                      {week ? (
                        <p style={{ fontSize: fitPx(netText, 64) }}
                          className={`mt-2 whitespace-nowrap font-extrabold leading-[1.05] tracking-tight tabular-nums ${loss ? 'text-[#FFB4A8]' : 'bg-gradient-to-b from-[#FFF0B8] to-[#EBB63E] bg-clip-text text-transparent'}`}>
                          {netText}
                        </p>
                      ) : (
                        <span className="mt-3 block h-14 w-64 animate-pulse rounded bg-white/15" />
                      )}
                      {change !== null && (
                        <p className="mt-4 whitespace-nowrap text-[16px]">
                          <span className={`font-extrabold ${change >= 0 ? 'text-[#6EE7A0]' : 'text-[#FFB4A8]'}`}>{arrow(change)}</span>
                          <span className="ml-2 text-white/80">vs {wk === 0 ? 'last week' : 'the week before'}</span>
                        </p>
                      )}
                    </div>

                    <span aria-hidden="true" className="w-px bg-white/20" />

                    <div className="relative min-w-0">
                      <p className="text-[16px] text-white/80">Sales</p>
                      <p className="whitespace-nowrap text-[30px] font-extrabold leading-tight tabular-nums">{week ? formatNaira(week.sales) : '…'}</p>
                      <p className="mt-5 text-[16px] text-white/80">Costs</p>
                      <p className="whitespace-nowrap text-[30px] font-extrabold leading-tight tabular-nums">{week ? formatNaira(costs) : '…'}</p>
                      {!loss && (
                        <svg aria-hidden="true" viewBox="0 0 90 70" className="pointer-events-none absolute -bottom-3 -right-2 w-32 opacity-45">
                          <defs>
                            <linearGradient id="bbd-hero-bar" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#9C7120" /><stop offset="1" stopColor="#E6B341" /></linearGradient>
                          </defs>
                          <rect x="2" y="50" width="14" height="18" rx="2" fill="url(#bbd-hero-bar)" />
                          <rect x="22" y="40" width="14" height="28" rx="2" fill="url(#bbd-hero-bar)" />
                          <rect x="42" y="26" width="14" height="42" rx="2" fill="url(#bbd-hero-bar)" />
                          <rect x="62" y="12" width="14" height="56" rx="2" fill="url(#bbd-hero-bar)" />
                          <path d="M0 44 30 28l12 8L84 4" fill="none" stroke="#3E9B63" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
                          <path d="M72 3h12.5v12" fill="none" stroke="#3E9B63" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </div>
                  </div>

                  <div className="relative mt-auto flex items-end justify-between gap-4 pt-8">
                    {week?.isEstimate ? <p className="text-[14px] italic text-[#FFD27A]">Estimate: some items have no cost price yet.</p> : <span />}
                    <button type="button" onClick={onProfit} className="shrink-0 text-[14px] font-bold text-[#F6D77A] hover:underline">See full profit and loss →</button>
                  </div>
                </section>

                <section aria-label="Weekly performance" className={`${CARD} flex flex-col p-6`}>
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="flex items-center gap-2.5 whitespace-nowrap text-[18px] font-extrabold">
                      <span className={`block size-6 ${GREEN_TEXT}`}><BarsIcon /></span>
                      Weekly Performance
                    </h2>
                    <div className="flex shrink-0 items-center gap-2">
                      <button type="button" aria-label="Previous week" disabled={wk >= MAX_WEEKS} onClick={() => setWk((w) => Math.min(MAX_WEEKS, w + 1))}
                        className={`grid size-9 place-items-center rounded-full border bg-[#FFFDF6] transition enabled:hover:bg-[#F6EFDA] disabled:opacity-30 dark:bg-[#1D2A22] dark:enabled:hover:bg-[#233229] ${RULE}`}>
                        <span className="rotate-180"><Icon name="chevron" size={18} /></span>
                      </button>
                      <span className="min-w-[96px] whitespace-nowrap text-center text-[13px] font-bold tabular-nums">{weekRange}</span>
                      <button type="button" aria-label="Next week" disabled={wk === 0} onClick={() => setWk((w) => Math.max(0, w - 1))}
                        className={`grid size-9 place-items-center rounded-full border bg-[#FFFDF6] transition enabled:hover:bg-[#F6EFDA] disabled:opacity-30 dark:bg-[#1D2A22] dark:enabled:hover:bg-[#233229] ${RULE}`}>
                        <Icon name="chevron" size={18} />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-center gap-6 text-[13px]">
                    <span className="flex items-center gap-2"><span className="size-3.5 rounded-full bg-[#1D5E39] dark:bg-[#5FBF8A]" />Sales</span>
                    <span className="flex items-center gap-2"><span className="size-3.5 rounded-full bg-[#EBB63E]" />Costs</span>
                  </div>

                  <div role="img" aria-label={`Sales and costs each day, ${weekRange}`} className="mt-4 flex flex-1 items-end">
                    <div className="w-full">
                      <div className="flex">
                        <div className="relative h-[210px] w-11 shrink-0 text-[11px] tabular-nums">
                          {ticks.map((t, i) => (
                            <span key={t} style={{ bottom: `${tickAt[i]}%` }} className="absolute right-2 translate-y-1/2 whitespace-nowrap leading-none">{tickLabel(t)}</span>
                          ))}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="relative h-[210px]">
                            {tickAt.map((p) => (
                              <span key={p} style={{ bottom: `${p}%` }} className="absolute inset-x-0 border-t border-[#16301F]/10 dark:border-white/10" />
                            ))}
                            <div className="absolute inset-0 flex">
                              {weekDays.map((d) => (
                                <div key={d.date} title={d.future ? `${d.weekday} ${d.num}` : `${d.weekday} ${d.num}: sales ${formatNaira(d.sales)}, costs ${formatNaira(d.costs)}`}
                                  className="flex h-full min-w-0 flex-1 items-end justify-center gap-[3px]">
                                  {!d.future && (
                                    <>
                                      <span style={{ height: `${d.sales > 0 ? Math.max(1.5, (d.sales / 100 / top) * 100) : 0}%` }}
                                        className="w-4 rounded-t-[5px] bg-gradient-to-b from-[#2E7D4F] to-[#134A2B] dark:from-[#8FD6AC] dark:to-[#3F9B68]" />
                                      <span style={{ height: `${d.costs > 0 ? Math.max(1.5, (d.costs / 100 / top) * 100) : 0}%` }}
                                        className="w-4 rounded-t-[5px] bg-gradient-to-b from-[#F6C75A] to-[#DE9A1E]" />
                                    </>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                          <div className="mt-2 flex">
                            {weekDays.map((d) => (
                              <div key={d.date} className={`min-w-0 flex-1 text-center leading-tight ${d.isToday ? `font-extrabold ${GREEN_TEXT}` : ''}`}>
                                <span className="block text-[12px]">{d.weekday}</span>
                                <span className={`block text-[11px] ${d.isToday ? '' : MUTED}`}>{d.num}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <ul className="sr-only">
                    {weekDays.filter((d) => !d.future).map((d) => (
                      <li key={d.date}>{d.weekday} {d.num}: sales {formatNaira(d.sales)}, costs {formatNaira(d.costs)}</li>
                    ))}
                  </ul>
                </section>
              </div>

              {/* The numbers that matter, side by side */}
              <section aria-label="At a glance" className="grid grid-cols-2 gap-5 @[1000px]:grid-cols-4">
                {kpis.map((k) => {
                  const wash = k.tone === 'green'
                    ? 'bg-gradient-to-br from-[#E6F2E2] to-[#FFFBF1] dark:from-[#1B3A2A] dark:to-[#18221C]'
                    : 'bg-gradient-to-br from-[#FBEBC6] to-[#FFFBF1] dark:from-[#3A3014] dark:to-[#18221C]';
                  const disc = k.tone === 'green' ? 'bg-gradient-to-b from-[#2A8A55] to-[#0F4A2C]' : 'bg-gradient-to-b from-[#F4BE45] to-[#D8921A]';
                  return (
                    <button key={k.key} type="button" onClick={k.go}
                      className={`${CARD} ${wash} flex min-w-0 items-center gap-4 p-5 text-left transition hover:-translate-y-0.5`}>
                      <span className={`grid size-[52px] shrink-0 place-items-center rounded-full text-white shadow-[0_8px_16px_-8px_rgba(0,0,0,0.5)] ${disc}`}>
                        <span className="block size-[22px]">{k.icon}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold">{k.label}</span>
                        <span className="block whitespace-nowrap font-extrabold leading-[1.2] tracking-tight tabular-nums" style={{ fontSize: fitPx(k.value, 28) }}>{k.value}</span>
                        <span className={`block truncate text-[13px] font-bold ${k.noteCls}`}>{k.note}</span>
                      </span>
                    </button>
                  );
                })}
              </section>
            </>
          )}

          <div className="grid grid-cols-1 gap-6 @[1100px]:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] @[1100px]:items-start [&>*]:min-w-0">
            {/* Recent sales */}
            <section aria-label="Recent sales" className="order-2 @[1100px]:order-none">
              <div className={`${CARD} overflow-hidden`}>
                <div className="flex items-center justify-between px-6 pb-3 pt-5">
                  <h2 className="text-[18px] font-extrabold">Recent sales</h2>
                  <button type="button" onClick={onHistory} className={`min-h-9 text-sm font-bold hover:underline ${GREEN_TEXT}`}>See all</button>
                </div>
                {recent.length === 0 ? (
                  <div className="flex flex-col items-center gap-1 px-4 pb-12 pt-6 text-center">
                    <span className={`grid size-14 place-items-center rounded-full bg-[#DDEBD8] dark:bg-[#1F4A33] ${GREEN_TEXT}`}><Icon name="plus" size={26} /></span>
                    <span className="mt-2 font-extrabold">No sales yet</span>
                    <span className={`text-[13px] ${MUTED}`}>Click New sale to record your first one.</span>
                  </div>
                ) : (
                  days.map((d) => (
                    <div key={d.day}>
                      <div className={`flex items-baseline gap-2 border-y bg-[#F6EFDA]/60 px-6 py-2.5 dark:bg-[#141D17] ${RULE}`}>
                        <span className="text-[11px] font-extrabold uppercase tracking-[0.12em]">{dayLabel(d.day, today)}</span>
                        <span aria-hidden="true" className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-[#CDBF98] dark:border-[#4A5E51]" />
                        <span className={`text-[13px] font-bold tabular-nums ${MUTED}`}>{d.count} {d.count === 1 ? 'sale' : 'sales'} · {formatNaira(d.total)}</span>
                      </div>
                      <ul>
                        {d.rows.map((s) => {
                          const cancelled = undone.has(s.id);
                          const info = what.get(s.id);
                          const owing = info ? Math.max(0, s.total_kobo - info.paid) : 0;
                          const chip = !info || cancelled ? null
                            : owing === 0 ? { text: info.method ? `Paid · ${METHOD_LABEL[info.method]}` : 'Paid', cls: 'text-[#14653A] bg-[#14653A]/10 dark:text-[#8FD6AC] dark:bg-[#8FD6AC]/15' }
                            : info.paid > 0 ? { text: `Owes ${short(owing)}`, cls: 'text-[#8A5A00] bg-[#D9A21B]/20 dark:text-[#FFD27A]' }
                            : { text: 'On credit', cls: 'text-[#8A5A00] bg-[#D9A21B]/20 dark:text-[#FFD27A]' };
                          const time = new Date(s.created_at).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' });
                          return (
                            <li key={s.id} className={`border-b last:border-b-0 ${RULE}`}>
                              <button type="button" onClick={() => setOpenSale(s)}
                                className="flex min-h-[72px] w-full items-center gap-4 px-6 py-3 text-left transition hover:bg-[#F6EFDA]/70 dark:hover:bg-[#1D2A22]">
                                <span className={`relative shrink-0 ${cancelled ? 'opacity-40 grayscale' : ''}`}>
                                  <Tile name={info?.name ?? 'Sale'} size={44} />
                                  {info && info.more > 0 && (
                                    <span className="absolute -bottom-1 -right-1.5 rounded-full border-2 border-[#FFFBF1] bg-[#16301F] px-1.5 text-[10px] font-extrabold leading-4 text-white dark:border-[#18221C] dark:bg-[#8FD6AC] dark:text-[#101712]">+{info.more}</span>
                                  )}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className={`block truncate font-bold ${cancelled ? MUTED : ''}`}>
                                    {info ? (info.qty > 0 ? `${info.qty} × ${info.name}` : info.name) : 'Sale'}
                                  </span>
                                  <span className={`mt-0.5 block truncate text-[13px] tabular-nums ${MUTED}`}>{time}{info?.customer ? ` · ${info.customer}` : ''}</span>
                                </span>
                                <span className="shrink-0">
                                  {cancelled ? (
                                    <span className="rounded-full bg-[#A12A1D]/10 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-[#A12A1D] dark:bg-[#FFB4A8]/15 dark:text-[#FFB4A8]">Cancelled</span>
                                  ) : chip && (
                                    <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-bold ${chip.cls}`}>{chip.text}</span>
                                  )}
                                </span>
                                <span className={`w-[112px] shrink-0 text-right text-[17px] font-extrabold tabular-nums ${cancelled ? `line-through ${MUTED}` : ''}`}>{formatNaira(s.total_kobo)}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Alerts and shortcuts */}
            <div className="order-1 flex flex-col gap-6 @[1100px]:order-none">
              <section aria-label="Needs attention" className={`${CARD} overflow-hidden`}>
                <div className="flex items-center justify-between px-5 pb-3 pt-5">
                  <h2 className="text-[18px] font-extrabold">Needs attention</h2>
                  {attention.length > 0 && (
                    <span className="grid size-6 place-items-center rounded-full bg-[#E5392B] text-[12px] font-extrabold text-white">{attention.length}</span>
                  )}
                </div>
                {attention.length === 0 ? (
                  <p className={`flex items-center gap-3 border-t px-5 py-4 ${RULE} ${MUTED}`}>
                    <span className={GREEN_TEXT}><Icon name="check" size={20} /></span>
                    All clear. Nothing needs you now.
                  </p>
                ) : (
                  <ul>
                    {attention.map((a) => (
                      <li key={a.key}>
                        <button type="button" onClick={a.go}
                          className={`flex min-h-[72px] w-full items-center gap-3 border-l-[4px] border-t p-4 text-left transition hover:bg-[#F6EFDA]/70 dark:hover:bg-[#1D2A22] ${a.rule} ${RULE}`}>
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

              <section aria-label="Quick actions" className={`${CARD} p-5`}>
                <h2 className="flex items-center gap-2 pb-4 text-[18px] font-extrabold">
                  <span className="block size-6"><BoltIcon /></span>
                  Quick Actions
                </h2>
                <div className="grid grid-cols-3 gap-3">
                  {shortcuts.map((a) => (
                    <button key={a.key} type="button" onClick={a.go}
                      className="flex min-h-[104px] flex-col items-center justify-start gap-2 rounded-[18px] border border-[#EADFC4]/70 bg-[#FFFDF6] px-2 pb-3 pt-4 text-center shadow-[0_6px_12px_-10px_rgba(60,45,10,0.4)] transition hover:-translate-y-0.5 hover:bg-[#F8F1DC] dark:border-[#2A3A30] dark:bg-[#1D2A22] dark:hover:bg-[#233229]">
                      <span className={`grid size-11 shrink-0 place-items-center rounded-full bg-[#DDEBD8] dark:bg-[#1F4A33] ${GREEN_TEXT}`}><Icon name={a.icon} size={22} /></span>
                      <span className="text-[13px] font-semibold leading-tight">{a.label}</span>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          </div>

          {openSale && <SaleSheet canCancel={can('cancel')} sale={openSale} cancelled={undone.has(openSale.id)} onClose={() => setOpenSale(null)} />}
        </main>
      </div>
    </>
  );
}