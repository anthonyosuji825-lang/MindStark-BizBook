import { useMemo, useState, type ReactNode } from 'react';
import PageHeader from '../components/PageHeader';
import Icon from '../components/Icon';
import { todayLagos } from '../db/db';
import { formatNaira, nairaToKobo } from '../db/money';
import {
  addSupplierDebt, cancelSupplierDebt, dueText, listSupplierDebts, openDebts, paySupplier, totalOwed,
  undoSupplierPayment, type DebtView,
} from '../db/supplierDebts';
import type { PaymentMethod } from '../db/types';
import { friendlyDate } from '../lib/friendlyDate';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

const METHODS: { key: PaymentMethod; label: string }[] = [
  { key: 'cash', label: 'Cash' }, { key: 'transfer', label: 'Transfer' }, { key: 'pos', label: 'POS' },
];
const BAD = 'text-[#A12A1D] dark:text-[#FFB4A8]';
const AMBER = 'text-[#8A5A00] dark:text-[#FFD27A]';
const GOOD = 'text-[#14653A] dark:text-[#8FD6AC]';
const RULE = 'border-[#E4DFCF] dark:border-[#2A3A30]';

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`min-h-11 rounded-full border px-4 text-[15px] font-semibold transition active:scale-[0.97] ${
        on ? 'border-[#14653A] bg-[#14653A] text-white' : `${RULE} bg-[#FFFDF8] dark:bg-[#18221C]`}`}>
      {children}
    </button>
  );
}

const dueTone = (dueIn: number | null) => (dueIn === null ? MUTED : dueIn < 0 ? BAD : dueIn <= 2 ? AMBER : MUTED);

function DebtCard({ v, businessId, today, open, onToggle }: {
  v: DebtView; businessId: string; today: string; open: boolean; onToggle: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const settled = v.balance <= 0 && !v.cancelled;

  async function guard(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  const pay = (kobo: number | null) => guard(async () => {
    if (kobo === null) throw new Error('Type how much you paid.');
    await paySupplier(businessId, v.debt.id, kobo, method);
    setAmount('');
  });

  return (
    <li className={`${CARD} overflow-hidden`}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-3 p-4 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-extrabold">{v.supplier}</span>
          <span className={`block text-[14px] font-semibold ${settled ? GOOD : dueTone(v.dueIn)}`}>
            {settled ? 'Paid in full' : dueText(v.dueIn)}{v.debt.due_on && !settled ? ` · ${friendlyDate(v.debt.due_on, today)}` : ''}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-lg font-extrabold tabular-nums">{formatNaira(v.balance)}</span>
          {v.paid > 0 && <span className={`block text-[13px] ${MUTED}`}>of {formatNaira(v.amount)}</span>}
        </span>
      </button>

      {open && (
        <div className={`flex flex-col gap-3 border-t ${RULE} p-4`}>
          {v.debt.description && <p className={`text-[15px] ${MUTED}`}>{v.debt.description}</p>}
          <p className={`text-[13px] ${MUTED}`}>Recorded {friendlyDate(v.debt.occurred_on, today)}</p>

          {v.payments.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {v.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 text-[15px]">
                  <span>Paid {formatNaira(p.amount_kobo)} <span className={MUTED}>· {friendlyDate(p.occurred_on, today)}{p.method ? ` · ${p.method}` : ''}</span></span>
                  <button type="button" disabled={busy} onClick={() => void guard(() => undoSupplierPayment(businessId, p))}
                    className="min-h-11 px-2 text-[14px] font-bold text-[#A12A1D] dark:text-[#FFB4A8]">Undo</button>
                </li>
              ))}
            </ul>
          )}

          {v.balance > 0 && (
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1.5">
                <span className={EYEBROW}>Amount paid (₦)</span>
                <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={String(v.balance / 100)} className={FIELD} />
              </label>
              <div className="flex flex-wrap gap-2">
                {METHODS.map((m) => <Chip key={m.key} on={method === m.key} onClick={() => setMethod(m.key)}>{m.label}</Chip>)}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={busy} onClick={() => void pay(nairaToKobo(amount))} className={`${PRIMARY} !text-base`}>Record payment</button>
                <button type="button" disabled={busy} onClick={() => void pay(v.balance)} className={`${GHOST} !text-base`}>Paid it all</button>
              </div>
            </div>
          )}

          {v.payments.length === 0 && !v.cancelled && (
            <button type="button" disabled={busy}
              onClick={() => { if (window.confirm(`Cancel this debt to ${v.supplier}? Use this only if it was entered by mistake.`)) void guard(() => cancelSupplierDebt(businessId, v.debt.id)); }}
              className={`min-h-11 self-start text-[14px] font-bold ${BAD}`}>Entered by mistake? Cancel it</button>
          )}
          {error && <p role="alert" className={NOTE_WARN}><span className="mt-0.5 shrink-0"><Icon name="alert" size={20} /></span>{error}</p>}
        </div>
      )}
    </li>
  );
}

