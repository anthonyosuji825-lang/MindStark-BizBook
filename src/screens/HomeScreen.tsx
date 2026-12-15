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
  const amber = 'bg-[#FFF4DC] text-[#7A4B00]';
  if (!s) return { text: '', tone: 'bg-gray-100 text-gray-700' };
  if (s.stuck > 0) {
    return { text: `${s.stuck} record(s) could not be saved to the cloud`, tone: 'bg-[#FFE7E3] text-[#A12A1D]' };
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

  const attention: { key: string; icon: IconName; tone: string; title: string; sub: string; go: () => void }[] = [];
  if (pinSet === false) attention.push({ key: 'pin', icon: 'lock', tone: 'bg-[#FFF4DC] text-[#7A4B00]', title: 'Protect your books with a PIN', sub: 'It takes 10 seconds', go: onSettings });
  if (lowStock.length > 0) attention.push({ key: 'low', icon: 'alert', tone: 'bg-[#FFE7E3] text-[#A12A1D]', title: `${lowStock.length} ${lowStock.length === 1 ? 'item is' : 'items are'} running low`, sub: lowStock.slice(0, 3).map((i) => i.name).join(', '), go: onItems });
  if (lateJobs > 0) attention.push({ key: 'jobs', icon: 'job', tone: 'bg-[#FFF4DC] text-[#7A4B00]', title: `${lateJobs} ${lateJobs === 1 ? 'job is' : 'jobs are'} past the pickup date`, sub: 'Check Jobs', go: onJobs });

  const line = 'border border-[#E3EAE1] bg-white';
  const first = name?.trim();

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col gap-3.5 p-4 lg:max-w-[1180px] lg:gap-5 lg:px-8 lg:py-7">
      <header className="flex items-center gap-3">
        <button type="button" onClick={onProfile} aria-label="Open profile" className="shrink-0 lg:hidden"><Logo business={business} /></button>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-[#5B6B60] lg:hidden">{greeting()}</p>
          <h1 className="truncate text-lg font-extrabold lg:hidden">{business.name}</h1>
          <h1 className="hidden text-[28px] font-extrabold leading-tight lg:block">{greeting()}{first ? `, ${first}` : ''}</h1>
          <p className="mt-1 hidden text-[#5B6B60] lg:block">Here is how {business.name} is doing</p>
        </div>
        <button type="button" onClick={() => requestSync(0)} aria-label="Sync now"
          className={`max-w-[11rem] shrink-0 truncate rounded-full px-3 py-1.5 text-[13px] font-semibold ${msg.tone}`}>{msg.text}</button>
      </header>

      {can('reports') && (
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3 lg:gap-5 [&>*]:min-w-0">
          <button type="button" onClick={onProfit} className="flex flex-col gap-3.5 rounded-3xl p-5 text-left text-white lg:col-span-2 lg:p-7"
            style={{ background: 'linear-gradient(160deg,#0F4A2C,#14653A)' }}>
            <span className="flex items-center justify-between gap-2">
              <span className="text-sm text-[#CFE7D7]">{net < 0 ? 'Loss this week' : 'Profit this week'}</span>
              {change !== null && (
                <span className="rounded-full bg-white/[0.16] px-2.5 py-1 text-[13px] font-semibold">
                  {change >= 0 ? '+' : ''}{change}% vs last week
                </span>
              )}
            </span>
            <span className="text-[44px] font-extrabold leading-[1.05] lg:text-[56px]">{week ? formatNaira(Math.abs(net)) : '…'}</span>
            <span aria-hidden="true">
              <span className="flex h-16 items-end gap-2 lg:h-[120px] lg:gap-2.5">
                {bars.map((b) => (
                  <span key={b.date} className="flex-1 rounded-[7px]" style={{
                    height: `${Math.max(6, Math.round((Math.max(0, b.total) / peak) * 100))}%`,
                    background: b.date === today ? '#FFD27A' : b.future ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.28)',
                  }} />
                ))}
              </span>
              <span className="mt-1.5 flex gap-2 text-xs text-[#CFE7D7] lg:gap-2.5">
                {bars.map((b) => <span key={b.date} className={`flex-1 text-center ${b.date === today ? 'font-extrabold text-[#FFD27A]' : ''}`}>{b.label}</span>)}
              </span>
            </span>
            <span className="sr-only">Sales each day this week. See profit and loss.</span>
          </button>

          <div className="flex gap-3 lg:flex-col lg:gap-5">
            <div className={`${line} flex min-w-0 flex-1 flex-col gap-0.5 rounded-[20px] p-4`}>
              <span className="text-[13px] text-[#5B6B60]">Sold today</span>
              <span className="text-2xl font-extrabold">{formatNaira(todayTotal)}</span>
              <span className="text-[13px] text-[#5B6B60]">{salesToday.length} {salesToday.length === 1 ? 'sale' : 'sales'}</span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-[20px] border border-[#F3DFAE] bg-[#FFF4DC] p-4 text-[#7A4B00]">
              <span className="text-[13px]">Owed to you</span>
              <span className="text-2xl font-extrabold">{formatNaira(totalOwed.total)}</span>
              <span className="text-[13px]">{totalOwed.count} {totalOwed.count === 1 ? 'customer' : 'customers'}</span>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-4 lg:gap-4 [&>*]:min-w-0">
        {shortcuts.map((x, i) => (
          <button key={x.key} type="button" onClick={x.go}
            className={`${i < 4 ? 'flex' : 'hidden lg:flex'} min-h-11 flex-col items-center gap-1.5 text-[13px] font-semibold lg:min-h-[72px] lg:flex-row lg:gap-3.5 lg:rounded-[20px] lg:border lg:border-[#E3EAE1] lg:bg-white lg:p-4 lg:text-left lg:text-base`}>
            <span className="flex size-14 items-center justify-center rounded-[18px] border border-[#E3EAE1] bg-white text-[#14653A] lg:size-12 lg:rounded-[14px] lg:border-0 lg:bg-[#E6F2E9]">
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

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2 lg:gap-5 lg:items-start [&>*]:min-w-0">
        <section className="flex flex-col gap-2 lg:gap-2.5">
          <h2 className="text-[17px] font-extrabold">Needs attention</h2>
          {attention.length === 0 && <p className={`${line} rounded-[20px] p-4 text-[#5B6B60]`}>Nothing needs your attention right now.</p>}
          {attention.map((a) => (
            <button key={a.key} type="button" onClick={a.go} className={`${line} flex min-h-14 w-full items-center gap-3 rounded-[20px] p-3 text-left`}>
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${a.tone}`}><Icon name={a.icon} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{a.title}</span>
                <span className="block truncate text-[13px] text-[#5B6B60]">{a.sub}</span>
              </span>
              <span className="text-[#5B6B60]"><Icon name="chevron" size={18} /></span>
            </button>
          ))}
        </section>

        <section className={`flex flex-col lg:rounded-[20px] lg:px-5 lg:py-4 lg:border lg:border-[#E3EAE1] lg:bg-white`}>
          <div className="flex items-baseline justify-between">
            <h2 className="text-[17px] font-extrabold">Recent sales</h2>
            {can('reports') && <button type="button" onClick={onSummary} className="min-h-9 text-sm font-semibold text-[#14653A]">See all</button>}
          </div>
          {recent.length === 0 ? (
            <p className="py-3 text-[#5B6B60]">No sales yet. Tap New sale to start.</p>
          ) : (
            <ul>
              {recent.map((s) => (
                <li key={s.id} className="border-b border-[#E3EAE1]">
                  <button type="button" onClick={() => setOpenSale(s)} className="flex min-h-14 w-full items-center gap-3 py-2.5 text-left">
                    <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#E6F2E9] font-extrabold text-[#0F4A2C]">
                      {(what.get(s.id) ?? '?').replace(/^[\d.]+ × /, '').charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{what.get(s.id) ?? 'Sale'}{undone.has(s.id) ? ' · Cancelled' : ''}</span>
                      <span className="block text-[13px] text-[#5B6B60]">{new Date(s.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}</span>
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
