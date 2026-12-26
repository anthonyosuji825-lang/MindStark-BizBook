import { useVocab } from '../lib/vocabulary';
import PageHeader from '../components/PageHeader';
import { useState, type FormEvent } from 'react';
import Icon from '../components/Icon';
import WhatsAppIcon from '../components/WhatsAppIcon';
import { Tile } from '../components/ItemCards';
import Picker from '../components/Picker';
import { createJob, jobTotal } from '../db/jobs';
import { balanceOf, creditLimitProblem, whatsappLink } from '../db/debts';
import { db, saveRow, stamp, todayLagos } from '../db/db';
import { formatNaira, nairaToKobo } from '../db/money';
import type { Business, Customer, Job, Payment, PaymentMethod } from '../db/types';
import { friendlyDate } from '../lib/friendlyDate';
import { CARD, FIELD, GHOST, MUTED, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useCustomers, useItems, useLive } from '../lib/useBusinessData';

const METHODS: PaymentMethod[] = ['cash', 'transfer', 'pos'];
const METHOD_LABEL: Record<PaymentMethod, string> = { cash: 'Cash', transfer: 'Transfer', pos: 'POS' };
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
  // One job can hold several services. Each row is one of them.
  const blank = () => ({ key: Math.random().toString(36).slice(2), itemId: '', qty: '1', price: '' });
  const [rows, setRows] = useState([blank()]);
  const setRow = (key: string, patch: Partial<ReturnType<typeof blank>>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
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

  const parsed = rows.map((r) => ({ item: items.find((i) => i.id === r.itemId), quantity: Number(r.qty), unit: nairaToKobo(r.price) }));
  const goodLines = parsed.flatMap((p) => (p.item && p.quantity > 0 && p.unit !== null ? [{ item: p.item, quantity: p.quantity, unit_price_kobo: p.unit }] : []));
  const total = jobTotal(goodLines);
  const depositKobo = nairaToKobo(deposit || '0');

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!customerId && !name.trim()) return setError('Choose a customer or enter a new name.');
    if (goodLines.length !== rows.length || depositKobo === null) return setError('Choose each service, then check the numbers, prices and deposit.');
    if (customerId) {
      const problem = await creditLimitProblem(customerId, total - depositKobo);
      if (problem) {
        if (!canOverrideLimit) return setError(`${problem} Ask the owner or a manager to approve this.`);
        if (!window.confirm(`${problem}\n\nTake it on credit anyway?`)) return;
      }
    }
    setBusy(true);
    setError('');
    try {
      await createJob(business, {
        customerId: customerId || undefined, newCustomer: customerId ? undefined : { name, phone },
        lines: goodLines, paid_kobo: depositKobo, method, due_on: due || null, notes,
      });
      setCustomerId(''); setName(''); setPhone(''); setRows([blank()]);
      setDeposit(''); setDue(''); setNotes(''); setAdding(false); setTab('received');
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

  const words = vocab.job;
  const readyLink = (c: Customer | undefined, late: boolean) => c?.phone
    ? whatsappLink(c.phone, late ? words.lateMessage(c.name, business.name) : words.readyMessage(c.name, business.name))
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
      <PageHeader title={words.title} onBack={onBack} />

      {!adding ? (
        <button type="button" onClick={() => setAdding(true)} className={PRIMARY}>
          <Icon name="plus" size={22} />{words.newJob}
        </button>
      ) : (
        <form onSubmit={add} className={`${CARD} flex flex-col gap-4 p-4`}>
          <h2 className="text-[17px] font-extrabold">{words.newJob}</h2>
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
            <>
              {rows.map((r, i) => (
                <div key={r.key} className="flex flex-col gap-3 rounded-[18px] border border-[#E4DFCF] p-3 dark:border-[#2A3A30]">
                  <div className="flex items-center justify-between">
                    <span className={lbl}>{rows.length > 1 ? `Service ${i + 1}` : 'Service'}</span>
                    {rows.length > 1 && (
                      <button type="button" onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}
                        className="min-h-9 px-1 text-[14px] font-bold text-[#A12A1D] dark:text-[#FFB4A8]">Remove</button>
                    )}
                  </div>
                  <Picker row icon="items" label={`Service ${i + 1}`} placeholder="Choose a service or item" value={r.itemId} options={items}
                    onPick={(id) => {
                      const found = items.find((x) => x.id === id);
                      setRow(r.key, { itemId: id, price: found ? String(found.sell_price_kobo / 100) : '' });
                    }} />
                  <div className="grid grid-cols-2 gap-3">
                    {([['How many', 'qty'], ['Price each (₦)', 'price']] as const).map(([label, field]) => (
                      <label key={label} className="flex min-w-0 flex-col gap-1.5">
                        <span className={lbl}>{label}</span>
                        <input inputMode="decimal" value={r[field]} onChange={(e) => setRow(r.key, { [field]: e.target.value })} className={FIELD} />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <button type="button" onClick={() => setRows((all) => [...all, blank()])} className={`${GHOST} gap-2`}>
                <Icon name="plus" size={18} />Add another service
              </button>
              {total > 0 && (
                <p className="flex items-center justify-between rounded-2xl bg-[#14653A]/[0.07] px-4 py-3 font-extrabold dark:bg-white/[0.07]">
                  <span>Total</span><span>{formatNaira(total)}</span>
                </p>
              )}
            </>
          )}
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
            <span className={lbl}>{words.date}</span>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={FIELD} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={lbl}>{words.notes}</span>
            <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${FIELD} !h-auto py-3`} />
          </label>
          {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={`${PRIMARY} !min-h-12 flex-1 !text-base`}>{words.saveJob}</button>
            <button type="button" onClick={() => setAdding(false)} className={GHOST}>Cancel</button>
          </div>
        </form>
      )}

      {overdue > 0 && (
        <p className="flex items-center gap-2 rounded-[16px] bg-[#FDE7E3] px-3.5 py-2.5 text-[14px] font-semibold text-[#A12A1D] dark:bg-[#3A1612] dark:text-[#FFB4A8]">
          <Icon name="alert" size={18} />{words.late(overdue)}
        </p>
      )}

      <div className={`${SEGMENT} grid-cols-3`} role="group" aria-label="Job status">
        {(Object.entries(words.status) as [string, string][]).map(([key, text]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} className={seg(tab === key)}>
            {text} {jobs.filter((j) => j.job.status === key).length}
          </button>
        ))}
      </div>

      {shown.length === 0 && <p className={`py-6 text-center ${MUTED}`}>{words.empty[tab as keyof typeof words.empty]}</p>}

      <ul className="flex flex-col gap-3">
        {shown.map(({ job, customer, balance, cancelled }) => {
          const late = !!job.due_on && job.due_on < today;
          const link = readyLink(customer, late);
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
                          <WhatsAppIcon size={18} />{late ? 'Remind customer on WhatsApp' : 'Tell customer on WhatsApp'}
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
