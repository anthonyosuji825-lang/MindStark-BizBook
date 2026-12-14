import { useEffect, useState } from 'react';
import { db, todayLagos } from '../db/db';
import { customerBalances } from '../db/debts';
import { hasPin } from '../db/pin';
import { formatNaira } from '../db/money';
import { periodRange, profitAndLoss, verdictFor, type ProfitReport } from '../db/reports';
import { requestSync, subscribeSyncStatus, type SyncStatus } from '../db/sync';
import { lowStockItems, type LowStockItem } from '../db/summary';
import type { Business, Sale } from '../db/types';
import { useLive } from '../lib/useBusinessData';

const TONE = {
  good: 'bg-green-100 text-green-900',
  bad: 'bg-red-100 text-red-900',
  neutral: 'bg-gray-100 text-gray-800',
} as const;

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
  business, email, onSell, onItems, onDebts, onExpenses, onProfit, onSummary, onSettings,
}: {
  business: Business;
  email: string;
  onSell: () => void;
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
      return rows.filter((s) => !s.deleted_at).slice(0, 10);
    },
    [],
    [business.id],
  );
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
    <main className="mx-auto flex min-h-screen max-w-sm flex-col gap-5 p-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{business.name}</h1>
          <p className="text-sm text-gray-600">{email}</p>
        </div>
        <button type="button" onClick={onSettings}
          className="rounded-lg border border-gray-400 px-3 py-2">
          Settings
        </button>
      </header>

      <p className={`rounded-lg p-3 text-lg ${msg.tone}`}>{msg.text}</p>

      {pinSet === false && (
        <button type="button" onClick={onSettings}
          className="rounded-lg bg-amber-100 p-3 text-left text-amber-900">
          <span className="block font-semibold">Protect your books with a PIN</span>
          <span className="block text-sm">Tap here to set one. It takes 10 seconds.</span>
        </button>
      )}

      {lowStock.length > 0 && (
        <button type="button" onClick={onItems}
          className="rounded-lg bg-red-100 p-3 text-left text-red-900">
          <span className="block font-semibold">
            {lowStock.length} {lowStock.length === 1 ? 'item is' : 'items are'} running low
          </span>
          <span className="block text-sm">
            {lowStock.slice(0, 3).map((i) => i.name).join(', ')}{lowStock.length > 3 ? '…' : ''}
          </span>
        </button>
      )}

      {verdict && (
        <button type="button" onClick={onProfit}
          className={`rounded-lg p-4 text-left ${TONE[verdict.tone]}`}>
          <span className="block text-xl font-bold">{verdict.headline}</span>
          <span className="mt-1 block text-sm underline">See profit and loss</span>
        </button>
      )}

      <div className="grid grid-cols-2 gap-3">
        <section className="rounded-lg border border-gray-300 p-4">
          <p className="text-gray-600">Sold today</p>
          <p className="text-2xl font-bold">{formatNaira(todayTotal)}</p>
        </section>
        <section className="rounded-lg border border-gray-300 p-4">
          <p className="text-gray-600">Owed to you</p>
          <p className="text-2xl font-bold text-amber-800">{formatNaira(totalOwed)}</p>
        </section>
      </div>

      <button type="button" onClick={onSell}
        className="rounded-lg bg-green-700 p-5 text-2xl font-semibold text-white">
        New sale
      </button>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={onExpenses}
          className="rounded-lg border border-green-700 p-4 text-lg font-semibold text-green-800">
          Expenses
        </button>
        <button type="button" onClick={onDebts}
          className="rounded-lg border border-green-700 p-4 text-lg font-semibold text-green-800">
          Who owes me
        </button>
        <button type="button" onClick={onItems}
          className="rounded-lg border border-green-700 p-4 text-lg font-semibold text-green-800">
          Items and stock
        </button>
        <button type="button" onClick={onProfit}
          className="rounded-lg border border-green-700 p-4 text-lg font-semibold text-green-800">
          Profit and loss
        </button>
        <button type="button" onClick={onSummary}
          className="col-span-2 rounded-lg border border-green-700 p-4 text-lg font-semibold text-green-800">
          Today's summary
        </button>
      </div>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Recent sales</h2>
        {sales.length === 0 ? (
          <p className="text-gray-600">No sales yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {sales.map((s) => (
              <li key={s.id} className="flex justify-between rounded-lg border border-gray-300 p-3">
                <span>{new Date(s.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}</span>
                <span className="font-semibold">{formatNaira(s.total_kobo)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <button type="button" onClick={() => requestSync(0)} className="text-green-800 underline">
        Sync now
      </button>
    </main>
  );
}