import { useVocab } from '../lib/vocabulary';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import BrandMark from '../components/BrandMark';
import SaleSheet from '../components/SaleSheet';
import { takesJobs } from '../lib/jobs';
import type { Perm } from '../lib/permissions';
import Icon, { type IconName } from '../components/Icon';
import { Tile } from '../components/ItemCards';
import { db, todayLagos } from '../db/db';
import { customerBalances } from '../db/debts';
import { hasPin } from '../db/pin';
import { formatNaira } from '../db/money';
import { periodRange, profitAndLoss, type Period, type ProfitReport } from '../db/reports';
import { requestSync, subscribeSyncStatus, type SyncStatus } from '../db/sync';
import { lowStockItems, type LowStockItem } from '../db/summary';
import type { Business, PaymentMethod, Sale } from '../db/types';
import { greeting } from '../lib/greeting';
import { useLive } from '../lib/useBusinessData';
import { useBackupNudge } from '../lib/useBackupNudge';
import InstallCard from '../components/InstallCard';
import HeaderWave from '../components/HeaderWave';

export type HomeProps = {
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
  onAttendance: () => void;
  onPolicy: () => void;
  policyWaiting: number;
  onRoster: () => void;
  shiftToday: string | null;
  clockedIn: boolean;
  scheduleSoon: { id: string; title: string; when: string }[];
  onSettings: () => void;
};

// ---------------------------------------------------------------------------
// How this screen stays responsive
//
// Everything below is sized in `em`, and the screen sets one base font size that grows and
// shrinks with the phone's width (see BASE_SIZE). So a 320px phone and a 430px phone get the
// same layout, just scaled, and text never wraps or overflows in one and not the other.
// Rule of thumb when editing: size text and boxes in em, and avoid px.
// ---------------------------------------------------------------------------
const BASE_SIZE = 'clamp(13px, 3.95vw, 16.5px)';

// Look. Cream paper, deep green, warm gold. Dark mode keeps the app's own dark greens.
const CARD =
  'rounded-[1.5em] border border-[#EADFC4]/80 bg-[#FFFBF1] shadow-[0_1px_2px_rgba(60,45,10,0.05),0_14px_28px_-16px_rgba(60,45,10,0.3)] dark:border-[#2A3A30] dark:bg-[#18221C] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_12px_24px_-12px_rgba(0,0,0,0.8)]';
const INK = 'text-[#16301F] dark:text-[#E7EFE8]';
const MUTED = 'text-[#6A6F62] dark:text-[#9FAEA4]';
const GREEN_TEXT = 'text-[#14653A] dark:text-[#8FD6AC]';
const RULE = 'border-[#EADFC4] dark:border-[#2A3A30]';

const PERIOD_NAME: Record<Period, string> = { today: 'Today', week: 'This week', month: 'This month' };
const PERIOD_VS: Record<Period, string> = { today: 'vs yesterday', week: 'vs last week', month: 'vs last month' };
const MAX_WEEKS = 52;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
function shiftDay(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}
const dayWord = (day: string, today: string) =>
  day === today ? 'Today' : day === shiftDay(today, -1) ? 'Yesterday'
    : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));

/** The period just before this one, the same length so far, so the comparison is fair. */
function previousRange(period: Period, from: string, to: string): { from: string; to: string } {
  if (period === 'today') {
    const y = shiftDay(from, -1);
    return { from: y, to: y };
  }
  if (period === 'week') {
    const span = daysBetween(from, to);
    return { from: shiftDay(from, -7), to: shiftDay(from, -7 + span) };
  }
  const f = new Date(`${from}T00:00:00Z`);
  const start = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() - 1, 1));
  const end = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), 0));
  const same = new Date(start);
  same.setUTCDate(1 + daysBetween(from, to));
  return { from: iso(start), to: iso(same < end ? same : end) };
}

const pct = (now: number, before: number): number | null => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
const arrow = (p: number) => `${p >= 0 ? '↑ +' : '↓ '}${Math.abs(p)}%`;

/** ₦45k, ₦1.2m: short enough for a small chip. */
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

