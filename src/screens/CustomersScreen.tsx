import { useVocab } from '../lib/vocabulary';
import { useState, type FormEvent } from 'react';
import Icon from '../components/Icon';
import WhatsAppIcon from '../components/WhatsAppIcon';
import { Tile } from '../components/ItemCards';
import PageHeader from '../components/PageHeader';
import { addCustomer } from '../db/actions';
import { customerBalances, recordDebtPayment, whatsappLink } from '../db/debts';
import { db, saveRow, todayLagos } from '../db/db';
import { formatNaira, nairaToKobo } from '../db/money';
import { friendlyDate } from '../lib/friendlyDate';
import type { Customer, PaymentMethod } from '../db/types';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useCustomers, useLive } from '../lib/useBusinessData';

const OWES = 'shrink-0 whitespace-nowrap rounded-full bg-[#FFF4DC] px-2.5 py-1 text-[13px] font-bold text-[#7A4B00] dark:bg-[#3A2C0B] dark:text-[#FFD27A]';
const METHODS: [PaymentMethod, string][] = [['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS']];
const lbl = `text-[13px] font-semibold ${MUTED}`;

export default function CustomersScreen({ businessId, businessName, canManage, onBack }: {
  businessId: string; businessName: string; canManage: boolean; onBack: () => void;
}) {
  const vocab = useVocab();
  const customers = useCustomers(businessId);
  const balances = useLive(() => customerBalances(businessId), new Map<string, number>(), [businessId]);
  const [search, setSearch] = useState('');
  const [owingOnly, setOwingOnly] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Only people who manage debts see what customers owe.
  const bal = (c: Customer) => (canManage ? balances.get(c.id) ?? 0 : 0);
  const owing = customers.filter((c) => bal(c) > 0).length;
  const q = search.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const shown = customers.filter((c) => (c.name.toLowerCase().includes(q) || (digits.length > 1 && (c.phone ?? '').replace(/\D/g, '').includes(digits)))
    && (!owingOnly || bal(c) > 0));
  const open = customers.find((c) => c.id === openId);

  if (open) {
    return <CustomerDetail key={open.id} customer={open} balance={bal(open)} businessId={businessId} businessName={businessName}
      canManage={canManage} onBack={() => setOpenId(null)} />;
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title={vocab.customers} onBack={onBack} />

      {adding ? (
        <CustomerForm title="New customer" onCancel={() => setAdding(false)}
          onSave={async (v) => { await addCustomerFull(businessId, v); setAdding(false); }} canManage={canManage} />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className={PRIMARY}>
          <Icon name="plus" size={22} />Add a customer
        </button>
      )}

      <label className={`${CARD} flex min-h-12 items-center gap-2.5 !rounded-[18px] px-3.5 ${MUTED}`}>
        <Icon name="search" size={18} />
        <input aria-label="Search customers" placeholder="Search name or phone" value={search} onChange={(e) => setSearch(e.target.value)}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-[#1D2A22] outline-none placeholder:text-[#6A6F62] dark:text-[#E6EFE9]" />
      </label>

      {canManage && (
        <div className="grid grid-cols-2 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
          {([[false, `All ${customers.length}`], [true, `Owing ${owing}`]] as const).map(([on, label]) => (
            <button key={label} type="button" aria-pressed={owingOnly === on} onClick={() => setOwingOnly(on)}
              className={`min-h-10 rounded-[11px] text-[14.5px] transition ${owingOnly === on
                ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
                : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`}>{label}</button>
          ))}
        </div>
      )}

      {customers.length === 0 && <p className={MUTED}>No customers yet. They are also added when you make a sale to someone.</p>}
      {customers.length > 0 && shown.length === 0 && <p className={`py-4 text-center ${MUTED}`}>No customers match.</p>}
      <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2 [&>*]:min-w-0">
        {shown.map((c) => {
          const owes = bal(c);
          return (
            <li key={c.id}>
              <button type="button" onClick={() => setOpenId(c.id)}
                className={`${CARD} flex min-h-[72px] w-full items-center gap-3 p-3 text-left transition active:scale-[0.99]`}>
                <Tile name={c.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{c.name}</span>
                  <span className={`block truncate text-[13px] ${MUTED}`}>{c.phone || 'No phone number'}</span>
                </span>
                {owes > 0 && <span className={OWES}>Owes {formatNaira(owes)}</span>}
                <span className={`shrink-0 ${MUTED}`}><Icon name="chevron" size={18} /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

interface FormValues { name: string; phone: string; notes: string; limit: string }

async function addCustomerFull(businessId: string, v: FormValues): Promise<void> {
  const created = await addCustomer(businessId, v.name, v.phone);
  const limit = v.limit.trim() ? nairaToKobo(v.limit) : null;
  if (v.notes.trim() || limit) {
    await db.transaction('rw', [db.customers, db.outbox], () =>
      saveRow('customers', { ...created, notes: v.notes.trim() || null, credit_limit_kobo: limit }));
  }
}

function CustomerForm({ title, initial, canManage, onSave, onCancel }: {
  title: string; initial?: Customer; canManage: boolean; onSave: (v: FormValues) => Promise<void>; onCancel: () => void;
}) {
  const [v, setV] = useState<FormValues>({
    name: initial?.name ?? '', phone: initial?.phone ?? '', notes: initial?.notes ?? '',
    limit: initial?.credit_limit_kobo ? String(initial.credit_limit_kobo / 100) : '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!v.name.trim()) return setError('Enter the customer name.');
    if (v.limit.trim() && nairaToKobo(v.limit) === null) return setError('Enter the credit limit in numbers, or leave it empty.');
    setBusy(true);
    try {
      await onSave(v);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }
  const set = (k: keyof FormValues) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });

  return (
    <form onSubmit={submit} className={`${CARD} flex flex-col gap-4 p-4`}>
      <h2 className="text-[17px] font-extrabold">{title}</h2>
      <label className="flex flex-col gap-1.5"><span className={lbl}>Name</span><input value={v.name} onChange={set('name')} className={FIELD} /></label>
      <label className="flex flex-col gap-1.5"><span className={lbl}>Phone (for WhatsApp)</span>
        <input inputMode="tel" value={v.phone} onChange={set('phone')} className={FIELD} /></label>
      <label className="flex flex-col gap-1.5"><span className={lbl}>Notes</span>
        <textarea rows={3} value={v.notes} onChange={set('notes')} placeholder="Anything you want to remember" className={`${FIELD} !h-auto py-3`} /></label>
      {canManage && (
        <label className="flex flex-col gap-1.5"><span className={lbl}>Credit limit (₦), optional</span>
          <input inputMode="decimal" value={v.limit} onChange={set('limit')} className={FIELD} />
          <span className={`text-[13px] ${MUTED}`}>A sale that would take them past this is stopped. Owners and managers can approve it.</span>
        </label>
      )}
      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={`${PRIMARY} !min-h-12 flex-1 !text-base`}>Save</button>
        <button type="button" onClick={onCancel} className={GHOST}>Cancel</button>
      </div>
    </form>
  );
}

function CustomerDetail({ customer, balance, businessId, businessName, canManage, onBack }: {
  customer: Customer; balance: number; businessId: string; businessName: string; canManage: boolean; onBack: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const stats = useLive(async () => {
    const sales = (await db.sales.filter((s) => s.customer_id === customer.id && !s.reverses_id && !s.deleted_at).toArray());
    const undone = new Set((await db.sales.filter((s) => s.customer_id === customer.id && !!s.reverses_id).toArray()).map((s) => s.reverses_id));
    const real = sales.filter((s) => !undone.has(s.id));
    return { count: real.length, spent: real.reduce((a, s) => a + s.total_kobo, 0), last: real.map((s) => s.occurred_on).sort().pop() ?? null };
  }, { count: 0, spent: 0, last: null as string | null }, [customer.id]);

  const update = (patch: Partial<Customer>) => db.transaction('rw', [db.customers, db.outbox], () => saveRow('customers', { ...customer, ...patch }));
  const link = customer.phone ? whatsappLink(customer.phone, `Hello ${customer.name}, this is ${businessName}.`) : null;

  async function archive() {
    if (balance !== 0) return;
    if (confirm(`Remove ${customer.name} from your customers? Their past sales stay in your records.`)) {
      await update({ deleted_at: new Date().toISOString() });
      onBack();
    }
  }

  async function pay() {
    const kobo = nairaToKobo(amount);
    if (kobo === null) return setMsg({ ok: false, text: 'Enter the amount as a number, for example 5000.' });
    setBusy(true);
    try {
      await recordDebtPayment(businessId, customer.id, kobo, method);
      setAmount('');
      setPaying(false);
      setMsg({ ok: true, text: 'Payment saved.' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  const rows: [string, string][] = [
    ['Phone', customer.phone || 'Not added'],
    ...(canManage ? [['Notes', customer.notes || 'None'], ['Credit limit', customer.credit_limit_kobo ? formatNaira(customer.credit_limit_kobo) : 'No limit']] as [string, string][] : []),
  ];

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title={customer.name} onBack={onBack} />

      <section className={`${CARD} p-5 shadow-[0_1px_2px_rgba(29,42,34,0.06),0_16px_32px_-16px_rgba(29,42,34,0.3)]`}>
        <div className="flex items-center gap-3.5">
          <Tile name={customer.name} size={56} />
          <div className="min-w-0 flex-1">
            {canManage ? (
              <>
                <p className={EYEBROW}>{balance > 0 ? 'Owes you' : 'Balance'}</p>
                <p className={`truncate text-[26px] font-extrabold leading-tight tracking-tight ${balance > 0 ? 'text-[#8A5A00] dark:text-[#FFD27A]' : ''}`}>
                  {balance > 0 ? formatNaira(balance) : 'Nothing owed'}
                </p>
              </>
            ) : <p className="truncate text-[20px] font-extrabold">{customer.name}</p>}
          </div>
        </div>
        {(link || (canManage && balance > 0)) && (
          <div className="mt-4 flex gap-2">
            {canManage && balance > 0 && !paying && (
              <button type="button" onClick={() => { setMsg(null); setPaying(true); }} className={`${PRIMARY} !min-h-12 flex-1 !text-base`}>Record payment</button>
            )}
            {link && <a href={link} target="_blank" rel="noreferrer" className={`${GHOST} flex-1 gap-2 font-bold !text-[#14653A] dark:!text-[#8FD6AC]`}><WhatsAppIcon size={18} />WhatsApp</a>}
          </div>
        )}
      </section>

      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? NOTE_OK : NOTE_WARN}>{msg.text}</p>}

      {paying && (
        <section className={`${CARD} flex flex-col gap-4 p-4`}>
          <h2 className="text-[17px] font-extrabold">Record payment</h2>
          <label className="flex flex-col gap-1.5"><span className={lbl}>Amount received (₦)</span>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={FIELD} autoFocus /></label>
          <div className="grid grid-cols-2 gap-2">
            {[['Half', Math.round(balance / 2 / 100) * 100], ['All', balance]].map(([t, k]) => (
              <button key={t} type="button" onClick={() => setAmount(String((k as number) / 100))} className={`${GHOST} !min-h-11`}>{t} · {formatNaira(k as number)}</button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
            {METHODS.map(([k, t]) => (
              <button key={k} type="button" aria-pressed={method === k} onClick={() => setMethod(k)}
                className={`min-h-11 rounded-[11px] text-[14.5px] transition ${method === k
                  ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
                  : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`}>{t}</button>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void pay()} className={`${PRIMARY} !min-h-12 flex-1 !text-base`}>Save payment</button>
            <button type="button" onClick={() => setPaying(false)} className={GHOST}>Cancel</button>
          </div>
        </section>
      )}

      <div className={`grid gap-2.5 text-center ${canManage ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {([['Sales', String(stats.count)], ...(canManage ? [['Spent', formatNaira(stats.spent)]] : []), ['Last sale', stats.last ? friendlyDate(stats.last, todayLagos()) : 'None']] as [string, string][]).map(([k, val]) => (
          <div key={k} className={`${CARD} min-w-0 !rounded-[16px] p-3`}>
            <span className={`block text-[12px] font-semibold ${MUTED}`}>{k}</span>
            <span className="block break-words text-[15px] font-extrabold leading-tight">{val}</span>
          </div>
        ))}
      </div>

      {editing ? (
        <CustomerForm title="Edit customer" initial={customer} canManage={canManage} onCancel={() => setEditing(false)}
          onSave={async (v) => {
            await update({ name: v.name.trim(), phone: v.phone.trim() || null, notes: v.notes.trim() || null,
              ...(canManage ? { credit_limit_kobo: v.limit.trim() ? nairaToKobo(v.limit) : null } : {}) });
            setEditing(false);
            setMsg({ ok: true, text: 'Saved.' });
          }} />
      ) : (
        <section className={`${CARD} overflow-hidden`}>
          <dl className="divide-y divide-[#E4DFCF] text-[14px] dark:divide-[#2A3A30]">
            {rows.map(([k, val]) => (
              <div key={k} className="flex items-start justify-between gap-4 px-4 py-3">
                <dt className={MUTED}>{k}</dt>
                <dd className="min-w-0 break-words text-right font-semibold">{val}</dd>
              </div>
            ))}
          </dl>
          <button type="button" onClick={() => { setMsg(null); setEditing(true); }}
            className="flex min-h-12 w-full items-center justify-between border-t border-[#E4DFCF] px-4 text-left text-[14px] font-bold text-[#14653A] dark:border-[#2A3A30] dark:text-[#8FD6AC]">
            Edit details<Icon name="chevron" size={18} />
          </button>
        </section>
      )}

      {canManage && !editing && (
        <>
          <button type="button" onClick={() => void archive()} disabled={balance !== 0}
            className="min-h-12 rounded-2xl border border-[#A12A1D]/50 bg-[#FFFDF8] font-bold text-[#A12A1D] disabled:opacity-50 dark:bg-[#18221C]">
            Remove customer
          </button>
          {balance !== 0 && <p className={`-mt-2 text-center text-sm ${MUTED}`}>Clear their balance first, then you can remove them.</p>}
        </>
      )}
    </main>
  );
}
