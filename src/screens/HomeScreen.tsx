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

function syncMessage(s: SyncStatus | null): { text: string; tone: string } {
  const green = 'bg-green-100 text-green-900';
  const amber = 'bg-amber-100 text-amber-900';
  if (!s) return { text: '', tone: 'bg-gray-100 text-gray-700' };
  if (s.stuck > 0) {
    return { text: `${s.stuck} record(s) could not be saved to the cloud`, tone: 'bg-red-100 text-red-900' };
  }
  if (s.phase === 'offline') {
    return {
      text: s.pending > 0
        ? `No network. ${s.pending} saved on this phone, will sync`
        : 'No network. Everything works, it will sync later',
      tone: amber,
    };
  }
  if (s.phase === 'signed_out') return { text: 'Signed out', tone: 'bg-gray-100 text-gray-700' };
  if (s.pending > 0) {
    return {
      text: s.phase === 'syncing' ? 'Saving to the cloud…' : `${s.pending} saved on this phone, will sync`,
      tone: s.phase === 'syncing' ? 'bg-blue-100 text-blue-900' : amber,
    };
  }
  return { text: 'All saved', tone: green };
}

export default function HomeScreen({
  business, can, onProfile, onJobs, onItems, onRestock, onDebts, onExpenses, onProfit, onSummary, onSettings,
}: {
  business: Business;
  can: (p: Perm) => boolean;
  onProfile: () => void;
  onJobs: () => void;
  onItems: () => void;
  onRestock: () => void;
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

  const shortcuts: { key: string; icon: IconName; title: string; sub: string; go: () => void; show: boolean; phone: boolean }[] = [
    { key: 'exp', icon: 'expense', title: 'Expense', sub: 'Record spending', go: onExpenses, show: can('expenses'), phone: true },
    { key: 'stock', icon: 'stock', title: 'Restock', sub: 'Add what you bought', go: onRestock, show: can('stock'), phone: true },
    { key: 'debt', icon: 'debt', title: 'Debts', sub: `${totalOwed.count} ${totalOwed.count === 1 ? 'customer owes' : 'customers owe'} you`, go: onDebts, show: true, phone: true },
    { key: 'jobs', icon: 'job', title: 'Jobs', sub: 'Drop-offs and pickups', go: onJobs, show: takesJobs(business.business_type), phone: true },
    { key: 'items', icon: 'items', title: 'Items', sub: 'Prices and stock', go: onItems, show: true, phone: !takesJobs(business.business_type) },
    { key: 'profit', icon: 'chart', title: 'Profit', sub: 'Today, week or month', go: onProfit, show: can('reports'), phone: false },
    { key: 'sum', icon: 'summary', title: 'Summary', sub: 'The day at a glance', go: onSummary, show: can('reports'), phone: false },
  ];

  const attention: { key: string; icon: IconName; tone: string; title: string; sub: string; go: () => void }[] = [];
  if (pinSet === false) attention.push({ key: 'pin', icon: 'lock', tone: 'bg-amber-100 text-amber-900', title: 'Protect your books with a PIN', sub: 'It takes 10 seconds', go: onSettings });
  if (lowStock.length > 0) attention.push({ key: 'low', icon: 'alert', tone: 'bg-red-100 text-red-900', title: `${lowStock.length} ${lowStock.length === 1 ? 'item is' : 'items are'} running low`, sub: lowStock.slice(0, 3).map((i) => i.name).join(', '), go: onItems });
  if (lateJobs > 0) attention.push({ key: 'jobs', icon: 'job', tone: 'bg-amber-100 text-amber-900', title: `${lateJobs} ${lateJobs === 1 ? 'job is' : 'jobs are'} past the pickup date`, sub: 'Check Jobs', go: onJobs });

  const cardCls = 'rounded-2xl border border-[#D5DED3] bg-white';

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col gap-4 p-5 pb-8 lg:max-w-6xl lg:p-8">
      <header className="flex items-center gap-3">
        <button type="button" onClick={onProfile} aria-label="Open profile" className="lg:hidden"><Logo business={business} /></button>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-[#55645A]">{greeting()}</p>
          <h1 className="truncate text-lg font-extrabold lg:text-2xl">{business.name}</h1>
        </div>
        <button type="button" onClick={() => requestSync(0)} aria-label="Sync now"
          className={`min-h-9 max-w-[11rem] truncate rounded-full px-3 text-sm font-semibold ${msg.tone}`}>{msg.text}</button>
      </header>

      {can('reports') && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 [&>*]:min-w-0">
          <button type="button" onClick={onProfit} className="flex flex-col gap-3 rounded-3xl p-5 text-left text-white lg:col-span-2 lg:p-7"
            style={{ background: 'linear-gradient(160deg,#0F4A2C,#14653A)' }}>
            <span className="flex items-center justify-between gap-2">
              <span className="text-sm text-[#CFE7D7]">{net < 0 ? 'Loss this week' : 'Profit this week'}</span>
              {change !== null && (
                <span className="rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">
                  {change >= 0 ? '+' : ''}{change}% vs last week
                </span>
              )}
            </span>
            <span className="text-5xl font-extrabold leading-none lg:text-6xl">{week ? formatNaira(Math.abs(net)) : '…'}</span>
            <span className="flex h-20 items-end gap-2 lg:h-32" aria-hidden="true">
              {bars.map((b) => (
                <span key={b.date} className="flex-1 rounded-md" style={{
                  height: `${Math.max(6, Math.round((Math.max(0, b.total) / peak) * 100))}%`,
                  background: b.date === today ? '#FFD27A' : b.future ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.3)',
                }} />
              ))}
            </span>
            <span className="flex gap-2 text-xs text-[#CFE7D7]" aria-hidden="true">
              {bars.map((b) => <span key={b.date} className={`flex-1 text-center ${b.date === today ? 'font-extrabold text-[#FFD27A]' : ''}`}>{b.label}</span>)}
            </span>
            <span className="sr-only">Sales each day this week. See profit and loss.</span>
          </button>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
            <div className={`${cardCls} flex flex-col p-4`}>
              <span className="text-sm text-[#55645A]">Sold today</span>
              <span className="text-2xl font-extrabold">{formatNaira(todayTotal)}</span>
              <span className="text-sm text-[#55645A]">{salesToday.length} {salesToday.length === 1 ? 'sale' : 'sales'}</span>
            </div>
            <div className="flex flex-col rounded-2xl border border-transparent bg-amber-100 p-4 text-amber-900">
              <span className="text-sm">Owed to you</span>
              <span className="text-2xl font-extrabold">{formatNaira(totalOwed.total)}</span>
              <span className="text-sm">{totalOwed.count} {totalOwed.count === 1 ? 'customer' : 'customers'}</span>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-4 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
        {shortcuts.filter((x) => x.show).map((x) => (
          <button key={x.key} type="button" onClick={x.go}
            className={`${x.phone ? 'flex' : 'hidden lg:flex'} min-h-11 flex-col items-center gap-1.5 text-sm font-semibold lg:min-h-[72px] lg:flex-row lg:gap-3 lg:rounded-2xl lg:border lg:border-[#D5DED3] lg:bg-white lg:p-4 lg:text-left`}>
            <span className="flex size-14 items-center justify-center rounded-[18px] border border-[#D5DED3] bg-white text-green-800 lg:size-12 lg:rounded-2xl lg:border-0 lg:bg-[#DDF0E2]">
              <Icon name={x.icon} size={24} />
            </span>
            <span className="lg:flex lg:flex-col">
              <span className="font-semibold lg:font-extrabold">{x.title}</span>
              <span className="hidden text-sm font-normal text-[#55645A] lg:block">{x.sub}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-extrabold">Needs attention</h2>
          {attention.length === 0 && <p className={`${cardCls} p-4 text-[#55645A]`}>Nothing needs your attention right now.</p>}
          {attention.map((a) => (
            <button key={a.key} type="button" onClick={a.go} className={`${cardCls} flex min-h-14 items-center gap-3 p-3 text-left`}>
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${a.tone}`}><Icon name={a.icon} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{a.title}</span>
                <span className="block truncate text-sm text-[#55645A]">{a.sub}</span>
              </span>
              <Icon name="chevron" size={18} />
            </button>
          ))}
        </section>

        <section className={`${cardCls} flex flex-col p-4`}>
          <h2 className="text-lg font-extrabold">Recent sales</h2>
          {recent.length === 0 ? (
            <p className="py-3 text-[#55645A]">No sales yet. Tap New sale to start.</p>
          ) : (
            <ul>
              {recent.map((s) => (
                <li key={s.id} className="border-b border-[#D5DED3] last:border-0">
                  <button type="button" onClick={() => setOpenSale(s)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
                    <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#DDF0E2] font-extrabold text-[#0F4A2C]">
                      {(what.get(s.id) ?? '?').replace(/^[\d.]+ × /, '').charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{what.get(s.id) ?? 'Sale'}{undone.has(s.id) ? ' · Cancelled' : ''}</span>
                      <span className="block text-sm text-[#55645A]">{new Date(s.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}</span>
                    </span>
                    <span className={`font-extrabold ${undone.has(s.id) ? 'line-through' : ''}`}>{formatNaira(s.total_kobo)}</span>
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
