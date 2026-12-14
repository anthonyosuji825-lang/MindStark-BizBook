import { useState, type FormEvent } from 'react';
import Picker from '../components/Picker';
import { addCustomer, recordSale } from '../db/actions';
import { balanceOf, whatsappLink } from '../db/debts';
import { db, saveRow, stamp, todayLagos } from '../db/db';
import { formatNaira, nairaToKobo } from '../db/money';
import type { Business, Customer, Job, Payment, PaymentMethod } from '../db/types';
import { templateKey } from '../lib/businessTypes';
import { useCustomers, useItems, useLive } from '../lib/useBusinessData';

const box = 'rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg';
const primary = 'rounded-2xl bg-[#14653A] p-3 text-lg font-semibold text-white disabled:opacity-60';
const METHODS: PaymentMethod[] = ['cash', 'transfer', 'pos'];
const STATUS: Record<string, string> = { received: 'Received', ready: 'Ready', collected: 'Collected' };

export default function JobsScreen({ business, onBack }: { business: Business; onBack: () => void }) {
  const items = useItems(business.id);
  const customers = useCustomers(business.id);
  const [tab, setTab] = useState('received');
  const [adding, setAdding] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [deposit, setDeposit] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [due, setDue] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const jobs = useLive(async () => {
    const rows = (await db.jobs.where('business_id').equals(business.id).toArray()).filter((j) => !j.deleted_at);
    const list = await Promise.all(rows.map(async (job) => {
      const sale = job.sale_id ? await db.sales.get(job.sale_id) : undefined;
      const paid = (await db.payments.where('business_id').equals(business.id)
        .filter((p) => p.sale_id === job.sale_id && !p.deleted_at).toArray())
        .reduce((a, p) => a + p.amount_kobo, 0);
      const cancelled = !!job.sale_id && (await db.sales.where('business_id').equals(business.id)
        .filter((s) => s.reverses_id === job.sale_id).count()) > 0;
      // Never ask for more than the customer still owes overall.
      const owes = job.customer_id ? await balanceOf(job.customer_id) : 0;
      const balance = Math.max(0, Math.min((sale?.total_kobo ?? 0) - paid, owes));
      const customer = job.customer_id ? await db.customers.get(job.customer_id) : undefined;
      return { job, customer, balance, cancelled };
    }));
    return list.sort((a, b) => (a.job.due_on ?? '9999').localeCompare(b.job.due_on ?? '9999'));
  }, [], [business.id]);

  async function add(e: FormEvent) {
    e.preventDefault();
    const item = items.find((i) => i.id === itemId);
    const quantity = Number(qty);
    const unit = nairaToKobo(price);
    const paid = nairaToKobo(deposit || '0');
    if (!customerId && !name.trim()) return setError('Choose a customer or enter a new name.');
    if (!item || !(quantity > 0) || unit === null || paid === null) return setError('Choose the work, then check the number, price and deposit.');
    setBusy(true);
    setError('');
    try {
      await db.transaction('rw', [db.customers, db.sales, db.sale_lines, db.stock_movements, db.payments, db.jobs, db.outbox, db.meta], async () => {
        const who = customerId || (await addCustomer(business.id, name, phone)).id;
        const sale = await recordSale(business.id, {
          lines: [{ item, quantity, unit_price_kobo: unit }], customerId: who, paid_kobo: paid, method,
        });
        const type = templateKey(business.business_type);
        await saveRow('jobs', await stamp<Job>(business.id, {
          customer_id: who, sale_id: sale.id,
          job_type: type === 'laundry' ? 'laundry' : type === 'tailor' ? 'tailoring' : 'other',
          status: 'received', ticket_no: null, description: `${quantity} × ${item.name}${notes.trim() ? `. ${notes.trim()}` : ''}`,
          details: {}, scheduled_at: null, due_on: due || null, collected_at: null,
        }));
      });
      setCustomerId(''); setName(''); setPhone(''); setItemId(''); setQty('1');
      setPrice(''); setDeposit(''); setDue(''); setNotes(''); setAdding(false); setTab('received');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const update = (job: Job, change: Partial<Job>) =>
    db.transaction('rw', [db.jobs, db.outbox], () => saveRow('jobs', { ...job, ...change }));

  async function collect(job: Job, balance: number, how: PaymentMethod | null) {
    await db.transaction('rw', [db.jobs, db.payments, db.outbox, db.meta], async () => {
      if (how && balance > 0) {
        await saveRow('payments', await stamp<Payment>(business.id, {
          customer_id: job.customer_id, sale_id: job.sale_id, amount_kobo: balance,
          method: how, occurred_on: todayLagos(), reverses_id: null, note: 'Paid on collection',
        }));
      }
      await saveRow('jobs', { ...job, status: 'collected', collected_at: new Date().toISOString() });
    });
  }

  const readyLink = (c: Customer | undefined) => c?.phone
    ? whatsappLink(c.phone, `Hello ${c.name}, your order at ${business.name} is ready for collection. Thank you.`)
    : null;

  const choice = (on: boolean) =>
    `min-h-11 rounded-xl border px-2 ${on ? 'border-[#14653A] bg-[#DDF0E2] font-semibold' : 'border-[#B9C6B8] bg-white'}`;
  const shown = jobs.filter((j) => j.job.status === tab);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col gap-4 p-5 pb-10 lg:max-w-3xl lg:p-8">
      <header className="-mx-5 -mt-5 flex items-center justify-between gap-3 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <h1 className="text-2xl font-bold">Jobs</h1>
        <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-[#7FB595] px-3">Back</button>
      </header>

      {!adding ? (
        <button type="button" onClick={() => setAdding(true)} className={primary}>New job</button>
      ) : (
        <form onSubmit={add} className="flex flex-col gap-3 rounded-2xl border border-[#D5DED3] bg-white p-4">
          <Picker label="Customer" placeholder="Choose a customer" value={customerId} options={customers} onPick={setCustomerId} />
          {!customerId && (
            <div className="grid grid-cols-2 gap-2">
              <input aria-label="New customer name" placeholder="Or new name" value={name} onChange={(e) => setName(e.target.value)} className={`${box} min-w-0`} />
              <input aria-label="New customer phone" placeholder="Phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={`${box} min-w-0`} />
            </div>
          )}
          {items.length === 0 ? (
            <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">Add your services on Items and stock first.</p>
          ) : (
            <Picker label="Work to do" placeholder="Choose a service or item" value={itemId} options={items}
              onPick={(id) => {
                setItemId(id);
                const found = items.find((i) => i.id === id);
                setPrice(found ? String(found.sell_price_kobo / 100) : '');
              }} />
          )}
          {([['How many', qty, setQty, 'decimal'], ['Price each (₦)', price, setPrice, 'decimal'],
            ['Deposit paid now (₦)', deposit, setDeposit, 'decimal']] as const).map(([label, value, set, mode]) => (
            <label key={label} className="flex flex-col gap-1">
              {label}
              <input inputMode={mode} value={value} onChange={(e) => set(e.target.value)} className={box} />
            </label>
          ))}
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map((m) => (
              <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)} className={choice(method === m)}>
                {m === 'pos' ? 'POS' : m === 'cash' ? 'Cash' : 'Transfer'}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1">
            Pickup date
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={box} />
          </label>
          <label className="flex flex-col gap-1">
            Notes (colour, measurements, marks)
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} className={box} />
          </label>
          {error && <p role="alert" className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
          <button type="submit" disabled={busy} className={primary}>Save job</button>
          <button type="button" onClick={() => setAdding(false)} className="min-h-11 underline">Cancel</button>
        </form>
      )}

      <div className="grid grid-cols-3 gap-2">
        {Object.entries(STATUS).map(([key, text]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} className={choice(tab === key)}>
            {text} ({jobs.filter((j) => j.job.status === key).length})
          </button>
        ))}
      </div>

      {shown.length === 0 && <p className="text-gray-600">No jobs here.</p>}

      <ul className="flex flex-col gap-3">
        {shown.map(({ job, customer, balance, cancelled }) => {
          const link = readyLink(customer);
          return (
            <li key={job.id} className="flex flex-col gap-2 rounded-2xl border border-[#D5DED3] bg-white p-4">
              <p className="flex justify-between gap-3">
                <span className="font-semibold">{customer?.name ?? 'Customer'}</span>
                {job.due_on && (
                  <span className={job.status !== 'collected' && job.due_on < todayLagos() ? 'font-semibold text-red-700' : ''}>
                    Due {job.due_on}
                  </span>
                )}
              </p>
              <p>{job.description}</p>
              {cancelled ? (
                <>
                  <p className="text-red-700">The sale for this job was cancelled.</p>
                  <button type="button" onClick={() => void update(job, { deleted_at: new Date().toISOString() })} className="min-h-11 underline">Remove job</button>
                </>
              ) : (
                <>
                  <p className="text-sm text-gray-600">{balance > 0 ? `Balance: ${formatNaira(balance)}` : 'Fully paid'}</p>
                  {job.status === 'received' && (
                    <button type="button" onClick={() => void update(job, { status: 'ready' })} className={primary}>Mark as ready</button>
                  )}
                  {job.status === 'ready' && (
                    <>
                      {link && (
                        <a href={link} target="_blank" rel="noreferrer" className="rounded-2xl border border-[#14653A] bg-white p-3 text-center font-semibold text-green-800">
                          Tell customer on WhatsApp
                        </a>
                      )}
                      {balance > 0 ? (
                        <>
                          <p className="text-sm">Collected and balance paid by:</p>
                          <div className="grid grid-cols-3 gap-2">
                            {METHODS.map((m) => (
                              <button key={m} type="button" onClick={() => void collect(job, balance, m)} className={choice(false)}>
                                {m === 'pos' ? 'POS' : m === 'cash' ? 'Cash' : 'Transfer'}
                              </button>
                            ))}
                          </div>
                          <button type="button" onClick={() => void collect(job, balance, null)} className="min-h-11 underline">
                            Collected, will pay later
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => void collect(job, 0, null)} className={primary}>Mark as collected</button>
                      )}
                    </>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
