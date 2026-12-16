import { useState, type FormEvent } from 'react';
import { db } from '../db/db';
import { formatNaira, nairaToKobo } from '../db/money';
import { useLive } from '../lib/useBusinessData';

interface Saved { opening: number; taken: number; counted: number }

const box = 'rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg';

export default function CashCheck({ businessId, date }: { businessId: string; date: string }) {
  const key = `cash_check:${businessId}:${date}`;
  const data = useLive(async () => {
    const today = <T extends { occurred_on: string; deleted_at?: string | null }>(rows: T[]) =>
      rows.filter((r) => r.occurred_on === date && !r.deleted_at);
    const payments = today(await db.payments.where('business_id').equals(businessId).toArray());
    const expenses = today(await db.expenses.where('business_id').equals(businessId).toArray());
    const purchases = today(await db.purchases.where('business_id').equals(businessId).toArray());
    const cashIn = payments.filter((p) => p.method === 'cash').reduce((a, p) => a + p.amount_kobo, 0);
    // An expense with no method recorded is counted as cash.
    const cashOut = expenses.filter((e) => !e.method || e.method === 'cash').reduce((a, e) => a + e.amount_kobo, 0)
      + purchases.filter((p) => p.method === 'cash').reduce((a, p) => a + p.total_kobo, 0);
    const saved = (await db.meta.get(key))?.value;
    return { cashIn, cashOut, saved: saved ? (JSON.parse(saved) as Saved) : null };
  }, null, [businessId, date]);

  const [opening, setOpening] = useState('');
  const [taken, setTaken] = useState('');
  const [counted, setCounted] = useState('');
  const [error, setError] = useState('');

  if (!data) return null;
  const { cashIn, cashOut, saved } = data;

  async function check(e: FormEvent) {
    e.preventDefault();
    const o = nairaToKobo(opening || '0');
    const t = nairaToKobo(taken || '0');
    const c = nairaToKobo(counted);
    if (o === null || t === null || c === null) return setError('Enter the amounts as numbers.');
    setError('');
    await db.meta.put({ key, value: JSON.stringify({ opening: o, taken: t, counted: c }) });
  }

  const expected = saved ? saved.opening + cashIn - cashOut - saved.taken : 0;
  const gap = saved ? saved.counted - expected : 0;

  return (
    <form onSubmit={check} className="flex flex-col gap-3 rounded-2xl border border-[#E3EAE1] bg-white p-4">
      <h2 className="text-lg font-semibold">Cash check</h2>
      <p className="text-sm text-gray-600">
        Cash received today: {formatNaira(cashIn)}. Cash spent: {formatNaira(cashOut)}.
      </p>
      {([
        ['Cash you started the day with (₦)', opening, setOpening],
        ['Cash you removed, for yourself or the bank (₦)', taken, setTaken],
        ['Cash you counted now (₦)', counted, setCounted],
      ] as const).map(([label, value, set]) => (
        <label key={label} className="flex flex-col gap-1">
          {label}
          <input inputMode="decimal" value={value} onChange={(e) => set(e.target.value)} className={box} />
        </label>
      ))}
      {error && <p role="alert" className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
      <button type="submit" className="rounded-2xl bg-[#14653A] p-3 text-lg font-semibold text-white">Check my cash</button>
      {saved && (
        <p role="status" className={`rounded-2xl p-3 font-semibold ${gap === 0 ? 'bg-green-100 text-green-900' : 'bg-red-100 text-red-900'}`}>
          You counted {formatNaira(saved.counted)}. Expected {formatNaira(expected)}.{' '}
          {gap === 0 ? 'It balances.' : gap < 0 ? `${formatNaira(-gap)} is missing.` : `${formatNaira(gap)} extra.`}
        </p>
      )}
    </form>
  );
}