export default function SupplierDebtsScreen({ businessId, tabs, onBack }: { businessId: string; tabs?: ReactNode; onBack: () => void }) {
  const today = todayLagos();
  const views = useLive(() => listSupplierDebts(businessId, today), [] as DebtView[], [businessId, today]);
  const open = useMemo(() => openDebts(views), [views]);
  const settled = useMemo(() => views.filter((v) => !v.cancelled && v.balance <= 0), [views]);
  const owed = totalOwed(views);
  const late = open.filter((v) => v.dueIn !== null && v.dueIn < 0);
  const lateTotal = late.reduce((s, v) => s + v.balance, 0);
  const names = useMemo(() => [...new Set(views.map((v) => v.supplier))].sort(), [views]);

  const [adding, setAdding] = useState(false);
  const [supplier, setSupplier] = useState('');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState('');
  const [what, setWhat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showPaid, setShowPaid] = useState(false);

  async function save() {
    setBusy(true); setError(null); setSaved(null);
    try {
      const kobo = nairaToKobo(amount);
      if (kobo === null) throw new Error('Type how much you owe.');
      const d = await addSupplierDebt(businessId, { supplier, amount_kobo: kobo, due_on: due || null, description: what });
      setSaved(`Saved: ${formatNaira(kobo)} owed to ${d.supplier}.`);
      setSupplier(''); setAmount(''); setDue(''); setWhat(''); setAdding(false);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Who I owe" onBack={onBack} />
      {tabs}

      <section className={`${CARD} p-5`}>
        <p className={EYEBROW}>Owed to suppliers</p>
        <p className="mt-1 text-[34px] font-extrabold leading-none tabular-nums">{formatNaira(owed)}</p>
        <p className={`mt-2 text-[14px] ${MUTED}`}>
          {open.length === 0 ? 'You do not owe any supplier right now.' : `${open.length} ${open.length === 1 ? 'debt' : 'debts'} open`}
          {late.length > 0 && <span className={`font-bold ${BAD}`}> · {late.length} late ({formatNaira(lateTotal)})</span>}
        </p>
        <p className={`mt-2 text-[13px] ${MUTED}`}>This list does not change your profit. Stock you buy on credit is counted when you sell it.</p>
      </section>

      {saved && <p role="status" className={NOTE_OK}><span className="mt-0.5 shrink-0"><Icon name="check" size={20} /></span>{saved}</p>}

      {adding ? (
        <form onSubmit={(e) => { e.preventDefault(); void save(); }} className={`${CARD} flex flex-col gap-3 p-4`}>
          <h2 className={EYEBROW}>New debt</h2>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">Who do you owe?</span>
            <input list="supplier-names" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Supplier name" maxLength={80} className={FIELD} />
            <datalist id="supplier-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">How much (₦)?</span>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className={FIELD} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">Pay by (optional)</span>
            <input type="date" value={due} min={today} onChange={(e) => setDue(e.target.value)} className={FIELD} />
            <span className={`text-[13px] ${MUTED}`}>You get a reminder two days before, on the day, and again if it is late.</span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold">What was it for? (optional)</span>
            <input value={what} onChange={(e) => setWhat(e.target.value)} placeholder="e.g. 20 cartons of indomie" maxLength={200} className={FIELD} />
          </label>
          {error && <p role="alert" className={NOTE_WARN}><span className="mt-0.5 shrink-0"><Icon name="alert" size={20} /></span>{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => { setAdding(false); setError(null); }} className={GHOST}>Cancel</button>
            <button type="submit" disabled={busy} className={PRIMARY}>Save debt</button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => { setAdding(true); setSaved(null); }} className={PRIMARY}>
          <Icon name="plus" size={22} /> Add a debt
        </button>
      )}

      {open.length > 0 && (
        <ul className="flex flex-col gap-3">
          {open.map((v) => (
            <DebtCard key={v.debt.id} v={v} businessId={businessId} today={today} open={openId === v.debt.id}
              onToggle={() => setOpenId(openId === v.debt.id ? null : v.debt.id)} />
          ))}
        </ul>
      )}

      {settled.length > 0 && (
        <section className="flex flex-col gap-3">
          <button type="button" onClick={() => setShowPaid((s) => !s)} aria-expanded={showPaid} className={`${EYEBROW} min-h-11 self-start`}>
            Paid up ({settled.length}) {showPaid ? '▴' : '▾'}
          </button>
          {showPaid && (
            <ul className="flex flex-col gap-3">
              {settled.map((v) => (
                <DebtCard key={v.debt.id} v={v} businessId={businessId} today={today} open={openId === v.debt.id}
                  onToggle={() => setOpenId(openId === v.debt.id ? null : v.debt.id)} />
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
