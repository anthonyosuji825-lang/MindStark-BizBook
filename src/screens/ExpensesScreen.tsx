import { useState } from 'react';
import { db } from '../db/db';
import { addDrawing, addExpense, undoExpense, visibleExpenses } from '../db/expenses';
import { formatNaira, nairaToKobo } from '../db/money';
import type { Expense } from '../db/types';
import { expenseCategoriesFor } from '../lib/expenseCategories';
import { useLive } from '../lib/useBusinessData';

export default function ExpensesScreen({
  businessId, businessType, onBack,
}: {
  businessId: string;
  businessType: string;
  onBack: () => void;
}) {
  const categories = expenseCategoriesFor(businessType);
  const recent = useLive<Expense[]>(
    async () =>
      visibleExpenses(await db.expenses.where('business_id').equals(businessId).toArray()).slice(0, 15),
    [],
    [businessId],
  );

  const [amount, setAmount] = useState('');
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherName, setOtherName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Expense | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function readAmount(): number | null {
    const kobo = nairaToKobo(amount);
    if (kobo === null || kobo <= 0) {
      setError('Type the amount first, for example 2000.');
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

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm lg:max-w-3xl lg:p-8 flex-col gap-4 p-5 pb-10">
      <header className="-mx-5 -mt-5 flex items-center justify-between gap-3 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <h1 className="text-2xl font-bold">Expenses</h1>
        <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-[#7FB595] px-3">
          Back
        </button>
      </header>

      <label className="flex flex-col gap-1 text-lg">
        How much did you spend? (₦)
        <input
          inputMode="decimal"
          autoFocus
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="rounded-xl border border-[#B9C6B8] bg-white p-4 text-3xl font-bold"
        />
      </label>

      <p className="text-lg font-semibold">What was it for? Tap one:</p>
      <div className="grid grid-cols-2 gap-2">
        {categories.map((c) => (
          <button key={c} type="button" onClick={() => void save(c)}
            className="rounded-2xl border border-[#D5DED3] bg-white p-4 text-left font-semibold text-green-900 active:bg-green-100">
            {c}
          </button>
        ))}
        <button type="button" onClick={() => setOtherOpen(true)}
          className="rounded-xl border border-[#B9C6B8] bg-white p-4 text-left font-semibold">
          Something else…
        </button>
      </div>

      {otherOpen && (
        <div className="flex flex-col gap-2 rounded-2xl border border-[#D5DED3] bg-white p-3">
          <input placeholder="What was it for?" value={otherName} onChange={(e) => setOtherName(e.target.value)}
            className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg" />
          <button type="button" onClick={() => void save(otherName)}
            className="rounded-2xl bg-[#14653A] p-3 font-semibold text-white">
            Save expense
          </button>
        </div>
      )}

      {error && <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
      {note && <p className="rounded-2xl bg-green-100 p-3 text-green-900">{note}</p>}
      {saved && (
        <p className="flex items-center justify-between rounded-2xl bg-green-100 p-3 text-green-900">
          <span>Saved {formatNaira(saved.amount_kobo)}: {saved.category}</span>
          <button type="button" onClick={() => void undo(saved)} className="font-semibold underline">
            Undo
          </button>
        </p>
      )}

      <button type="button" onClick={() => void tookForMyself()}
        className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-left">
        I took this money or goods for myself
        <span className="block text-sm text-gray-500">Not an expense. It will not reduce your profit.</span>
      </button>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Recent expenses</h2>
        {recent.length === 0 ? (
          <p className="text-gray-600">None yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {recent.map((e) => (
              <li key={e.id} className="flex items-center justify-between rounded-2xl border border-[#D5DED3] bg-white p-3">
                <span>
                  <span className="block">{e.category}</span>
                  <span className="block text-sm text-gray-500">{e.occurred_on}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-semibold">{formatNaira(e.amount_kobo)}</span>
                  <button type="button" onClick={() => void undo(e)} className="text-sm text-red-700 underline">
                    Undo
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}