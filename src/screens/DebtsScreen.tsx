import PageHeader from '../components/PageHeader';
import Icon from '../components/Icon';
import WhatsAppIcon from '../components/WhatsAppIcon';
import { Tile } from '../components/ItemCards';
import { friendlyDate } from '../lib/friendlyDate';
import { useState, type ReactNode } from 'react';
import { db, todayLagos } from '../db/db';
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
  reversal?: boolean;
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

const PAPER_EDGE = 'border border-[#E4DFCF] bg-[#FFFDF8] dark:border-[#2A3A30] dark:bg-[#18221C]';
const SHADOW = 'shadow-[0_1px_2px_rgba(29,42,34,0.05),0_8px_18px_-12px_rgba(29,42,34,0.22)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_10px_20px_-12px_rgba(0,0,0,0.8)]';
const SHADOW_LG = 'shadow-[0_1px_2px_rgba(29,42,34,0.06),0_16px_32px_-16px_rgba(29,42,34,0.3)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_18px_34px_-14px_rgba(0,0,0,0.85)]';
const CARD = `${PAPER_EDGE} ${SHADOW} rounded-[20px]`;
const RULE = 'border-[#E4DFCF] dark:border-[#2A3A30]';
const MUTED = 'text-[#6A6F62] dark:text-[#9FAEA4]';
const GOOD = 'text-[#14653A] dark:text-[#8FD6AC]';
const BAD = 'text-[#A12A1D] dark:text-[#FFB4A8]';
const AMBER = 'text-[#8A5A00] dark:text-[#FFD27A]';
const BTN = 'flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br text-lg font-extrabold text-white transition enabled:active:scale-[0.98] disabled:opacity-50 disabled:shadow-none';
const PRIMARY = `${BTN} from-[#14653A] to-[#0F4A2C] shadow-[0_14px_26px_-10px_rgba(15,74,44,0.75),0_2px_4px_rgba(15,74,44,0.3)]`;
const FIELD = 'h-14 w-full rounded-[14px] border border-[#B9C6B8] bg-white px-3.5 text-lg font-semibold text-black outline-none transition placeholder:font-normal placeholder:text-[#9AA79A] focus:border-[#14653A] focus:ring-4 focus:ring-[#14653A]/15 dark:focus:ring-[#8FD6AC]/25';

