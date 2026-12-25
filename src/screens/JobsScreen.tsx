import { useVocab } from '../lib/vocabulary';
import PageHeader from '../components/PageHeader';
import { useState, type FormEvent } from 'react';
import Icon from '../components/Icon';
import WhatsAppIcon from '../components/WhatsAppIcon';
import { Tile } from '../components/ItemCards';
import Picker from '../components/Picker';
import { addCustomer, recordSale } from '../db/actions';
import { balanceOf, creditLimitProblem, whatsappLink } from '../db/debts';
import { db, saveRow, stamp, todayLagos } from '../db/db';
import { formatNaira, nairaToKobo } from '../db/money';
import type { Business, Customer, Job, Payment, PaymentMethod } from '../db/types';
import { templateKey } from '../lib/businessTypes';
import { friendlyDate } from '../lib/friendlyDate';
import { CARD, FIELD, GHOST, MUTED, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useCustomers, useItems, useLive } from '../lib/useBusinessData';

const METHODS: PaymentMethod[] = ['cash', 'transfer', 'pos'];
const METHOD_LABEL: Record<PaymentMethod, string> = { cash: 'Cash', transfer: 'Transfer', pos: 'POS' };
const STATUS: Record<string, string> = { received: 'Received', ready: 'Ready', collected: 'Collected' };
const EMPTY: Record<string, string> = {
  received: 'No jobs waiting. Tap New job when someone drops work off.',
  ready: 'Nothing is ready for pickup yet.',
  collected: 'Nothing collected yet.',
};
const lbl = `text-[13px] font-semibold ${MUTED}`;
const SEGMENT = 'grid gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]';
const seg = (on: boolean) => `min-h-11 rounded-[11px] px-2 text-[14.5px] transition ${on
  ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
  : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`;

