import { useState, type FormEvent } from 'react';
import { db } from '../db/db';
import { formatNaira, nairaToKobo } from '../db/money';
import { CARD, EYEBROW, FIELD, MUTED, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

interface Saved { opening: number; taken: number; counted: number }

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
    <form onSubmit={check} className={`${CARD} flex flex-col gap-4 p-4`}>
      <div>
        <h2 className={EYEBROW}>Cash check</h2>
        <div className="mt-2 grid grid-cols-2 gap-2.5 text-center">
          {([['Cash in', cashIn], ['Cash spent', cashOut]] as const).map(([k, v]) => (
            <div key={k} className="rounded-[14px] bg-[#1D2A22]/[0.05] p-2.5 dark:bg-white/[0.07]">
              <span className={`block text-[12px] font-semibold ${MUTED}`}>{k}</span>
              <span className="block font-extrabold tabular-nums">{formatNaira(v)}</span>
            </div>
          ))}
        </div>
      </div>
      {([
        ['Cash you started the day with (₦)', opening, setOpening],
        ['Cash you removed, for yourself or the bank (₦)', taken, setTaken],
        ['Cash you counted now (₦)', counted, setCounted],
      ] as const).map(([label, value, set]) => (
        <label key={label} className="flex flex-col gap-1.5">
          <span className={`text-[13px] font-semibold ${MUTED}`}>{label}</span>
          <input inputMode="decimal" value={value} onChange={(e) => set(e.target.value)} className={FIELD} />
        </label>
      ))}
      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
      <button type="submit" className={PRIMARY}>Check my cash</button>
      {saved && (
        <p role="status" className={`rounded-[16px] p-3.5 font-semibold ${gap === 0
          ? 'bg-[#DDF0E2] text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]'
          : 'bg-[#FDE7E3] text-[#A12A1D] dark:bg-[#3A1612] dark:text-[#FFB4A8]'}`}>
          You counted {formatNaira(saved.counted)}. Expected {formatNaira(expected)}.{' '}
          {gap === 0 ? 'It balances.' : gap < 0 ? `${formatNaira(-gap)} is missing.` : `${formatNaira(gap)} extra.`}
        </p>
      )}
    </form>
  );
}
