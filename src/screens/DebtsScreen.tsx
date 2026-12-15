import { useState } from 'react';
import { db } from '../db/db';
import {
  customerBalances, logReminder, recordDebtPayment, reminderMessage,
  updateCustomerPhone, whatsappLink, writeOffDebt,
} from '../db/debts';
import { formatNaira, nairaToKobo } from '../db/money';
import type { Customer, Kobo, PaymentMethod } from '../db/types';
import { koboToInput, useCustomers, useLive } from '../lib/useBusinessData';

interface HistoryRow {
  id: string;
  kind: 'sale' | 'payment' | 'writeoff';
  amount: Kobo;
  date: string;
  at: string;
}

const METHODS: { key: PaymentMethod; label: string }[] = [
  { key: 'cash', label: 'Cash' },
  { key: 'transfer', label: 'Transfer' },
  { key: 'pos', label: 'POS' },
];

const KIND_LABEL = { sale: 'Bought on credit', payment: 'Paid', writeoff: 'Written off' } as const;

export default function DebtsScreen({ canWriteOff = true,
  businessId, businessName, onBack,
}: {
  canWriteOff?: boolean;
  businessId: string;
  businessName: string;
  onBack: () => void;
}) {
  const customers = useCustomers(businessId);
  const balances = useLive(() => customerBalances(businessId), new Map<string, Kobo>(), [businessId]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selected = customers.find((c) => c.id === selectedId) ?? null;
  if (selected) {
    return (
      <CustomerDetail
        canWriteOff={canWriteOff}
        businessId={businessId}
        businessName={businessName}
        customer={selected}
        balance={balances.get(selected.id) ?? 0}
        onBack={() => setSelectedId(null)}
      />
    );
  }

  const owing = customers
    .filter((c) => (balances.get(c.id) ?? 0) > 0)
    .sort((a, b) => (balances.get(b.id) ?? 0) - (balances.get(a.id) ?? 0));
  const paidUp = customers.filter((c) => (balances.get(c.id) ?? 0) <= 0);
  const totalOwed = owing.reduce((sum, c) => sum + (balances.get(c.id) ?? 0), 0);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm lg:max-w-3xl lg:p-8 flex-col gap-4 p-5 pb-10">
      <header className="-mx-5 -mt-5 flex items-center justify-between gap-3 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <h1 className="text-2xl font-bold">Who owes me</h1>
        <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-[#7FB595] px-3">
          Back
        </button>
      </header>

      <section className="rounded-2xl border border-[#D5DED3] bg-white p-4">
        <p className="text-gray-600">Total owed to you</p>
        <p className="text-4xl font-extrabold text-amber-800">{formatNaira(totalOwed)}</p>
      </section>

      {owing.length === 0 ? (
        <p className="text-gray-600">Nobody owes you right now.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {owing.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => setSelectedId(c.id)}
                className="flex w-full justify-between rounded-xl border border-[#B9C6B8] bg-white p-4 text-left text-lg">
                <span className="font-semibold">{c.name}</span>
                <span className="font-semibold text-amber-800">{formatNaira(balances.get(c.id) ?? 0)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {paidUp.length > 0 && (
        <section>
          <h2 className="mb-2 mt-2 text-lg font-semibold text-gray-600">Paid up</h2>
          <ul className="flex flex-col gap-2">
            {paidUp.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setSelectedId(c.id)}
                  className="w-full rounded-2xl border border-[#D5DED3] bg-white p-3 text-left text-gray-700">
                  {c.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function CustomerDetail({
  businessId, businessName, customer, balance, onBack, canWriteOff,
}: {
  canWriteOff: boolean;
  businessId: string;
  businessName: string;
  customer: Customer;
  balance: Kobo;
  onBack: () => void;
}) {
  const history = useLive<HistoryRow[]>(
    async () => {
      const [sales, payments, writeOffs] = await Promise.all([
        db.sales.where('customer_id').equals(customer.id).toArray(),
        db.payments.where('customer_id').equals(customer.id).toArray(),
        db.debt_write_offs.where('customer_id').equals(customer.id).toArray(),
      ]);
      const rows: HistoryRow[] = [
        ...sales.filter((s) => !s.deleted_at).map((s) => ({
          id: s.id, kind: 'sale' as const, amount: s.total_kobo, date: s.occurred_on, at: s.created_at,
        })),
        ...payments.filter((p) => !p.deleted_at).map((p) => ({
          id: p.id, kind: 'payment' as const, amount: p.amount_kobo, date: p.occurred_on, at: p.created_at,
        })),
        ...writeOffs.filter((w) => !w.deleted_at).map((w) => ({
          id: w.id, kind: 'writeoff' as const, amount: w.amount_kobo, date: w.occurred_on, at: w.created_at,
        })),
      ];
      return rows.sort((a, b) => b.at.localeCompare(a.at));
    },
    [],
    [customer.id],
  );

  const [phoneText, setPhoneText] = useState(customer.phone ?? '');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [showWriteOff, setShowWriteOff] = useState(false);
  const [woAmount, setWoAmount] = useState(koboToInput(balance));
  const [woReason, setWoReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const message = reminderMessage(customer.name, businessName, balance);
  const link = customer.phone ? whatsappLink(customer.phone, message) : null;

  async function run(action: () => Promise<void>, done: string) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await action();
      setNote(done);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function payNow() {
    const kobo = nairaToKobo(amount);
    if (kobo === null) return setError('Enter the amount as a number, for example 5000.');
    void run(async () => {
      await recordDebtPayment(businessId, customer.id, kobo, method);
      setAmount('');
    }, 'Payment saved.');
  }

  function writeOff() {
    const kobo = nairaToKobo(woAmount);
    if (kobo === null) return setError('Enter the amount as a number.');
    void run(async () => {
      await writeOffDebt(businessId, customer.id, kobo, woReason);
      setShowWriteOff(false);
    }, 'Written off. It now counts as a loss.');
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm lg:max-w-3xl lg:p-8 flex-col gap-4 p-5 pb-10">
      <header className="-mx-5 -mt-5 flex items-center justify-between gap-3 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <h1 className="text-2xl font-bold">{customer.name}</h1>
        <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-[#7FB595] px-3">
          Back
        </button>
      </header>

      <section className="rounded-2xl border border-[#D5DED3] bg-white p-4">
        <p className="text-gray-600">{balance > 0 ? 'Owes you' : 'Owes you nothing'}</p>
        <p className={`text-4xl font-extrabold ${balance > 0 ? 'text-amber-800' : 'text-green-800'}`}>
          {formatNaira(Math.max(balance, 0))}
        </p>
      </section>

      {error && <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
      {note && <p className="rounded-2xl bg-green-100 p-3 text-green-900">{note}</p>}

      {balance > 0 && (
        <section className="flex flex-col gap-3 rounded-2xl border border-[#D5DED3] bg-white p-4">
          <h2 className="text-lg font-semibold">Remind on WhatsApp</h2>
          {customer.phone && link ? (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void logReminder(businessId, customer.id, message)}
              className="rounded-2xl bg-[#14653A] p-4 text-center text-lg font-semibold text-white"
            >
              Send reminder
            </a>
          ) : (
            <>
              <p className="text-gray-600">
                {customer.phone ? 'That phone number does not look right.' : 'Add their phone number first.'}
              </p>
              <input
                inputMode="tel"
                placeholder="e.g. 0803 123 4567"
                value={phoneText}
                onChange={(e) => setPhoneText(e.target.value)}
                className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg"
              />
              <button type="button" disabled={busy}
                onClick={() => void run(() => updateCustomerPhone(customer, phoneText), 'Phone number saved.')}
                className="rounded-2xl border border-[#14653A] bg-white p-3 font-semibold text-green-800">
                Save number
              </button>
            </>
          )}
        </section>
      )}

      {balance > 0 && (
        <section className="flex flex-col gap-3 rounded-2xl border border-[#D5DED3] bg-white p-4">
          <h2 className="text-lg font-semibold">They paid me</h2>
          <input
            inputMode="decimal"
            placeholder="Amount (₦)"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg"
          />
          <button type="button" onClick={() => setAmount(koboToInput(balance))} className="text-left text-green-800 underline">
            Paid everything ({formatNaira(balance)})
          </button>
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map((m) => (
              <button key={m.key} type="button" onClick={() => setMethod(m.key)}
                className={`min-h-11 rounded-xl border p-2 ${method === m.key ? 'border-[#14653A] bg-[#DDF0E2] font-semibold ring-1 ring-[#14653A]' : 'border-[#B9C6B8] bg-white'}`}>
                {m.label}
              </button>
            ))}
          </div>
          <button type="button" disabled={busy} onClick={payNow}
            className="rounded-2xl bg-[#14653A] p-4 text-lg font-semibold text-white disabled:opacity-60">
            Save payment
          </button>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-lg font-semibold">History</h2>
        {history.length === 0 ? (
          <p className="text-gray-600">Nothing yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {history.map((h) => (
              <li key={h.id} className="flex justify-between rounded-2xl border border-[#D5DED3] bg-white p-3">
                <span>
                  <span className="block">{KIND_LABEL[h.kind]}</span>
                  <span className="block text-sm text-gray-500">{h.date}</span>
                </span>
                <span className={`font-semibold ${h.kind === 'sale' ? 'text-amber-800' : 'text-green-800'}`}>
                  {h.kind === 'sale' ? '+' : '−'}{formatNaira(h.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {balance > 0 && (
        <section className="flex flex-col gap-3">
          {!showWriteOff ? (
            (canWriteOff ? <button type="button" onClick={() => setShowWriteOff(true)} className="text-left text-red-700 underline">
              Give up on this debt…
            </button> : null)
          ) : (
            <div className="flex flex-col gap-3 rounded-2xl border border-red-300 bg-white p-4">
              <p className="font-semibold text-red-800">
                This counts as a loss in your profit report. Only do it if you will not collect it.
              </p>
              <input inputMode="decimal" value={woAmount} onChange={(e) => setWoAmount(e.target.value)}
                className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg" />
              <input placeholder="Why? (optional)" value={woReason} onChange={(e) => setWoReason(e.target.value)}
                className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg" />
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={writeOff}
                  className="flex-1 rounded-2xl bg-red-700 p-3 font-semibold text-white disabled:opacity-60">
                  Write it off
                </button>
                <button type="button" onClick={() => setShowWriteOff(false)} className="rounded-xl border border-[#B9C6B8] bg-white px-4">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </main>
  );
}