/** An amount that shrinks just enough to fit the space it is given, measured on the real screen. */
function FitText({ text, base, className }: { text: string; base: number; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const outer = box.current, el = inner.current;
    if (!outer || !el) return;
    const fit = () => {
      el.style.fontSize = `${base}em`;
      const room = outer.clientWidth, need = el.scrollWidth;
      if (room > 0 && need > room) el.style.fontSize = `${+(base * (room / need) * 0.97).toFixed(3)}em`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(outer);
    return () => watch.disconnect();
  }, [text, base]);
  return (
    <span ref={box} className="block min-w-0">
      <span ref={inner} className={`inline-block whitespace-nowrap ${className ?? ''}`} style={{ fontSize: `${base}em` }}>{text}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Sync status
// ---------------------------------------------------------------------------
function useSyncStatus(): SyncStatus | null {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  useEffect(() => subscribeSyncStatus(setStatus), []);
  return status;
}
function syncMessage(s: SyncStatus | null): { label: string; full: string; dot: string } {
  if (!s) return { label: '', full: '', dot: 'bg-gray-400' };
  if (s.stuck > 0) return { label: `${s.stuck} not saved`, full: `${s.stuck} record(s) could not be saved to the cloud`, dot: 'bg-[#C0392B]' };
  if (s.phase === 'offline') {
    const full = s.pending > 0 ? `No network. ${s.pending} saved on this phone, will sync` : 'No network. Everything works, it will sync later';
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
// Drawings. They all fill whatever box their parent gives them.
// ---------------------------------------------------------------------------
const svgBase = { 'aria-hidden': true, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', className: 'size-full' } as const;

const BellIcon = () => <svg {...svgBase}><path d="M6 17h12l-1.6-2.2V10.5a4.4 4.4 0 0 0-8.8 0v4.3L6 17Zm4 2.5a2 2 0 0 0 4 0" /></svg>;
const ChevronDown = () => <svg {...svgBase} strokeWidth={2.6}><path d="m6 9 6 6 6-6" /></svg>;
const ChevronRight = () => <svg {...svgBase}><path d="m9 6 6 6-6 6" /></svg>;
const ArrowRight = () => <svg {...svgBase} strokeWidth={2.4}><path d="M5 12h14m-6-6 6 6-6 6" /></svg>;
const BarsIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-full" fill="currentColor">
    <rect x="3" y="12" width="5" height="9" rx="1.4" /><rect x="9.5" y="7" width="5" height="14" rx="1.4" /><rect x="16" y="3" width="5" height="18" rx="1.4" />
  </svg>
);
const CartIcon = () => (
  <svg {...svgBase} strokeWidth={2.2}>
    <path d="M3 4h2.2l2.1 10.4a1 1 0 0 0 1 .8h8.4a1 1 0 0 0 1-.8L19.4 8H6.4" /><circle cx="9.5" cy="19" r="1.3" /><circle cx="16.5" cy="19" r="1.3" />
  </svg>
);
const CoinsIcon = () => (
  <svg {...svgBase} strokeWidth={2.2}>
    <ellipse cx="12" cy="6.5" rx="7" ry="3" /><path d="M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" />
  </svg>
);
const BoltIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-full" fill="#E9A81C"><path d="M13.2 2 5 13.4h5.6L9.8 22 19 10.2h-5.7L13.2 2Z" /></svg>
);

/** An icon from the app's icon set, sized in em so it scales with the screen. */
function Ico({ name, em }: { name: IconName; em: number }) {
  return (
    <span aria-hidden="true" style={{ width: `${em}em`, height: `${em}em` }} className="block shrink-0 [&>svg]:size-full">
      <Icon name={name} size={24} />
    </span>
  );
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------
type SaleInfo = { name: string; qty: number; more: number; paid: number; method: PaymentMethod | null; customer: string | null };
const METHOD_LABEL: Record<PaymentMethod, string> = { cash: 'Cash', transfer: 'Transfer', pos: 'POS' };
type Day = { date: string; sales: number; costs: number };

/** Total Sales / Total Costs: big round icon, label, amount, change. */
function Stat({ icon, tone, label, value, note, noteTone, onClick }: {
  icon: ReactNode; tone: 'green' | 'gold'; label: string; value: string; note?: string; noteTone?: string; onClick: () => void;
}) {
  const wash = tone === 'green'
    ? 'bg-gradient-to-br from-[#E6F2E2] to-[#FFFBF1] dark:from-[#1B3A2A] dark:to-[#18221C]'
    : 'bg-gradient-to-br from-[#FBEBC6] to-[#FFFBF1] dark:from-[#3A3014] dark:to-[#18221C]';
  const disc = tone === 'green'
    ? 'bg-gradient-to-b from-[#2A8A55] to-[#0F4A2C]'
    : 'bg-gradient-to-b from-[#F4BE45] to-[#D8921A]';
  return (
    <button type="button" onClick={onClick}
      className={`${CARD} ${wash} flex min-w-0 items-center gap-[0.6em] p-[0.85em] text-left transition active:scale-[0.98]`}>
      <span className={`grid size-[2.7em] shrink-0 place-items-center rounded-full text-white shadow-[0_6px_12px_-6px_rgba(0,0,0,0.45)] ${disc}`}>
        <span className="block size-[1.3em]">{icon}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block whitespace-nowrap text-[0.88em] font-semibold ${INK}`}>{label}</span>
        <FitText text={value} base={1.2} className={`font-extrabold leading-[1.2] tabular-nums ${INK}`} />
        {note && <span className={`block whitespace-nowrap text-[0.85em] font-bold ${noteTone ?? MUTED}`}>{note}</span>}
      </span>
    </button>
  );
}

/** Owed to You / Inventory: round icon, label, amount, small line, chevron. */
function LinkCard({ icon, tone, label, value, sub, onClick }: {
  icon: IconName; tone: 'gold' | 'green'; label: string; value: string; sub?: ReactNode; onClick: () => void;
}) {
  const disc = tone === 'gold'
    ? 'bg-[#F7E3B0] text-[#8A5A00] dark:bg-[#3A3014] dark:text-[#FFD27A]'
    : 'bg-[#DCEBD9] text-[#14653A] dark:bg-[#1F4A33] dark:text-[#8FD6AC]';
  return (
    <button type="button" onClick={onClick} className={`${CARD} flex min-w-0 items-center gap-[0.55em] p-[0.8em] text-left transition active:scale-[0.98]`}>
      <span className={`grid size-[2.4em] shrink-0 place-items-center rounded-full ${disc}`}><Ico name={icon} em={1.2} /></span>
      <span className="min-w-0 flex-1">
        <span className={`block whitespace-nowrap text-[0.84em] font-semibold ${INK}`}>{label}</span>
        <FitText text={value} base={1.05} className={`font-extrabold leading-[1.2] tabular-nums ${INK}`} />
        {sub && <span className={`mt-[0.1em] flex items-center gap-[0.25em] whitespace-nowrap text-[0.74em] ${MUTED}`}>{sub}</span>}
      </span>
      <span className={`block size-[0.95em] shrink-0 ${MUTED}`}><ChevronRight /></span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// The screen
// ---------------------------------------------------------------------------
export default function MobileDashboard({
  business, can, name, onProfile, onJobs, onItems, onDebts, onExpenses, onProfit, onSummary, onHistory, onArchive, onSaleArchive, onNotes, notesOn, notesWaiting, onSchedule, onAttendance, clockedIn, onPolicy, policyWaiting, onRoster, shiftToday, scheduleSoon, onSettings,
}: HomeProps) {
  const vocab = useVocab();
  const status = useSyncStatus();
  const today = todayLagos();
  const [periodChoice, setPeriod] = useState<Period>('week');
  // "Today only" people see the profit card, but only for today, with no period picker.
  const lockedToday = !can('reports') && can('today');
  const showHero = can('reports') || lockedToday;
  const period: Period = lockedToday ? 'today' : periodChoice;
  const [bell, setBell] = useState(false);
  const [openSale, setOpenSale] = useState<Sale | null>(null);
  const headerRef = useRef<HTMLElement>(null);

  // Close the alerts panel on Escape or a tap anywhere outside it.
  useEffect(() => {
    if (!bell) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setBell(false);
    const onTap = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) setBell(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onTap);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onTap);
    };
  }, [bell]);

  // ---- data ----
  const sales = useLive<Sale[]>(
    async () => {
      const rows = await db.sales.where('business_id').equals(business.id).reverse().sortBy('created_at');
      return rows.filter((s) => !s.deleted_at);
    },
    [],
    [business.id],
  );
  const undone = new Set(sales.map((s) => s.reverses_id));
  const recent = sales.filter((s) => !s.reverses_id).slice(0, 5);

  const report = useLive<ProfitReport | null>(() => {
    const r = periodRange(period);
    return profitAndLoss(business.id, r.from, r.to);
  }, null, [business.id, period]);
  const before = useLive<ProfitReport | null>(() => {
    const r = periodRange(period);
    const p = previousRange(period, r.from, r.to);
    return profitAndLoss(business.id, p.from, p.to);
  }, null, [business.id, period]);

  const month = useLive<ProfitReport | null>(() => {
    const r = periodRange('month');
    return profitAndLoss(business.id, r.from, r.to);
  }, null, [business.id]);
  const lastMonth = useLive<ProfitReport | null>(() => {
    const r = periodRange('month');
    const p = previousRange('month', r.from, r.to);
    return profitAndLoss(business.id, p.from, p.to);
  }, null, [business.id]);

  // Sales and costs for every day of the last year of weeks (or since the first record), for the swipeable chart.
  const thisMonday = periodRange('week').from;
  const history = useLive<{ days: Day[]; weeks: number }>(async () => {
    const monday = periodRange('week').from;
    const any = [[business.id, ''], [business.id, '\uffff']] as const;
    const [firstSale, firstExpense] = await Promise.all([
      db.sales.where('[business_id+occurred_on]').between(any[0], any[1]).first(),
      db.expenses.where('[business_id+occurred_on]').between(any[0], any[1]).first(),
    ]);
    const earliest = [firstSale?.occurred_on, firstExpense?.occurred_on].filter((d): d is string => !!d).sort()[0] ?? monday;
    const gap = Math.round((Date.parse(`${monday}T00:00:00Z`) - Date.parse(`${periodRange('week', earliest).from}T00:00:00Z`)) / 864e5 / 7);
    const weeks = Math.max(0, Math.min(MAX_WEEKS - 1, gap));
    const from = shiftDay(monday, -7 * weeks);
    const to = shiftDay(monday, 6);
    const lo = [business.id, from];
    const hi = [business.id, to];
    const [daySales, dayExpenses] = await Promise.all([
      db.sales.where('[business_id+occurred_on]').between(lo, hi, true, true).toArray(),
      db.expenses.where('[business_id+occurred_on]').between(lo, hi, true, true).toArray(),
    ]);
    const liveSales = daySales.filter((s) => !s.deleted_at);
    const lines = await db.sale_lines.where('sale_id').anyOf(liveSales.map((s) => s.id)).toArray();
    const rows = new Map<string, Day>();
    for (let i = 0; i < (weeks + 1) * 7; i += 1) {
      const date = shiftDay(from, i);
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
    return { days: [...rows.values()], weeks };
  }, { days: [], weeks: 0 }, [business.id]);

  // The chart is a row of weeks you swipe through. It opens on the current week, on the right.
  const scroller = useRef<HTMLDivElement>(null);
  const [viewed, setViewed] = useState<number | null>(null);
  const pageCount = history.weeks + 1;
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [pageCount]);

  const totalOwed = useLive(async () => {
    let total = 0;
    let count = 0;
    for (const balance of (await customerBalances(business.id)).values()) {
      if (balance > 0) { total += balance; count += 1; }
    }
    return { total, count };
  }, { total: 0, count: 0 }, [business.id]);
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

  // ---- figures ----
  const msg = syncMessage(status);
  const healthy = !msg.label || msg.label === 'All saved';
  const net = report?.netProfit ?? 0;
  const costs = report ? Math.max(0, report.sales - net) : 0;
  const change = report && before ? pct(net, before.netProfit) : null;
  const loss = net < 0;
  const netText = formatNaira(Math.abs(net));
  const salesText = report ? formatNaira(report.sales) : '…';
  const costsText = report ? formatNaira(costs) : '…';

  const monthSales = month?.sales ?? 0;
  const monthCosts = month ? Math.max(0, month.sales - month.netProfit) : 0;
  const salesChange = month && lastMonth ? pct(monthSales, lastMonth.sales) : null;
  const lastMonthCosts = lastMonth ? Math.max(0, lastMonth.sales - lastMonth.netProfit) : 0;
  const costsChange = month && lastMonth ? pct(monthCosts, lastMonthCosts) : null;

  const byDate = new Map(history.days.map((d) => [d.date, d]));
  const fmtDay = (date: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
  const pages = Array.from({ length: pageCount }, (_, w) => {
    const from = shiftDay(thisMonday, -7 * (pageCount - 1 - w));
    const days = Array.from({ length: 7 }, (_, i) => {
      const date = shiftDay(from, i);
      const d = byDate.get(date);
      return { date, weekday: WEEKDAYS[i], label: fmtDay(date), sales: Math.max(0, d?.sales ?? 0), costs: Math.max(0, d?.costs ?? 0), future: date > today, isToday: date === today };
    });
    const peak = Math.max(0, ...days.flatMap((d) => [d.sales, d.costs])) / 100;
    const step = niceStep(Math.max(peak, 3000) / 3);
    return { from, days, top: step * 3, ticks: [step * 3, step * 2, step, 0] };
  });
  const tickAt = [100, 66.666, 33.333, 0];
  const current = Math.min(viewed ?? pageCount - 1, pageCount - 1);
  const shownWeek = pages[current];

  const first = name?.trim() || business.name;
  const initial = first.charAt(0).toUpperCase();

  const attention: { key: string; icon: IconName; rule: string; title: string; sub: string; go: () => void }[] = [];
  if (pinSet === false) attention.push({ key: 'pin', icon: 'lock', rule: 'border-l-[#D9A21B]', title: 'Protect your books with a PIN', sub: 'It takes 10 seconds', go: onSettings });
  if (backupNudge) attention.push({ key: 'backup', icon: 'download', rule: 'border-l-[#D9A21B]', title: 'Save a backup of your records', sub: backupNudge, go: onSettings });
  if (lowStock.length > 0) attention.push({ key: 'low', icon: 'alert', rule: 'border-l-[#C0392B]', title: `${lowStock.length} ${lowStock.length === 1 ? 'item is' : 'items are'} running low`, sub: lowStock.slice(0, 3).map((i) => i.name).join(', '), go: onItems });
  if (notesWaiting > 0) attention.push({ key: 'notes', icon: 'note', rule: 'border-l-[#14653A]', title: `${notesWaiting} new ${notesWaiting === 1 ? 'note' : 'notes'} from your team`, sub: 'Tap to read', go: onNotes });
  if (shiftToday) attention.push({ key: 'shift', icon: 'calendar', rule: 'border-l-[#14653A]', title: 'Your shift today', sub: shiftToday, go: onRoster });
  if (scheduleSoon.length > 0) attention.push({ key: 'schedule', icon: 'calendar', rule: 'border-l-[#14653A]', title: scheduleSoon.length === 1 ? scheduleSoon[0].title : `${scheduleSoon.length} things coming up`, sub: scheduleSoon.length === 1 ? scheduleSoon[0].when : scheduleSoon.slice(0, 2).map((i) => `${i.title}, ${i.when.toLowerCase()}`).join(' · '), go: onSchedule });
  if (lateJobs > 0) attention.push({ key: 'jobs', icon: 'job', rule: 'border-l-[#D9A21B]', title: `${lateJobs} ${lateJobs === 1 ? 'job is' : 'jobs are'} past the pickup date`, sub: 'Check Jobs', go: onJobs });

  // Listed down each column: the 1st and 2nd go in column one, the 3rd and 4th in column two, and so on.
  // Four columns make a page, so the first eight (the ones most people use) are on the first page.
  const actions: { key: string; icon: IconName; label: string; go: () => void; show: boolean }[] = [
    { key: 'debt', icon: 'debt', label: 'Collect debts', go: onDebts, show: true },
    { key: 'exp', icon: 'expense', label: 'Record expense', go: onExpenses, show: can('expenses') },
    { key: 'items', icon: 'stock', label: vocab.manage, go: onItems, show: true },
    { key: 'hist', icon: 'items', label: vocab.history, go: onHistory, show: true },
    { key: 'sum', icon: 'summary', label: 'Today’s summary', go: onSummary, show: can('today') },
    { key: 'profit', icon: 'chart', label: 'View reports', go: onProfit, show: can('reports') },
    { key: 'notes', icon: 'note', label: `Notes${notesWaiting > 0 ? ` · ${notesWaiting}` : ''}`, go: onNotes, show: notesOn },
    { key: 'schedule', icon: 'calendar', label: 'Schedule', go: onSchedule, show: true },
    { key: 'roster', icon: 'calendar', label: 'Shift roster', go: onRoster, show: true },
    { key: 'policy', icon: 'summary', label: `Business policy${policyWaiting > 0 ? ` · ${policyWaiting}` : ''}`, go: onPolicy, show: true },
    { key: 'clock', icon: 'clock', label: clockedIn ? 'Clock out' : 'Clock in', go: onAttendance, show: true },
    { key: 'salearchive', icon: 'archive', label: 'Archive', go: onSaleArchive, show: can('cancel') },
    { key: 'jobs', icon: 'job', label: 'Jobs', go: onJobs, show: takesJobs(business.business_type) },
    { key: 'archive', icon: 'folder', label: 'Summary history', go: onArchive, show: can('reports') },
  ];
  const shortcuts = actions.filter((a) => a.show);
  const actionPages = Math.ceil(shortcuts.length / 8);
  const [actionPage, setActionPage] = useState(0);

  const go = (fn: () => void) => () => { setBell(false); fn(); };

  return (
    <>
      {/* Page colour behind everything, so the cream runs edge to edge. */}
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-gradient-to-b from-[#FDF8EA] to-[#F6EED8] dark:from-[#101712] dark:to-[#101712]" />

      <div style={{ fontSize: BASE_SIZE }} className={`relative mx-auto w-full max-w-[27em] overflow-x-clip pb-[1.5em] ${INK}`}>
        {!showHero && <HeaderWave anchor="page" />}

        <main className="relative flex flex-col gap-[1.05em] px-[1em] pt-[max(1em,env(safe-area-inset-top))]">
          {/* Header: brand on the left, alerts and profile on the right. */}
          <header ref={headerRef} className="relative flex items-center justify-between gap-[0.6em]">
            <div className="flex min-w-0 items-center gap-[0.5em]">
              <BrandMark className="size-[3.3em]" />
              <div className="min-w-0 leading-none">
                <p className="whitespace-nowrap text-[1.75em] font-extrabold tracking-tight">BizBook</p>
                <p className="mt-[0.25em] whitespace-nowrap text-[0.92em] opacity-80">by MindStark</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-[0.35em]">
              <button type="button" onClick={() => setBell((b) => !b)} aria-expanded={bell}
                aria-label={attention.length > 0 ? `${attention.length} things need your attention` : 'Notifications'}
                className="relative grid size-[2.8em] place-items-center rounded-full">
                <span className="block size-[1.6em]"><BellIcon /></span>
                {attention.length > 0 && (
                  <span className="absolute right-[0.1em] top-[0.1em] grid size-[1.35em] place-items-center rounded-full bg-[#E5392B] text-[0.72em] font-extrabold leading-none text-white ring-2 ring-[#FDF8EA] dark:ring-[#101712]">{attention.length}</span>
                )}
              </button>
              <span aria-hidden="true" className="mx-[0.1em] h-[2.3em] w-px bg-[#16301F]/10 dark:bg-white/10" />
              <button type="button" onClick={onProfile} aria-label="Open profile" className="flex items-center gap-[0.15em]">
                <span className="relative grid size-[2.9em] place-items-center rounded-full bg-gradient-to-b from-[#1F6B3F] to-[#0F4A2C] text-[1.25em] font-semibold text-white shadow-[0_8px_16px_-8px_rgba(15,74,44,0.8)]">
                  {initial}
                  {msg.label && <span aria-hidden="true" className={`absolute -bottom-px -right-px size-[0.5em] rounded-full ring-2 ring-[#FDF8EA] dark:ring-[#101712] ${msg.dot}`} />}
                </span>
                <span className="block size-[1.1em] opacity-80"><ChevronDown /></span>
              </button>
            </div>

            {bell && (
              <div role="dialog" aria-label="Alerts" className={`${CARD} absolute right-0 top-full z-30 mt-[0.5em] w-[min(21em,100%)] overflow-hidden`}>
                {status && (
                  <button type="button" onClick={() => requestSync(0)} className={`flex w-full items-center gap-[0.55em] px-[1em] py-[0.8em] text-left text-[0.92em] ${MUTED}`}>
                    <span aria-hidden="true" className={`size-[0.6em] shrink-0 rounded-full ${msg.dot}`} />
                    <span className="min-w-0 flex-1">{msg.full}</span>
                    <span className={`shrink-0 font-bold ${GREEN_TEXT}`}>Sync now</span>
                  </button>
                )}
                {attention.length === 0 && (
                  <p className={`flex items-center gap-[0.6em] border-t px-[1em] py-[0.9em] ${RULE} ${MUTED}`}>
                    <span className={GREEN_TEXT}><Ico name="check" em={1.25} /></span>
                    All clear. Nothing needs you now.
                  </p>
                )}
                {attention.map((a) => (
                  <button key={a.key} type="button" onClick={go(a.go)}
                    className={`flex min-h-[4em] w-full items-center gap-[0.7em] border-l-[4px] border-t p-[0.85em] text-left active:bg-[#F6EFDA] dark:active:bg-[#1D2A22] ${a.rule} ${RULE}`}>
                    <span className={MUTED}><Ico name={a.icon} em={1.25} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{a.title}</span>
                      <span className={`block truncate text-[0.85em] ${MUTED}`}>{a.sub}</span>
                    </span>
                    <span className={`block size-[1.1em] ${MUTED}`}><ChevronRight /></span>
                  </button>
                ))}
              </div>
            )}
          </header>

          {/* Greeting */}
          <section className="relative">
            <p className="text-[1.3em] font-semibold leading-tight">{greeting()},</p>
            <h1 className="mt-[0.05em] truncate text-[2.3em] font-extrabold leading-[1.1] tracking-tight">
              {first} <span aria-hidden="true" className="inline-block text-[0.82em]">👋</span>
            </h1>
            <p className="mt-[0.45em] font-serif text-[1.02em] italic opacity-85">Here’s how your business is doing.</p>
          </section>

          {/* Only shown when something is off, so a calm screen stays calm. */}
          {!healthy && (
            <button type="button" onClick={() => requestSync(0)} aria-label={`${msg.full}. Tap to sync now`}
              className={`-mt-[0.2em] inline-flex min-h-[2.2em] w-fit items-center gap-[0.5em] rounded-full bg-[#FFFBF1] px-[0.9em] text-[0.85em] font-bold shadow-sm ring-1 ring-[#EADFC4] dark:bg-[#18221C] dark:ring-[#2A3A30] ${MUTED}`}>
              <span aria-hidden="true" className={`size-[0.6em] rounded-full ${msg.dot}`} />
              {msg.label} · tap to sync
            </button>
          )}

          {/* Profit */}
          {showHero && (
            <div className="relative">
              <HeaderWave anchor="hero" />
              <section aria-label="Profit" className="relative z-10 overflow-hidden rounded-[1.9em] bg-[linear-gradient(145deg,#215F3A_0%,#14492B_50%,#0B3522_100%)] p-[1.1em] text-white shadow-[0_24px_40px_-20px_rgba(10,50,32,0.95),inset_0_1px_0_rgba(255,255,255,0.14)] ring-1 ring-[#A8DDB6]/25">
              <div aria-hidden="true" className="pointer-events-none absolute -right-[2em] -top-[2.5em] size-[10em] rounded-full bg-[#F2C14E]/15 blur-2xl" />

              <div className="relative flex items-center justify-between gap-[0.5em]">
                {lockedToday ? (
                  <span className="inline-flex h-[2.5em] shrink-0 items-center gap-[0.45em] whitespace-nowrap rounded-full border border-white/25 bg-white/[0.06] px-[0.75em] text-[0.92em] font-semibold text-[#F3ECD6]">
                    <span className="block size-[1.1em] text-[#F6CB4F]"><BarsIcon /></span>
                    Today
                  </span>
                ) : (
                <label className="relative inline-flex h-[2.5em] shrink-0 items-center gap-[0.45em] whitespace-nowrap rounded-full border border-white/25 bg-white/[0.06] pl-[0.75em] pr-[0.6em] text-[0.92em] font-semibold text-[#F3ECD6]">
                  <span className="block size-[1.1em] text-[#F6CB4F]"><BarsIcon /></span>
                  {PERIOD_NAME[period]}
                  <span className="block size-[0.95em] text-white/85"><ChevronDown /></span>
                  <select aria-label="Show profit for" value={period} onChange={(e) => setPeriod(e.target.value as Period)}
                    className="absolute inset-0 size-full cursor-pointer opacity-0">
                    <option value="today">Today</option>
                    <option value="week">This week</option>
                    <option value="month">This month</option>
                  </select>
                </label>
                )}
                {report?.isEstimate && (
                  <span className="inline-flex h-[2.4em] shrink-0 items-center gap-[0.4em] whitespace-nowrap rounded-full bg-gradient-to-b from-[#FBE8B0] to-[#F2C96B] pl-[0.8em] pr-[0.5em] text-[0.9em] font-bold text-[#4A2E00]">
                    Profit estimate
                    <span aria-hidden="true" className="grid size-[1.3em] place-items-center rounded-full bg-[#5C3A00] text-[0.8em] font-extrabold italic leading-none text-[#FBE8B0]">i</span>
                  </span>
                )}
              </div>

              <div className="relative mt-[1.1em] grid grid-cols-[minmax(0,1.25fr)_1px_minmax(0,1fr)] gap-[0.9em]">
                <div className="min-w-0">
                  <p className="whitespace-nowrap text-[1.05em] font-semibold text-white/90">{loss ? 'Net Loss' : 'Net Profit'}</p>
                  {report ? (
                    <p className="mt-[0.15em] leading-[1.1]">
                      <FitText text={netText} base={2.4}
                        className={`font-extrabold leading-[1.1] tracking-tight tabular-nums ${loss ? 'text-[#FFB4A8]' : 'bg-gradient-to-b from-[#FFF0B8] to-[#EBB63E] bg-clip-text text-transparent [filter:drop-shadow(0_2px_14px_rgba(246,203,79,0.3))]'}`} />
                    </p>
                  ) : (
                    <span className="mt-[0.3em] block h-[2.2em] w-[7em] animate-pulse rounded bg-white/15" />
                  )}
                  {change !== null && (
                    <p className="mt-[0.7em] whitespace-nowrap text-[0.9em]">
                      <span className={`font-extrabold ${change >= 0 ? 'text-[#6EE7A0]' : 'text-[#FFB4A8]'}`}>{arrow(change)}</span>
                      <span className="ml-[0.4em] text-white/80">{PERIOD_VS[period]}</span>
                    </p>
                  )}
                </div>

                <span aria-hidden="true" className="w-px bg-white/20" />

                <div className="relative min-w-0">
                  <p className="whitespace-nowrap text-[0.92em] text-white/80">Sales</p>
                  <p className="relative z-10 leading-[1.2]"><FitText text={salesText} base={1.25} className="font-extrabold leading-[1.2] tabular-nums" /></p>
                  <p className="mt-[0.7em] whitespace-nowrap text-[0.92em] text-white/80">Costs</p>
                  <p className="relative z-10 leading-[1.2]"><FitText text={costsText} base={1.25} className="font-extrabold leading-[1.2] tabular-nums" /></p>
                  {!loss && (
                    <svg aria-hidden="true" viewBox="0 0 120 84" className="pointer-events-none absolute -bottom-[0.6em] -right-[0.3em] w-[5em] opacity-90">
                      <defs>
                        <linearGradient id="bb-hero-bars" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#7A5A1C" /><stop offset="1" stopColor="#DDAE3C" /></linearGradient>
                        <linearGradient id="bb-hero-swoosh" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#2A8050" stopOpacity="0.2" /><stop offset="1" stopColor="#4FB57C" /></linearGradient>
                      </defs>
                      <rect x="6" y="82" width="108" height="2" rx="1" fill="#9C7120" opacity="0.5" />
                      <rect x="14" y="58" width="17" height="24" rx="2.5" fill="url(#bb-hero-bars)" />
                      <rect x="40" y="46" width="17" height="36" rx="2.5" fill="url(#bb-hero-bars)" />
                      <rect x="66" y="30" width="17" height="52" rx="2.5" fill="url(#bb-hero-bars)" />
                      <rect x="92" y="12" width="17" height="70" rx="2.5" fill="url(#bb-hero-bars)" />
                      <path d="M4 68C34 64 60 46 100 14" fill="none" stroke="url(#bb-hero-swoosh)" strokeWidth="5" strokeLinecap="round" />
                      <path d="M85 9H101V25" fill="none" stroke="#4FB57C" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </div>
              </div>

              {report?.isEstimate && <p className="relative mt-[0.9em] whitespace-nowrap text-[0.8em] italic text-[#FFD27A]">Estimate: some items have no cost price yet.</p>}
            </section>
            </div>
          )}

          {/* Weekly performance: everyone sees sales and costs. Only people with reports can open the full profit report from it. */}
          {(
            <section aria-label="Weekly performance" className={`${CARD} p-[0.95em]`}>
              <div className="flex items-center justify-between gap-[0.5em]">
                <h2 className="flex min-w-0 items-center gap-[0.5em] whitespace-nowrap text-[1.05em] font-extrabold">
                  <span className={`block size-[1.3em] shrink-0 ${GREEN_TEXT}`}><BarsIcon /></span>
                  Weekly Performance
                </h2>
                {can('reports') && (
                  <button type="button" onClick={onProfit} className={`flex shrink-0 items-center gap-[0.3em] whitespace-nowrap text-[0.86em] font-semibold ${GREEN_TEXT}`}>
                    View Details
                    <span className="block size-[1em]"><ArrowRight /></span>
                  </button>
                )}
              </div>

              <div className="mt-[0.5em] flex items-center justify-center gap-[1.3em] text-[0.82em]">
                <span className="flex items-center gap-[0.4em]"><span className="size-[0.95em] rounded-full bg-[#1D5E39] dark:bg-[#5FBF8A]" />Sales</span>
                <span className="flex items-center gap-[0.4em]"><span className="size-[0.95em] rounded-full bg-[#EBB63E]" />Costs</span>
              </div>

              <div ref={scroller} aria-label="Weekly chart. Swipe sideways for earlier weeks."
                onScroll={(e) => { const el = e.currentTarget; setViewed(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); }}
                className="flex snap-x snap-mandatory overflow-x-auto pt-[0.5em] overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {pages.map((pg) => (
                  <div key={pg.from} role="img" aria-label={`Sales and costs for each day, week of ${fmtDay(pg.from)}`} className="flex w-full shrink-0 snap-center snap-always">
                    <div className="relative h-[5.6em] w-[3.1em] shrink-0 text-[0.75em] tabular-nums">
                      {pg.ticks.map((t, i) => (
                        <span key={t} style={{ bottom: `${tickAt[i]}%` }} className="absolute right-[0.5em] translate-y-1/2 whitespace-nowrap leading-none">{tickLabel(t)}</span>
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="relative h-[5.6em]">
                        {tickAt.map((p) => (
                          <span key={p} style={{ bottom: `${p}%` }} className="absolute inset-x-0 border-t border-[#16301F]/10 dark:border-white/10" />
                        ))}
                        <div className="absolute inset-0 flex">
                          {pg.days.map((d) => (
                            <div key={d.date} className="flex h-full min-w-0 flex-1 items-end justify-center gap-[0.15em]">
                              {!d.future && (
                                <>
                                  <span style={{ height: `${d.sales > 0 ? Math.max(2, (d.sales / 100 / pg.top) * 100) : 0}%` }}
                                    className="w-[0.75em] rounded-t-[0.3em] bg-gradient-to-b from-[#2E7D4F] to-[#134A2B] dark:from-[#8FD6AC] dark:to-[#3F9B68]" />
                                  <span style={{ height: `${d.costs > 0 ? Math.max(2, (d.costs / 100 / pg.top) * 100) : 0}%` }}
                                    className="w-[0.75em] rounded-t-[0.3em] bg-gradient-to-b from-[#F6C75A] to-[#DE9A1E]" />
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="mt-[0.4em] flex">
                        {pg.days.map((d) => (
                          <div key={d.date} className={`min-w-0 flex-1 whitespace-nowrap text-center leading-tight ${d.isToday ? `font-extrabold ${GREEN_TEXT}` : ''}`}>
                            <span className="block text-[0.75em]">{d.weekday}</span>
                            <span className={`block text-[0.66em] ${d.isToday ? '' : MUTED}`}>{d.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <ul className="sr-only">
                {shownWeek.days.filter((d) => !d.future).map((d) => (
                  <li key={d.date}>{d.weekday} {d.label}: sales {formatNaira(d.sales)}, costs {formatNaira(d.costs)}</li>
                ))}
              </ul>
            </section>
          )}

          {/* This month's totals, then money owed and stock. All four are the same height and width. */}
          <div className="flex flex-col gap-[0.7em]">
            {can('reports') && (
              <>
                <p className={`px-[0.3em] text-[0.82em] font-semibold ${MUTED}`}>This month</p>
                <section aria-label="This month" className="grid grid-cols-2 gap-[0.8em]">
                  <Stat tone="green" icon={<CartIcon />} label={vocab.totalSales} value={month ? formatNaira(monthSales) : '…'} onClick={onSummary}
                    note={salesChange === null ? undefined : arrow(salesChange)}
                    noteTone={salesChange === null ? MUTED : salesChange >= 0 ? 'text-[#14803F] dark:text-[#6EE7A0]' : 'text-[#B3261E] dark:text-[#FFB4A8]'} />
                  <Stat tone="gold" icon={<CoinsIcon />} label="Total Costs" value={month ? formatNaira(monthCosts) : '…'} onClick={onExpenses}
                    note={costsChange === null ? undefined : arrow(costsChange)}
                    noteTone={costsChange === null ? MUTED : costsChange > 0 ? 'text-[#B7760A] dark:text-[#FFD27A]' : 'text-[#14803F] dark:text-[#6EE7A0]'} />
                </section>
              </>
            )}
            <section aria-label="Debts and stock" className="grid grid-cols-2 gap-[0.8em]">
              <LinkCard tone="gold" icon="debt" label="Owed to You" value={formatNaira(totalOwed.total)} onClick={onDebts}
                sub={<><Ico name="user" em={1} />{totalOwed.count} {totalOwed.count === 1 ? 'customer' : 'customers'}</>} />
              <LinkCard tone="green" icon="stock" label="Inventory" value={`${stockCount} ${stockCount === 1 ? 'item' : 'items'}`} onClick={onItems} />
            </section>
          </div>

          <InstallCard businessId={business.id} />

          {/* Quick actions: four across, two rows. More actions are on the next page: swipe sideways. */}
          <section aria-label="Quick actions" className={`${CARD} p-[0.8em]`}>
            <h2 className="flex items-center gap-[0.45em] px-[0.2em] pb-[0.6em] text-[1.05em] font-extrabold">
              <span className="block size-[1.3em]"><BoltIcon /></span>
              Quick Actions
            </h2>
            <div onScroll={(e) => setActionPage(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
              className="snap-x snap-mandatory overflow-x-auto pb-[0.1em] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {/* A last page with fewer than four columns is padded out, so every page lines up when you swipe. */}
              <div className="grid grid-flow-col grid-rows-2 gap-[0.55em]"
                style={{ width: `calc(${actionPages} * (100% + 0.55em) - 0.55em)`, gridAutoColumns: `calc((100% - ${4 * actionPages - 1} * 0.55em) / ${4 * actionPages})` }}>
                {shortcuts.map((a, i) => (
                  <button key={a.key} type="button" onClick={a.go}
                    className={`flex min-h-[5.2em] flex-col items-center justify-start gap-[0.35em] rounded-[1.1em] border border-[#EADFC4]/70 bg-[#FFFDF6] px-[0.2em] pb-[0.5em] pt-[0.6em] text-center shadow-[0_6px_12px_-10px_rgba(60,45,10,0.4)] transition active:scale-95 dark:border-[#2A3A30] dark:bg-[#1D2A22] ${Math.floor(i / 2) % 4 === 0 ? 'snap-start' : ''}`}>
                    <span className={`grid size-[2.3em] shrink-0 place-items-center rounded-full bg-[#DDEBD8] dark:bg-[#1F4A33] ${GREEN_TEXT}`}><Ico name={a.icon} em={1.15} /></span>
                    <span className="text-[0.74em] font-semibold leading-[1.15]">{a.label}</span>
                  </button>
                ))}
              </div>
            </div>
            {actionPages > 1 && (
              <div className="mt-[0.7em] flex justify-center gap-[0.4em]" aria-hidden="true">
                {Array.from({ length: actionPages }, (_, i) => (
                  <span key={i} className={`h-[0.4em] rounded-full transition-all ${i === actionPage ? 'w-[1.2em] bg-[#14653A] dark:bg-[#8FD6AC]' : 'w-[0.4em] bg-[#14653A]/25 dark:bg-[#8FD6AC]/30'}`} />
                ))}
              </div>
            )}
          </section>

          {/* Recent sales */}
          <section aria-label={vocab.recent} className="flex flex-col gap-[0.6em]">
            <div className="flex items-center justify-between px-[0.2em]">
              <h2 className="text-[1.05em] font-extrabold">{vocab.recent}</h2>
              <button type="button" onClick={onHistory} className={`min-h-[2.4em] text-[0.88em] font-semibold ${GREEN_TEXT}`}>See all</button>
            </div>
            {recent.length === 0 ? (
              <div className={`${CARD} flex flex-col items-center gap-[0.2em] px-[1em] py-[1.8em] text-center`}>
                <span className={`grid size-[3em] place-items-center rounded-full bg-[#DDEBD8] dark:bg-[#1F4A33] ${GREEN_TEXT}`}><Ico name="plus" em={1.5} /></span>
                <span className="mt-[0.5em] font-extrabold">{vocab.none}</span>
                <span className={`text-[0.85em] ${MUTED}`}>Tap New sale to record your first one.</span>
              </div>
            ) : (
              <ul className={`${CARD} overflow-hidden`}>
                {recent.map((s) => {
                  const cancelled = undone.has(s.id);
                  const info = what.get(s.id);
                  const owing = info ? Math.max(0, s.total_kobo - info.paid) : 0;
                  const chip = !info || cancelled ? null
                    : owing === 0 ? { text: info.method ? `Paid · ${METHOD_LABEL[info.method]}` : 'Paid', cls: 'text-[#14653A] bg-[#14653A]/10 dark:text-[#8FD6AC] dark:bg-[#8FD6AC]/15' }
                    : info.paid > 0 ? { text: `Owes ${short(owing)}`, cls: 'text-[#8A5A00] bg-[#D9A21B]/20 dark:text-[#FFD27A]' }
                    : { text: 'On credit', cls: 'text-[#8A5A00] bg-[#D9A21B]/20 dark:text-[#FFD27A]' };
                  return (
                    <li key={s.id} className={`border-b last:border-b-0 ${RULE}`}>
                      <button type="button" onClick={() => setOpenSale(s)} className="flex min-h-[4.6em] w-full items-center gap-[0.75em] px-[0.9em] py-[0.6em] text-left transition active:bg-[#F6EFDA] dark:active:bg-[#1D2A22]">
                        <span className={`relative shrink-0 ${cancelled ? 'opacity-40 grayscale' : ''}`}>
                          <Tile name={info?.name ?? 'Sale'} size={42} />
                          {info && info.more > 0 && (
                            <span className="absolute -bottom-1 -right-1.5 rounded-full border-2 border-[#FFFBF1] bg-[#16301F] px-1.5 text-[0.65em] font-extrabold leading-4 text-white dark:border-[#18221C] dark:bg-[#8FD6AC] dark:text-[#101712]">+{info.more}</span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate font-bold ${cancelled ? MUTED : ''}`}>
                            {info ? (info.qty > 0 ? `${info.qty} × ${info.name}` : info.name) : 'Sale'}
                          </span>
                          <span className={`mt-[0.2em] flex items-center gap-[0.4em] text-[0.76em] ${MUTED}`}>
                            <span className="shrink-0 whitespace-nowrap tabular-nums">{dayWord(s.occurred_on, today)}, {new Date(s.created_at).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}</span>
                            {cancelled ? (
                              <span className="shrink-0 rounded-full bg-[#A12A1D]/10 px-[0.5em] py-[0.1em] font-extrabold text-[#A12A1D] dark:bg-[#FFB4A8]/15 dark:text-[#FFB4A8]">Cancelled</span>
                            ) : chip && (
                              <span className={`shrink-0 whitespace-nowrap rounded-full px-[0.5em] py-[0.1em] font-bold ${chip.cls}`}>{chip.text}</span>
                            )}
                          </span>
                        </span>
                        <span className={`whitespace-nowrap text-[1.05em] font-extrabold tabular-nums ${cancelled ? `line-through ${MUTED}` : ''}`}>{formatNaira(s.total_kobo)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </main>
      </div>

      {openSale && <SaleSheet canCancel={can('cancel')} sale={openSale} cancelled={undone.has(openSale.id)} onClose={() => setOpenSale(null)} />}
    </>
  );
}