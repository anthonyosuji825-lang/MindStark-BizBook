import PageHeader from '../components/PageHeader';
import Icon from '../components/Icon';
import { Tile } from '../components/ItemCards';
import { friendlyDate } from '../lib/friendlyDate';
import { useState } from 'react';
import { db, todayLagos } from '../db/db';
import { addDrawing, addExpense, undoExpense, visibleExpenses } from '../db/expenses';
import { formatNaira, nairaToKobo } from '../db/money';
import type { Expense } from '../db/types';
import { expenseCategoriesFor } from '../lib/expenseCategories';
import { useLive } from '../lib/useBusinessData';

const PAPER_EDGE = 'border border-[#E4DFCF] bg-[#FFFDF8] dark:border-[#2A3A30] dark:bg-[#18221C]';
const SHADOW = 'shadow-[0_1px_2px_rgba(29,42,34,0.05),0_8px_18px_-12px_rgba(29,42,34,0.22)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_10px_20px_-12px_rgba(0,0,0,0.8)]';
const SHADOW_LG = 'shadow-[0_1px_2px_rgba(29,42,34,0.06),0_16px_32px_-16px_rgba(29,42,34,0.3)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_18px_34px_-14px_rgba(0,0,0,0.85)]';
const RULE = 'border-[#E4DFCF] dark:border-[#2A3A30]';
const MUTED = 'text-[#6A6F62] dark:text-[#9FAEA4]';
const GOOD = 'text-[#14653A] dark:text-[#8FD6AC]';
const QUICK = [500, 1000, 2000, 5000];

function Heading({ children }: { children: string }) {
  return <h2 className="mb-3 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#6A6F62] dark:text-[#9FAEA4]">{children}</h2>;
}