const ago = (d: number) => (d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`);

const Eyebrow = ({ children }: { children: string }) => (
  <h2 className={`text-[11px] font-extrabold uppercase tracking-[0.14em] ${MUTED}`}>{children}</h2>
);

function Notice({ tone, children }: { tone: 'ok' | 'warn'; children: string }) {
  const ok = tone === 'ok';
  return (
    <p role={ok ? 'status' : 'alert'} className={`flex items-start gap-2.5 rounded-[16px] p-3.5 text-[0.95rem] ${ok ? 'bg-[#E6F2E9] text-[#14653A]' : 'bg-[#FFF4DC] text-[#7A4B00]'}`}>
      <span className="mt-0.5 shrink-0"><Icon name={ok ? 'check' : 'alert'} size={20} /></span>{children}
    </p>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`min-h-11 rounded-full border px-3 text-[15px] font-semibold transition active:scale-[0.97] ${
        on ? 'border-[#14653A] bg-[#14653A] text-white shadow-[0_6px_14px_-8px_rgba(20,101,58,0.7)]' : `${PAPER_EDGE} ${SHADOW}`}`}>
      {children}
    </button>
  );
}

export default function DebtsScreen({ canWriteOff = true, showTotal = true,
  businessId, businessName, onBack, tabs,
}: {
  tabs?: ReactNode;
  canWriteOff?: boolean;
  showTotal?: boolean;
  businessId: string;
  businessName: string;
  onBack: () => void;
}) {
  const customers = useCustomers(businessId);
  const balances = useLive(() => customerBalances(businessId), new Map<string, Kobo>(), [businessId]);
  // The last day each customer paid, so the list can show who has gone quiet.
  const lastPaid = useLive(async () => {
    const out = new Map<string, string>();
    for (const p of await db.payments.where('business_id').equals(businessId).toArray()) {
      if (p.deleted_at || !p.customer_id) continue;
      if ((out.get(p.customer_id) ?? '') < p.occurred_on) out.set(p.customer_id, p.occurred_on);
    }
    return out;
  }, new Map<string, string>(), [businessId]);
  // The first credit sale each customer has on record, for "owing since".
  const firstSale = useLive(async () => {
    const out = new Map<string, string>();
    for (const x of await db.sales.where('business_id').equals(businessId).toArray()) {
      if (x.deleted_at || x.reverses_id || !x.customer_id) continue;
      if (!out.has(x.customer_id) || x.occurred_on < out.get(x.customer_id)!) out.set(x.customer_id, x.occurred_on);
    }
    return out;
  }, new Map<string, string>(), [businessId]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'biggest' | 'oldest'>('biggest');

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

  // How long someone has been quiet: since they last paid, or since their first sale if they never have.
  const today = todayLagos();
  const since = (id: string) => lastPaid.get(id) ?? firstSale.get(id) ?? today;
  const daysQuiet = (id: string) => Math.max(0, Math.round((Date.parse(today) - Date.parse(since(id))) / 86_400_000));
  const owing = customers
    .filter((c) => (balances.get(c.id) ?? 0) > 0)
    .sort((a, b) => (sort === 'oldest' ? daysQuiet(b.id) - daysQuiet(a.id) : 0) || (balances.get(b.id) ?? 0) - (balances.get(a.id) ?? 0));
  const paidUp = customers.filter((c) => (balances.get(c.id) ?? 0) <= 0);
  const totalOwed = owing.reduce((sum, c) => sum + (balances.get(c.id) ?? 0), 0);
  const q = search.trim().toLowerCase();
  const shown = q ? owing.filter((c) => c.name.toLowerCase().includes(q)) : owing;
  const biggest = [...owing].sort((a, b) => (balances.get(b.id) ?? 0) - (balances.get(a.id) ?? 0))[0];
  const biggestShare = biggest && totalOwed > 0 ? Math.round(((balances.get(biggest.id) ?? 0) / totalOwed) * 100) : 0;
  const late = owing.filter((c) => daysQuiet(c.id) > 30);
  const lateTotal = late.reduce((sum, c) => sum + (balances.get(c.id) ?? 0), 0);

  return (
    <main className="mx-auto flex w-full flex-1 max-w-sm flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Who owes me" onBack={onBack} />
      {tabs}

      {showTotal && (
        <section className={`${PAPER_EDGE} ${SHADOW_LG} overflow-hidden rounded-[22px]`}>
          <div className="p-5">
            <Eyebrow>Total owed to you</Eyebrow>
            <p className={`mt-1.5 text-[42px] font-extrabold leading-none tracking-tight tabular-nums ${totalOwed > 0 ? AMBER : GOOD}`}>{formatNaira(totalOwed)}</p>
            <p className={`mt-2 text-[13px] font-semibold ${MUTED}`}>
              {owing.length === 0 ? 'Everyone has paid up.' : `${owing.length} ${owing.length === 1 ? 'customer owes' : 'customers owe'} you`}
            </p>
            {owing.length > 1 && biggest && (
              <div className="mt-4">
                <span className="block h-2 overflow-hidden rounded-full bg-[#D9A21B]/15">
                  <span className="block h-full rounded-full bg-gradient-to-r from-[#D9A21B] to-[#E8B93F]" style={{ width: `${Math.max(4, biggestShare)}%` }} />
                </span>
                <p className="mt-2 text-[13.5px]"><span className="font-extrabold">{biggest.name}</span> <span className={MUTED}>owes {biggestShare}% of it</span></p>
              </div>
            )}
          </div>
          {owing.length > 0 && (
            <div className={`grid grid-cols-2 divide-x border-t ${RULE} divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
              <div className="px-5 py-3">
                <p className={`text-[12px] font-semibold ${MUTED}`}>Quiet for over 30 days</p>
                <p className={`text-[17px] font-extrabold tabular-nums ${lateTotal > 0 ? BAD : GOOD}`}>{lateTotal > 0 ? formatNaira(lateTotal) : 'None'}</p>
              </div>
              <div className="px-5 py-3">
                <p className={`text-[12px] font-semibold ${MUTED}`}>Customers</p>
                <p className="text-[17px] font-extrabold tabular-nums">{owing.length}{late.length > 0 && <span className={`ml-1.5 text-[12.5px] font-semibold ${BAD}`}>{late.length} late</span>}</p>
              </div>
            </div>
          )}
        </section>
      )}

      {owing.length > 6 && (
        <label className="relative block">
          <span className="sr-only">Search customers</span>
          <span className={`pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 ${MUTED}`}><Icon name="search" size={20} /></span>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search a customer"
            className={`min-h-12 w-full rounded-[18px] border border-[#E4DFCF] bg-[#FFFDF8] pl-12 pr-4 text-[16px] outline-none focus:border-[#14653A] focus:ring-4 focus:ring-[#14653A]/15 dark:border-[#2A3A30] dark:bg-[#18221C] ${SHADOW}`} />
        </label>
      )}

      {owing.length > 1 && (
        <div className="-mb-1 flex items-center justify-between gap-3">
          <Eyebrow>Who owes you</Eyebrow>
          <div role="radiogroup" aria-label="Sort" className="flex gap-1 rounded-full bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
            {([['biggest', 'Biggest'], ['oldest', 'Longest quiet']] as const).map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={sort === k} onClick={() => setSort(k)}
                className={`min-h-9 rounded-full px-3 text-[13px] transition ${sort === k
                  ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
                  : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`}>{label}</button>
            ))}
          </div>
        </div>
      )}

      {owing.length === 0 ? (
        <div className={`${CARD} flex flex-col items-center gap-1 px-4 py-9 text-center`}>
          <span className="flex size-14 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name="check" size={28} /></span>
          <span className="mt-2 text-lg font-extrabold">Nobody owes you</span>
          <span className={`text-[13px] ${MUTED}`}>When you sell on credit, the customer shows up here.</span>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {shown.map((c) => {
            const bal = balances.get(c.id) ?? 0;
            const paid = lastPaid.get(c.id);
            const days = daysQuiet(c.id);
            const dot = days > 30 ? 'bg-[#C9442F]' : days > 14 ? 'bg-[#D9A21B]' : 'bg-[#3E9B63]';
            const link = c.phone ? whatsappLink(c.phone, reminderMessage(c.name, businessName, bal)) : null;
            return (
              <li key={c.id} className={`${CARD} flex min-h-[80px] items-center gap-1 pr-3`}>
                <button type="button" onClick={() => setSelectedId(c.id)}
                  className="flex min-h-[80px] min-w-0 flex-1 items-center gap-3 rounded-l-[20px] p-3 text-left transition active:bg-[#F6F3EA] dark:active:bg-[#1D2A22]">
                  <Tile name={c.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{c.name}</span>
                    <span className={`mt-0.5 flex items-center gap-1.5 text-[12.5px] ${MUTED}`}>
                      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dot}`} />
                      <span className="truncate">{paid ? `Paid ${ago(days)}` : days === 0 ? 'Sold today' : `Owing ${days} ${days === 1 ? 'day' : 'days'}`}</span>
                    </span>
                  </span>
                  <span className={`shrink-0 text-[17px] font-extrabold tabular-nums ${AMBER}`}>{formatNaira(bal)}</span>
                </button>
                {link ? (
                  <a href={link} target="_blank" rel="noopener noreferrer" aria-label={`Remind ${c.name} on WhatsApp`}
                    onClick={() => void logReminder(businessId, c.id, reminderMessage(c.name, businessName, bal))}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_6px_14px_-6px_rgba(37,211,102,0.8)] transition active:scale-95">
                    <WhatsAppIcon size={24} />
                  </a>
                ) : (
                  <button type="button" onClick={() => setSelectedId(c.id)} aria-label={`Add a phone number for ${c.name}`}
                    className={`flex size-11 shrink-0 items-center justify-center rounded-full border border-dashed border-[#B9C6B8] transition active:scale-95 dark:border-[#33453A] ${MUTED}`}>
                    <Icon name="plus" size={18} />
                  </button>
                )}
              </li>
            );
          })}
          {shown.length === 0 && <li className={`text-center text-[14px] ${MUTED}`}>No one called “{search}”.</li>}
        </ul>
      )}

      {paidUp.length > 0 && (
        <section className="mt-1">
          <div className="mb-2 flex items-center justify-between"><Eyebrow>Paid up</Eyebrow><span className={`text-[12px] font-semibold ${MUTED}`}>{paidUp.length}</span></div>
          <ul className={`${CARD} overflow-hidden`}>
            {paidUp.map((c) => (
              <li key={c.id} className={`border-b last:border-b-0 ${RULE}`}>
                <button type="button" onClick={() => setSelectedId(c.id)}
                  className="flex min-h-[56px] w-full items-center gap-3 px-3.5 text-left transition active:bg-[#F6F3EA] dark:active:bg-[#1D2A22]">
                  <Tile name={c.name} size={34} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span>
                  <span className={`shrink-0 ${GOOD}`}><Icon name="check" size={20} /></span>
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
          id: s.id, kind: 'sale' as const, reversal: !!s.reverses_id, amount: s.total_kobo, date: s.occurred_on, at: s.created_at,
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
  const today = todayLagos();
  const half = Math.round(balance / 2 / 100) * 100;

  // The running balance after each line, worked out oldest to newest like a bank statement.
  const delta = (h: HistoryRow) => (h.kind === 'sale' ? h.amount : -h.amount);
  const after = new Map<string, Kobo>();
  let running = 0;
  for (const h of [...history].reverse()) { running += delta(h); after.set(h.id, running); }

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
    <main className="mx-auto flex w-full flex-1 max-w-sm flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title={customer.name} onBack={onBack} />

      <section className={`${PAPER_EDGE} ${SHADOW_LG} rounded-[22px] p-5`}>
        <div className="flex items-center gap-3.5">
          <Tile name={customer.name} size={56} />
          <div className="min-w-0">
            <p className="truncate text-[19px] font-extrabold leading-tight">{customer.name}</p>
            <p className={`truncate text-[13px] ${MUTED}`}>{customer.phone ?? 'No phone number yet'}</p>
          </div>
        </div>
        <div className={`mt-4 border-t pt-4 ${RULE}`}>
          <Eyebrow>{balance > 0 ? 'Owes you' : 'Owes you nothing'}</Eyebrow>
          <p className={`mt-1.5 text-[40px] font-extrabold leading-none tracking-tight tabular-nums ${balance > 0 ? AMBER : GOOD}`}>
            {formatNaira(Math.max(balance, 0))}
          </p>
        </div>
        {balance > 0 && customer.phone && link && (
          <a href={link} target="_blank" rel="noopener noreferrer"
            onClick={() => void logReminder(businessId, customer.id, message)}
            className={`${BTN} mt-4 from-[#25D366] to-[#1DA851] shadow-[0_14px_26px_-12px_rgba(29,168,81,0.8)]`}>
            <WhatsAppIcon size={24} />Remind on WhatsApp
          </a>
        )}
      </section>

      {error && <Notice tone="warn">{error}</Notice>}
      {note && <Notice tone="ok">{note}</Notice>}

      {balance > 0 && !(customer.phone && link) && (
        <section className={`${CARD} flex flex-col gap-3 p-4`}>
          <div>
            <h2 className="font-extrabold">Add their phone number</h2>
            <p className={`text-[13px] ${MUTED}`}>{customer.phone ? 'That number does not look right.' : 'Then you can remind them on WhatsApp in one tap.'}</p>
          </div>
          <input inputMode="tel" aria-label="Phone number" placeholder="e.g. 0803 123 4567" value={phoneText}
            onChange={(e) => setPhoneText(e.target.value)} className={FIELD} />
          <button type="button" disabled={busy}
            onClick={() => void run(() => updateCustomerPhone(customer, phoneText), 'Phone number saved.')}
            className="min-h-12 rounded-2xl border border-[#14653A] font-bold text-[#14653A] transition active:scale-[0.98] disabled:opacity-50 dark:border-[#8FD6AC] dark:text-[#8FD6AC]">
            Save number
          </button>
        </section>
      )}

      {balance > 0 && (
        <section className={`${CARD} flex flex-col gap-4 p-4`}>
          <Eyebrow>They paid me</Eyebrow>
          <div className="flex items-center gap-2 rounded-[16px] border border-[#B9C6B8] bg-white px-4 transition focus-within:border-[#14653A] focus-within:ring-4 focus-within:ring-[#14653A]/15 dark:focus-within:ring-[#8FD6AC]/25">
            <span aria-hidden="true" className="text-[30px] font-extrabold text-[#6A6F62]">₦</span>
            <input inputMode="decimal" aria-label="Amount paid" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)}
              className="h-16 min-w-0 flex-1 bg-transparent text-[36px] font-extrabold tabular-nums text-black outline-none placeholder:text-[#B9C6B8]" />
          </div>
          <div className={`grid gap-2 ${half > 0 && half < balance ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <button type="button" onClick={() => setAmount(koboToInput(balance))}
              className={`min-h-11 rounded-full bg-[#14653A]/10 px-3 text-[14px] font-bold dark:bg-[#8FD6AC]/12 ${GOOD}`}>
              All · {formatNaira(balance)}
            </button>
            {half > 0 && half < balance && (
              <button type="button" onClick={() => setAmount(koboToInput(half))}
                className={`min-h-11 rounded-full bg-[#14653A]/10 px-3 text-[14px] font-bold dark:bg-[#8FD6AC]/12 ${GOOD}`}>
                Half · {formatNaira(half)}
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map((m) => (
              <Chip key={m.key} on={method === m.key} onClick={() => setMethod(m.key)}>{m.label}</Chip>
            ))}
          </div>
          <button type="button" disabled={busy} onClick={payNow} className={PRIMARY}>
            {busy ? 'Saving…' : 'Save payment'}
          </button>
        </section>
      )}

      <section>
        <div className="mb-2"><Eyebrow>History</Eyebrow></div>
        {history.length === 0 ? (
          <div className={`${CARD} px-4 py-7 text-center ${MUTED}`}>Nothing yet.</div>
        ) : (
          <ul className={`${CARD} overflow-hidden`}>
            {history.map((h) => {
              const d = delta(h);
              const label = h.kind === 'sale' && h.reversal ? 'Sale cancelled' : KIND_LABEL[h.kind];
              return (
                <li key={h.id} className={`flex min-h-[64px] items-center gap-3 border-b px-3.5 py-2.5 last:border-b-0 ${RULE}`}>
                  <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${
                    d > 0 ? 'bg-[#D9A21B]/20 text-[#8A5A00] dark:text-[#FFD27A]'
                    : h.kind === 'writeoff' ? 'bg-[#C9442F]/12 text-[#A12A1D] dark:bg-[#FFB4A8]/15 dark:text-[#FFB4A8]'
                    : 'bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]'}`}>
                    <Icon name={d > 0 ? 'plus' : h.kind === 'writeoff' ? 'minus' : 'check'} size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{label}</span>
                    <span className={`block text-[12px] ${MUTED}`}>{friendlyDate(h.date, today)}</span>
                  </span>
                  <span className="text-right">
                    <span className={`block text-[16px] font-extrabold tabular-nums ${d > 0 ? AMBER : GOOD}`}>{d > 0 ? '+' : '−'}{formatNaira(Math.abs(d))}</span>
                    <span className={`block text-[12px] tabular-nums ${MUTED}`}>Owed {formatNaira(Math.max(after.get(h.id) ?? 0, 0))}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {balance > 0 && canWriteOff && (
        <section className="flex flex-col gap-3">
          {!showWriteOff ? (
            <button type="button" onClick={() => setShowWriteOff(true)}
              className={`min-h-11 self-start rounded-full px-1 text-[14px] font-semibold underline ${BAD}`}>
              Give up on this debt…
            </button>
          ) : (
            <div className={`${CARD} flex flex-col gap-3 p-4`}>
              <p className={`flex items-start gap-2.5 rounded-[16px] bg-[#FFE7E3] p-3.5 text-[0.95rem] font-semibold text-[#A12A1D]`}>
                <span className="mt-0.5 shrink-0"><Icon name="alert" size={20} /></span>
                This counts as a loss in your profit report. Only do it if you will not collect it.
              </p>
              <input inputMode="decimal" aria-label="Amount to write off" value={woAmount} onChange={(e) => setWoAmount(e.target.value)} className={FIELD} />
              <input aria-label="Reason" placeholder="Why? (optional)" value={woReason} onChange={(e) => setWoReason(e.target.value)} className={FIELD} />
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={writeOff}
                  className="min-h-12 flex-1 rounded-2xl bg-gradient-to-br from-[#C9442F] to-[#A12A1D] font-bold text-white shadow-[0_12px_22px_-10px_rgba(161,42,29,0.75)] transition enabled:active:scale-[0.98] disabled:opacity-50">
                  Write it off
                </button>
                <button type="button" onClick={() => setShowWriteOff(false)}
                  className="min-h-12 rounded-2xl border border-[#B9C6B8] bg-white px-5 font-semibold">Cancel</button>
              </div>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
