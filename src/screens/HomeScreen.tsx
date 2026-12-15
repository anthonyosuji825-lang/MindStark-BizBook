import { useEffect, useState } from 'react';
import SaleSheet from '../components/SaleSheet';
import { takesJobs } from '../lib/jobs';
import type { Perm } from '../lib/permissions';
import Logo from '../components/Logo';
import { db, todayLagos } from '../db/db';
import { customerBalances } from '../db/debts';
import { hasPin } from '../db/pin';
import { formatNaira } from '../db/money';
import { periodRange, profitAndLoss, verdictFor, type ProfitReport } from '../db/reports';
import { requestSync, subscribeSyncStatus, type SyncStatus } from '../db/sync';
import { lowStockItems, type LowStockItem } from '../db/summary';
import type { Business, Sale } from '../db/types';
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
  business, can, onProfile, onJobs, onItems, onDebts, onExpenses, onProfit, onSummary, onSettings,
}: {
  business: Business;
  can: (p: Perm) => boolean;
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
  const recent = sales.filter((s) => !s.reverses_id).slice(0, 10);
  const totalOwed = useLive(
    async () => {
      let total = 0;
      for (const balance of (await customerBalances(business.id)).values()) {
        if (balance > 0) total += balance;
      }
      return total;
    },
    0,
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

  const pinSet = useLive<boolean | null>(() => hasPin(), null, []);
  const lowStock = useLive<LowStockItem[]>(() => lowStockItems(business.id), [], [business.id]);

  const today = todayLagos();
  const todayTotal = sales.filter((s) => s.occurred_on === today).reduce((sum, s) => sum + s.total_kobo, 0);
  const msg = syncMessage(status);
  const verdict = week ? verdictFor(week, 'week') : null;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col lg:max-w-4xl lg:p-8">
      <header className="flex flex-col gap-4 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:rounded-3xl lg:p-8">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold">{business.name}</h1>
          </div>
          <button type="button" onClick={onProfile} aria-label="Open profile" className="lg:hidden">
            <Logo business={business} />
          </button>
        </div>

        {msg.text && <p className={`self-start rounded-lg px-3 py-1 text-sm ${msg.tone}`}>{msg.text}</p>}

        {verdict && can('reports') && (
          <button type="button" onClick={onProfit} className="text-left">
            <span className={`block text-3xl font-extrabold leading-tight ${verdict.tone === 'bad' ? 'text-[#FFB4A8]' : ''}`}>
              {verdict.headline}
            </span>
            <span className="mt-1 block text-sm text-[#C4E3CF] underline">See profit and loss</span>
          </button>
        )}

        {can('reports') && (
        <div className="grid grid-cols-2 gap-3 border-t border-[#3F7A58] pt-3">
          <div>
            <p className="text-sm text-[#C4E3CF]">Sold today</p>
            <p className="text-2xl font-semibold">{formatNaira(todayTotal)}</p>
          </div>
          <div>
            <p className="text-sm text-[#C4E3CF]">Owed to you</p>
            <p className="text-2xl font-semibold text-[#FFD27A]">{formatNaira(totalOwed)}</p>
          </div>
        </div>
        )}
      </header>

      <div className="flex flex-1 flex-col gap-3 p-5 lg:px-0">
      {pinSet === false && (
        <button type="button" onClick={onSettings}
          className="rounded-2xl bg-[#FFE9BD] p-3 text-left text-amber-900">
          <span className="block font-semibold">Protect your books with a PIN</span>
          <span className="block text-sm">Tap here to set one. It takes 10 seconds.</span>
        </button>
      )}

      {lowStock.length > 0 && (
        <button type="button" onClick={onItems}
          className="rounded-2xl bg-red-100 p-3 text-left text-red-900">
          <span className="block font-semibold">
            {lowStock.length} {lowStock.length === 1 ? 'item is' : 'items are'} running low
          </span>
          <span className="block text-sm">
            {lowStock.slice(0, 3).map((i) => i.name).join(', ')}{lowStock.length > 3 ? '…' : ''}
          </span>
        </button>
      )}

        {takesJobs(business.business_type) && (
          <button type="button" onClick={onJobs} className="rounded-2xl border border-[#D5DED3] bg-white p-3 text-left lg:hidden">
            <span className="block font-semibold">Jobs</span>
            <span className="block text-sm text-[#55645A]">Drop-offs and pickup dates</span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-3 lg:hidden">
          {can('expenses') && (<button type="button" onClick={onExpenses} className="rounded-2xl border border-[#D5DED3] bg-white p-3 text-left">
            <span className="block font-semibold">Expenses</span>
            <span className="block text-sm text-[#55645A]">Record spending</span>
          </button>)}
          <button type="button" onClick={onDebts} className="rounded-2xl border border-[#D5DED3] bg-white p-3 text-left">
            <span className="block font-semibold">Who owes me</span>
            <span className="block text-sm text-[#55645A]">Debts and reminders</span>
          </button>
          <button type="button" onClick={onItems} className="rounded-2xl border border-[#D5DED3] bg-white p-3 text-left">
            <span className="block font-semibold">Items and stock</span>
            <span className="block text-sm text-[#55645A]">Prices and quantities</span>
          </button>
          {can('reports') && (<button type="button" onClick={onProfit} className="rounded-2xl border border-[#D5DED3] bg-white p-3 text-left">
            <span className="block font-semibold">Profit and loss</span>
            <span className="block text-sm text-[#55645A]">See the details</span>
          </button>)}
          {can('reports') && (<button type="button" onClick={onSummary} className="rounded-2xl border border-[#D5DED3] bg-white p-3 text-left col-span-2">
            <span className="block font-semibold">Today's summary</span>
            <span className="block text-sm text-[#55645A]">The day at a glance</span>
          </button>)}
        </div>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Recent sales</h2>
        {recent.length === 0 ? (
          <p className="text-gray-600">No sales yet.</p>
        ) : (
          <ul className="flex flex-col">
            {recent.map((s) => (
              <li key={s.id} className="border-b border-[#D5DED3]">
                <button type="button" onClick={() => setOpenSale(s)} className="flex min-h-11 w-full items-center justify-between py-2">
                  <span>{new Date(s.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}
                    {undone.has(s.id) && ' · Cancelled'}</span>
                  <span className={`font-semibold ${undone.has(s.id) ? 'line-through' : ''}`}>{formatNaira(s.total_kobo)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <button type="button" onClick={() => requestSync(0)} className="text-green-800 underline">
        Sync now
      </button>
      </div>

      {openSale && <SaleSheet canCancel={can('cancel')} sale={openSale} cancelled={undone.has(openSale.id)} onClose={() => setOpenSale(null)} />}
    </main>
  );
}