export default function ExpensesScreen({
  businessId, businessType, onBack,
}: {
  businessId: string;
  businessType: string;
  onBack: () => void;
}) {
  const categories = expenseCategoriesFor(businessType);
  const all = useLive<Expense[]>(
    async () => visibleExpenses(await db.expenses.where('business_id').equals(businessId).toArray()),
    [],
    [businessId],
  );
  const recent = all.slice(0, 15);
  const today = todayLagos();
  const monthStart = `${today.slice(0, 8)}01`;
  const thisMonth = all.filter((e) => e.occurred_on >= monthStart);
  const monthTotal = thisMonth.reduce((sum, e) => sum + e.amount_kobo, 0);
  const todayTotal = thisMonth.filter((e) => e.occurred_on === today).reduce((sum, e) => sum + e.amount_kobo, 0);
  const byCategory = [...thisMonth.reduce((m, e) => m.set(e.category, (m.get(e.category) ?? 0) + e.amount_kobo), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]).slice(0, 5);
  const days = recent.reduce<{ day: string; rows: Expense[]; total: number }[]>((acc, e) => {
    let g = acc[acc.length - 1];
    if (!g || g.day !== e.occurred_on) { g = { day: e.occurred_on, rows: [], total: 0 }; acc.push(g); }
    g.rows.push(e); g.total += e.amount_kobo;
    return acc;
  }, []);

  const [amount, setAmount] = useState('');
  const [shake, setShake] = useState(0);
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherName, setOtherName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Expense | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function readAmount(): number | null {
    const kobo = nairaToKobo(amount);
    if (kobo === null || kobo <= 0) {
      setError('Type the amount first, for example 2000.');
      setShake((n) => n + 1);
      return null;
    }
    return kobo;
  }

  async function save(category: string) {
    setError(null);
    setNote(null);
    const kobo = readAmount();
    if (kobo === null) return;
    try {
      const expense = await addExpense(businessId, category, kobo);
      setSaved(expense);
      setAmount('');
      setOtherOpen(false);
      setOtherName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function tookForMyself() {
    setError(null);
    setSaved(null);
    const kobo = readAmount();
    if (kobo === null) return;
    try {
      await addDrawing(businessId, kobo);
      setNote(`Saved: you took ${formatNaira(kobo)} for yourself. It is not counted as an expense.`);
      setAmount('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function undo(expense: Expense) {
    setError(null);
    try {
      await undoExpense(businessId, expense);
      if (saved?.id === expense.id) setSaved(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const ready = Number(amount) > 0;
  const tile = `flex min-h-[56px] items-center gap-2.5 rounded-[16px] border px-2.5 py-2 text-left transition active:scale-[0.98] ${
    ready ? 'border-[#14653A]/50 dark:border-[#8FD6AC]/50' : 'border-[#E4DFCF] dark:border-[#2A3A30]'
  } ${PAPER_EDGE} ${SHADOW}`;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col gap-4 p-4 pb-10 lg:max-w-4xl lg:p-8">
      <PageHeader title="Expenses" onBack={onBack} />

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
        <div className="flex flex-col gap-4">
          <section className={`${PAPER_EDGE} ${SHADOW_LG} rounded-[22px] p-4`}>
            <label htmlFor="spend" className={`text-[11px] font-extrabold uppercase tracking-[0.14em] ${MUTED}`}>How much did you spend?</label>
            <div key={shake} className={`mt-2 flex items-center gap-2 rounded-[16px] border border-[#B9C6B8] bg-white px-4 transition focus-within:border-[#14653A] focus-within:ring-4 focus-within:ring-[#14653A]/15 dark:focus-within:ring-[#8FD6AC]/25 ${shake > 0 ? 'bb-shake' : ''}`}>
              <span aria-hidden="true" className="text-[34px] font-extrabold text-[#6A6F62]">₦</span>
              <input id="spend" inputMode="decimal" autoFocus placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)}
                className="h-[68px] min-w-0 flex-1 bg-transparent text-[40px] font-extrabold tabular-nums text-black outline-none placeholder:text-[#B9C6B8]" />
              {amount && (
                <button type="button" aria-label="Clear amount" onClick={() => setAmount('')}
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#1D2A22]/[0.07] text-xl leading-none text-[#4F5648] dark:bg-white/10 dark:text-white/70">×</button>
              )}
            </div>
            <div className="mt-2.5 grid grid-cols-4 gap-2">
              {QUICK.map((n) => (
                <button key={n} type="button" onClick={() => setAmount(String((Number(amount) || 0) + n))}
                  className={`min-h-10 rounded-full bg-[#14653A]/10 px-1 text-[13px] font-bold tabular-nums transition active:scale-95 dark:bg-[#8FD6AC]/12 ${GOOD}`}>
                  +{n.toLocaleString('en-NG')}
                </button>
              ))}
            </div>

            <p className={`mb-2.5 mt-5 text-[13px] font-semibold ${MUTED}`}>What was it for? Tap one and it saves.</p>
            <div className="grid grid-cols-2 gap-2.5">
              {categories.map((c) => (
                <button key={c} type="button" onClick={() => void save(c)} className={tile}>
                  <Tile name={c} size={32} />
                  <span className="min-w-0 flex-1 text-[14px] font-semibold leading-tight">{c}</span>
                </button>
              ))}
              <button type="button" onClick={() => setOtherOpen(true)}
                className={`${categories.length % 2 === 0 ? 'col-span-2' : ''} flex min-h-[56px] items-center justify-center gap-2 rounded-[16px] border border-dashed border-[#B9C6B8] px-3 text-[15px] font-semibold text-[#14653A] transition active:scale-[0.98] dark:text-[#8FD6AC]`}>
                <Icon name="plus" size={18} />Something else
              </button>
            </div>

            {otherOpen && (
              <div className="mt-3 flex flex-col gap-2.5 rounded-[16px] bg-[#F6F3EA] p-3 dark:bg-[#141D17]">
                <input autoFocus aria-label="What was it for?" placeholder="What was it for?" value={otherName} onChange={(e) => setOtherName(e.target.value)}
                  className="h-12 rounded-[14px] border border-[#B9C6B8] bg-white px-3.5 text-lg font-semibold text-black outline-none focus:border-[#14653A] focus:ring-4 focus:ring-[#14653A]/15" />
                <div className="flex gap-2">
                  <button type="button" onClick={() => void save(otherName)}
                    className="min-h-12 flex-1 rounded-2xl bg-gradient-to-br from-[#14653A] to-[#0F4A2C] font-bold text-white shadow-[0_10px_20px_-10px_rgba(15,74,44,0.75)] active:scale-[0.98]">Save expense</button>
                  <button type="button" onClick={() => setOtherOpen(false)}
                    className="min-h-12 rounded-2xl border border-[#B9C6B8] bg-white px-5 font-semibold">Cancel</button>
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="mt-4 flex items-start gap-2.5 rounded-[16px] bg-[#FFF4DC] p-3.5 text-[0.95rem] text-[#7A4B00]">
                <span className="mt-0.5 shrink-0"><Icon name="alert" size={20} /></span>{error}
              </p>
            )}
            {note && (
              <p role="status" className="mt-4 flex items-start gap-2.5 rounded-[16px] bg-[#E6F2E9] p-3.5 text-[0.95rem] text-[#14653A]">
                <span className="mt-0.5 shrink-0"><Icon name="check" size={20} /></span>{note}
              </p>
            )}
            {saved && (
              <p role="status" className="mt-4 flex items-center justify-between gap-3 rounded-[16px] bg-[#E6F2E9] p-3 pl-3.5 text-[#14653A]">
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="shrink-0"><Icon name="check" size={20} /></span>
                  <span className="min-w-0 truncate font-semibold">Saved {formatNaira(saved.amount_kobo)} · {saved.category}</span>
                </span>
                <button type="button" onClick={() => void undo(saved)}
                  className="flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-[#14653A]/30 px-3 text-[13px] font-bold">
                  <Icon name="undo" size={14} />Undo
                </button>
              </p>
            )}
          </section>

          <button type="button" onClick={() => void tookForMyself()}
            className={`${PAPER_EDGE} ${SHADOW} flex min-h-[68px] items-center gap-3.5 rounded-[18px] p-3.5 text-left transition active:scale-[0.99] active:bg-[#F6F3EA] dark:active:bg-[#1D2A22]`}>
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#1D2A22]/[0.06] text-[#1D2A22]/70 dark:bg-white/10 dark:text-white/70"><Icon name="user" size={22} /></span>
            <span>
              <span className="block font-bold">I took this for myself</span>
              <span className={`block text-[13px] ${MUTED}`}>Not an expense. It will not reduce your profit.</span>
            </span>
          </button>
        </div>

        <div className="flex flex-col gap-4">
          {monthTotal > 0 && (
            <section className={`${PAPER_EDGE} ${SHADOW} rounded-[20px] p-4`}>
              <Heading>Spent this month</Heading>
              <div className="flex items-end justify-between gap-3">
                <p className="text-[30px] font-extrabold leading-none tabular-nums">{formatNaira(monthTotal)}</p>
                <p className={`pb-0.5 text-[13px] font-semibold ${MUTED}`}>Today <span className="font-extrabold tabular-nums text-[#1D2A22] dark:text-[#EAF2EC]">{formatNaira(todayTotal)}</span></p>
              </div>
              <ul className={`mt-4 flex flex-col gap-3 border-t pt-4 ${RULE}`}>
                {byCategory.map(([name, kobo]) => (
                  <li key={name}>
                    <span className="flex items-baseline justify-between gap-3 text-[15px]">
                      <span className="min-w-0 truncate font-semibold">{name}</span>
                      <span className="shrink-0 font-bold tabular-nums">{formatNaira(kobo)}</span>
                    </span>
                    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[#14653A]/10 dark:bg-[#8FD6AC]/15">
                      <span className="block h-full rounded-full bg-gradient-to-r from-[#14653A] to-[#2C9A62] dark:from-[#5FBF8A] dark:to-[#8FD6AC]"
                        style={{ width: `${Math.max(4, Math.round((kobo / byCategory[0][1]) * 100))}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <Heading>Recent expenses</Heading>
            {recent.length === 0 ? (
              <div className={`${PAPER_EDGE} ${SHADOW} flex flex-col items-center gap-1 rounded-[20px] px-4 py-8 text-center`}>
                <span className="flex size-12 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name="expense" size={24} /></span>
                <span className="mt-2 font-extrabold">No expenses yet</span>
                <span className={`text-[13px] ${MUTED}`}>Type an amount above and tap what it was for.</span>
              </div>
            ) : (
              <div className={`${PAPER_EDGE} ${SHADOW} overflow-hidden rounded-[20px]`}>
                {days.map((d, i) => (
                  <div key={d.day}>
                    <div className={`flex items-baseline gap-2 border-b bg-[#F6F3EA] px-3.5 py-2 dark:bg-[#141D17] ${RULE} ${i > 0 ? 'border-t' : ''}`}>
                      <span className="text-[11px] font-extrabold uppercase tracking-[0.12em]">{friendlyDate(d.day, today)}</span>
                      <span aria-hidden="true" className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-[#BDB7A3] dark:border-[#4A5E51]" />
                      <span className={`text-[13px] font-bold tabular-nums ${MUTED}`}>{formatNaira(d.total)}</span>
                    </div>
                    <ul>
                      {d.rows.map((e) => (
                        <li key={e.id} className={`flex min-h-[68px] items-center gap-3 border-b px-3.5 py-2.5 last:border-b-0 ${RULE}`}>
                          <Tile name={e.category} size={40} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-bold">{e.category}</span>
                            <span className={`text-[12px] tabular-nums ${MUTED}`}>{new Date(e.created_at).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}</span>
                          </span>
                          <span className="flex flex-col items-end gap-1">
                            <span className="text-[17px] font-extrabold tabular-nums">{formatNaira(e.amount_kobo)}</span>
                            <button type="button" onClick={() => void undo(e)} aria-label={`Undo ${e.category}`}
                              className="flex min-h-8 items-center gap-1 rounded-full border border-[#E4DFCF] px-2.5 text-[12px] font-semibold text-[#A12A1D] transition active:bg-[#FFE7E3] dark:border-[#2A3A30] dark:text-[#FFB4A8]">
                              <Icon name="undo" size={12} />Undo
                            </button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