export default function JobsScreen({ business, canOverrideLimit = false, onBack }: { business: Business; canOverrideLimit?: boolean; onBack: () => void }) {
  const vocab = useVocab();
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
    if (customerId) {
      const problem = await creditLimitProblem(customerId, Math.round(quantity * unit) - paid);
      if (problem) {
        if (!canOverrideLimit) return setError(`${problem} Ask the owner or a manager to approve this job.`);
        if (!window.confirm(`${problem}\n\nTake the job on credit anyway?`)) return;
      }
    }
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

  const today = todayLagos();
  const shown = jobs.filter((j) => j.job.status === tab)
    .sort((x, y) => tab === 'collected' ? (y.job.collected_at ?? '').localeCompare(x.job.collected_at ?? '') : 0);
  const overdue = jobs.filter((j) => j.job.status !== 'collected' && !j.cancelled && j.job.due_on && j.job.due_on < today).length;

  function dueChip(job: Job) {
    if (!job.due_on) return null;
    if (job.status === 'collected') return <span className={`text-[13px] ${MUTED}`}>{friendlyDate(job.collected_at?.slice(0, 10) ?? job.due_on, today)}</span>;
    const late = job.due_on < today;
    const soon = job.due_on === today;
    const cls = late ? 'bg-[#FDE7E3] text-[#A12A1D] dark:bg-[#3A1612] dark:text-[#FFB4A8]'
      : soon ? 'bg-[#FFF4DC] text-[#7A4B00] dark:bg-[#3A2C0B] dark:text-[#FFD27A]'
        : 'bg-[#1D2A22]/[0.06] text-[#4F5648] dark:bg-white/10 dark:text-[#B4C3B9]';
    return <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[12.5px] font-bold ${cls}`}>{late ? 'Overdue · ' : 'Due '}{friendlyDate(job.due_on, today)}</span>;
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Jobs" onBack={onBack} />

      {!adding ? (
        <button type="button" onClick={() => setAdding(true)} className={PRIMARY}>
          <Icon name="plus" size={22} />New job
        </button>
      ) : (
        <form onSubmit={add} className={`${CARD} flex flex-col gap-4 p-4`}>
          <h2 className="text-[17px] font-extrabold">New job</h2>
          <Picker row label="Customer" placeholder="Choose a customer" value={customerId} options={customers} onPick={setCustomerId} />
          {!customerId && (
            <div className="grid grid-cols-2 gap-2">
              <input aria-label="New customer name" placeholder="Or new name" value={name} onChange={(e) => setName(e.target.value)} className={`${FIELD} min-w-0 !text-base`} />
              <input aria-label="New customer phone" placeholder="Phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={`${FIELD} min-w-0 !text-base`} />
            </div>
          )}
          {items.length === 0 ? (
            <p className={NOTE_WARN}>Add your services under {vocab.itemsAndStock} first.</p>
          ) : (
            <Picker row icon="items" label="Work to do" placeholder="Choose a service or item" value={itemId} options={items}
              onPick={(id) => {
                setItemId(id);
                const found = items.find((i) => i.id === id);
                setPrice(found ? String(found.sell_price_kobo / 100) : '');
              }} />
          )}
          <div className="grid grid-cols-2 gap-3">
            {([['How many', qty, setQty], ['Price each (₦)', price, setPrice]] as const).map(([label, value, set]) => (
              <label key={label} className="flex min-w-0 flex-col gap-1.5">
                <span className={lbl}>{label}</span>
                <input inputMode="decimal" value={value} onChange={(e) => set(e.target.value)} className={FIELD} />
              </label>
            ))}
          </div>
          <label className="flex flex-col gap-1.5">
            <span className={lbl}>Deposit paid now (₦)</span>
            <input inputMode="decimal" value={deposit} placeholder="0" onChange={(e) => setDeposit(e.target.value)} className={FIELD} />
          </label>
          <div className={`${SEGMENT} grid-cols-3`} role="group" aria-label="Deposit paid by">
            {METHODS.map((m) => (
              <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)} className={seg(method === m)}>{METHOD_LABEL[m]}</button>
            ))}
          </div>
          <label className="flex flex-col gap-1.5">
            <span className={lbl}>Pickup date</span>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={FIELD} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={lbl}>Notes (colour, measurements, marks)</span>
            <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${FIELD} !h-auto py-3`} />
          </label>
          {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={`${PRIMARY} !min-h-12 flex-1 !text-base`}>Save job</button>
            <button type="button" onClick={() => setAdding(false)} className={GHOST}>Cancel</button>
          </div>
        </form>
      )}

      {overdue > 0 && (
        <p className="flex items-center gap-2 rounded-[16px] bg-[#FDE7E3] px-3.5 py-2.5 text-[14px] font-semibold text-[#A12A1D] dark:bg-[#3A1612] dark:text-[#FFB4A8]">
          <Icon name="alert" size={18} />{overdue} {overdue === 1 ? 'job is' : 'jobs are'} past the pickup date
        </p>
      )}

      <div className={`${SEGMENT} grid-cols-3`} role="group" aria-label="Job status">
        {Object.entries(STATUS).map(([key, text]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} className={seg(tab === key)}>
            {text} {jobs.filter((j) => j.job.status === key).length}
          </button>
        ))}
      </div>

      {shown.length === 0 && <p className={`py-6 text-center ${MUTED}`}>{EMPTY[tab]}</p>}

      <ul className="flex flex-col gap-3">
        {shown.map(({ job, customer, balance, cancelled }) => {
          const link = readyLink(customer);
          const who = customer?.name ?? 'Customer';
          return (
            <li key={job.id} className={`${CARD} flex flex-col gap-3 p-4`}>
              <div className="flex items-center gap-3">
                <Tile name={who} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{who}</p>
                  <p className={`line-clamp-2 text-[13px] ${MUTED}`}>{job.description}</p>
                </div>
                {dueChip(job)}
              </div>
              {cancelled ? (
                <>
                  <p className={NOTE_WARN}>The sale for this job was cancelled.</p>
                  <button type="button" onClick={() => void update(job, { deleted_at: new Date().toISOString() })} className={GHOST}>Remove job</button>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between border-t border-[#E4DFCF] pt-3 text-[14px] dark:border-[#2A3A30]">
                    <span className={MUTED}>{balance > 0 ? 'Balance to collect' : 'Payment'}</span>
                    {balance > 0
                      ? <span className="font-extrabold text-[#8A5A00] dark:text-[#FFD27A]">{formatNaira(balance)}</span>
                      : <span className="flex items-center gap-1 font-bold text-[#14653A] dark:text-[#8FD6AC]"><Icon name="check" size={16} />Fully paid</span>}
                  </div>
                  {job.status === 'received' && (
                    <button type="button" onClick={() => void update(job, { status: 'ready' })} className={`${PRIMARY} !min-h-12 !text-base`}>Mark as ready</button>
                  )}
                  {job.status === 'ready' && (
                    <>
                      {link && (
                        <a href={link} target="_blank" rel="noreferrer" className={`${GHOST} gap-2 font-bold !text-[#14653A] dark:!text-[#8FD6AC]`}>
                          <WhatsAppIcon size={18} />Tell customer on WhatsApp
                        </a>
                      )}
                      {balance > 0 ? (
                        <>
                          <p className={lbl}>Collected, and balance paid by</p>
                          <div className={`${SEGMENT} grid-cols-3`}>
                            {METHODS.map((m) => (
                              <button key={m} type="button" onClick={() => void collect(job, balance, m)} className={seg(false)}>{METHOD_LABEL[m]}</button>
                            ))}
                          </div>
                          <button type="button" onClick={() => void collect(job, balance, null)} className={`${GHOST} w-full`}>
                            Collected, will pay later
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => void collect(job, 0, null)} className={`${PRIMARY} !min-h-12 !text-base`}>Mark as collected</button>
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
