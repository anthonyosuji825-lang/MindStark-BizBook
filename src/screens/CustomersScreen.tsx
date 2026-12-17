import { useState, type FormEvent } from 'react';
import Icon from '../components/Icon';
import { SHADOW, Tile } from '../components/ItemCards';
import PageHeader from '../components/PageHeader';
import { addCustomer } from '../db/actions';
import { customerBalances, whatsappLink } from '../db/debts';
import { db, saveRow } from '../db/db';
import { formatNaira, nairaToKobo } from '../db/money';
import type { Customer } from '../db/types';
import { useCustomers, useLive } from '../lib/useBusinessData';

const FIELD = 'w-full rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg';
const PRIMARY = 'min-h-12 rounded-2xl bg-[#14653A] px-4 text-lg font-semibold text-white disabled:opacity-60';

export default function CustomersScreen({ businessId, businessName, canManage, onBack }: {
  businessId: string; businessName: string; canManage: boolean; onBack: () => void;
}) {
  const customers = useCustomers(businessId);
  const balances = useLive(() => customerBalances(businessId), new Map<string, number>(), [businessId]);
  const [search, setSearch] = useState('');
  const [owingOnly, setOwingOnly] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const owing = customers.filter((c) => (balances.get(c.id) ?? 0) > 0).length;
  const shown = customers.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase())
    && (!owingOnly || (balances.get(c.id) ?? 0) > 0));
  const open = customers.find((c) => c.id === openId);

  if (open) {
    return <CustomerDetail key={open.id} customer={open} balance={balances.get(open.id) ?? 0} businessName={businessName}
      canManage={canManage} onBack={() => setOpenId(null)} />;
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col gap-3.5 p-4 pb-10 lg:max-w-3xl lg:gap-5 lg:p-8">
      <PageHeader title="Customers" onBack={onBack} />

      {adding ? (
        <CustomerForm title="New customer" onCancel={() => setAdding(false)}
          onSave={async (v) => { await addCustomerFull(businessId, v); setAdding(false); }} canManage={canManage} />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className={`${PRIMARY} flex items-center justify-center gap-2`}>
          <Icon name="plus" />Add a customer
        </button>
      )}

      <label className={`flex min-h-12 items-center gap-2.5 rounded-[18px] border border-[#E3EAE1] bg-white px-3.5 text-[#5B6B60] ${SHADOW}`}>
        <Icon name="search" size={18} />
        <input aria-label="Search customers" placeholder="Search customers" value={search} onChange={(e) => setSearch(e.target.value)}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-black outline-none" />
      </label>
      <div className="flex gap-2">
        {([[false, `All ${customers.length}`], [true, `Owing ${owing}`]] as const).map(([on, label]) => (
          <button key={label} type="button" aria-pressed={owingOnly === on} onClick={() => setOwingOnly(on)}
            className={`min-h-10 rounded-full border px-3.5 font-semibold ${owingOnly === on
              ? 'border-[#14653A] bg-[#14653A] text-white' : `border-[#E3EAE1] bg-white ${SHADOW}`}`}>{label}</button>
        ))}
      </div>

      {customers.length === 0 && <p className="text-[#5B6B60]">No customers yet. They are also added when you make a sale to someone.</p>}
      {customers.length > 0 && shown.length === 0 && <p className="py-4 text-center text-[#5B6B60]">No customers match.</p>}
      <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2 [&>*]:min-w-0">
        {shown.map((c) => {
          const owes = balances.get(c.id) ?? 0;
          return (
            <li key={c.id}>
              <button type="button" onClick={() => setOpenId(c.id)}
                className={`flex min-h-[72px] w-full items-center gap-3 rounded-[20px] border border-[#E3EAE1] bg-white p-3 text-left ${SHADOW} active:scale-[0.98]`}>
                <Tile name={c.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="block truncate text-[13px] text-[#5B6B60]">{c.phone || 'No phone number'}</span>
                </span>
                {owes > 0 ? (
                  <span className="shrink-0 rounded-full bg-[#FFF4DC] px-2.5 py-1 text-[13px] font-semibold text-[#7A4B00]">Owes {formatNaira(owes)}</span>
                ) : (
                  <Icon name="chevron" size={18} />
                )}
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
    <form onSubmit={submit} className={`flex flex-col gap-3.5 rounded-[20px] border border-[#E3EAE1] bg-white p-4 ${SHADOW}`}>
      <h2 className="text-[17px] font-extrabold">{title}</h2>
      <label className="flex flex-col gap-1.5 font-semibold">Name<input value={v.name} onChange={set('name')} className={FIELD} /></label>
      <label className="flex flex-col gap-1.5 font-semibold">Phone (for WhatsApp)
        <input inputMode="tel" value={v.phone} onChange={set('phone')} className={FIELD} /></label>
      <label className="flex flex-col gap-1.5 font-semibold">Notes
        <textarea rows={3} value={v.notes} onChange={set('notes')} placeholder="Anything you want to remember" className={FIELD} /></label>
      {canManage && (
        <label className="flex flex-col gap-1.5 font-semibold">Credit limit (₦), optional
          <input inputMode="decimal" value={v.limit} onChange={set('limit')} className={FIELD} />
          <span className="text-[13px] font-normal text-[#5B6B60]">A warning shows if a sale would take them past this amount.</span>
        </label>
      )}
      {error && <p role="alert" className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
      <button type="submit" disabled={busy} className={PRIMARY}>Save</button>
      <button type="button" onClick={onCancel} className="min-h-11 text-[#5B6B60] underline">Cancel</button>
    </form>
  );
}

function CustomerDetail({ customer, balance, businessName, canManage, onBack }: {
  customer: Customer; balance: number; businessName: string; canManage: boolean; onBack: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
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

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col gap-3.5 p-4 pb-10 lg:max-w-3xl lg:gap-5 lg:p-8">
      <PageHeader title={customer.name} onBack={onBack} />

      <section className={`flex items-center gap-4 rounded-[20px] border border-[#E3EAE1] bg-white p-4 ${SHADOW}`}>
        <Tile name={customer.name} size={56} />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] text-[#5B6B60]">{balance > 0 ? 'Owes you' : 'Balance'}</span>
          <span className={`block text-2xl font-extrabold ${balance > 0 ? 'text-[#7A4B00]' : ''}`}>{balance > 0 ? formatNaira(balance) : 'Nothing owed'}</span>
        </span>
        {link && <a href={link} target="_blank" rel="noreferrer" className="min-h-11 rounded-xl bg-[#14653A] px-4 py-2.5 font-semibold text-white">WhatsApp</a>}
      </section>

      <div className="grid grid-cols-3 gap-2.5 text-center">
        {([['Sales', String(stats.count)], ['Spent', formatNaira(stats.spent)], ['Last', stats.last ?? 'None']] as const).map(([k, val]) => (
          <div key={k} className={`min-w-0 rounded-2xl border border-[#E3EAE1] bg-white p-3 ${SHADOW}`}>
            <span className="block text-[13px] text-[#5B6B60]">{k}</span>
            <span className="block truncate font-extrabold">{val}</span>
          </div>
        ))}
      </div>

      {editing ? (
        <CustomerForm title="Edit customer" initial={customer} canManage={canManage} onCancel={() => setEditing(false)}
          onSave={async (v) => {
            await update({ name: v.name.trim(), phone: v.phone.trim() || null, notes: v.notes.trim() || null,
              ...(canManage ? { credit_limit_kobo: v.limit.trim() ? nairaToKobo(v.limit) : null } : {}) });
            setEditing(false);
            setSaved(true);
          }} />
      ) : (
        <section className={`flex flex-col gap-2 rounded-[20px] border border-[#E3EAE1] bg-white p-4 ${SHADOW}`}>
          <p><span className="text-[13px] text-[#5B6B60]">Phone</span><br />{customer.phone || 'Not added'}</p>
          <p><span className="text-[13px] text-[#5B6B60]">Notes</span><br />{customer.notes || 'None'}</p>
          <p><span className="text-[13px] text-[#5B6B60]">Credit limit</span><br />{customer.credit_limit_kobo ? formatNaira(customer.credit_limit_kobo) : 'No limit'}</p>
          {saved && <p role="status" className="text-green-800">Saved.</p>}
          <button type="button" onClick={() => { setSaved(false); setEditing(true); }} className={PRIMARY}>Edit details</button>
        </section>
      )}

      {canManage && !editing && (
        <>
          <button type="button" onClick={() => void archive()} disabled={balance !== 0}
            className="min-h-12 rounded-2xl border border-red-700 bg-white font-semibold text-red-800 disabled:opacity-50">
            Remove customer
          </button>
          {balance !== 0 && <p className="-mt-2 text-center text-sm text-[#5B6B60]">Clear their balance first, then you can remove them.</p>}
        </>
      )}
    </main>
  );
}
