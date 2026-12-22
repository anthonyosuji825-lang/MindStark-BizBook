import { useState } from 'react';
import Icon from '../components/Icon';
import PageHeader from '../components/PageHeader';
import { Tile } from '../components/ItemCards';
import { listArchive, restoreSale, type ArchivedSale } from '../db/archive';
import { db, todayLagos } from '../db/db';
import { formatNaira } from '../db/money';
import { friendlyDate } from '../lib/friendlyDate';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

interface Row extends ArchivedSale { what: string; customer: string; cancelledBy: string; restoredBy: string }

const when = (iso: string) => new Date(iso).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function SaleArchiveScreen({ businessId, canRestore, onBack }: { businessId: string; canRestore: boolean; onBack: () => void }) {
  const today = todayLagos();
  const [tab, setTab] = useState<'archived' | 'restored'>('archived');
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const rows = useLive<Row[]>(async () => {
    const list = await listArchive(businessId);
    const items = new Map((await db.items.where('business_id').equals(businessId).toArray()).map((i) => [i.id, i.name]));
    const customers = new Map((await db.customers.where('business_id').equals(businessId).toArray()).map((c) => [c.id, c.name]));
    const people = new Map((await db.members.where('business_id').equals(businessId).toArray()).map((m) => [m.user_id, m.display_name || 'Team member']));
    const who = (id?: string | null) => (id ? people.get(id) ?? 'Someone' : 'Someone');
    const out: Row[] = [];
    for (const a of list) {
      const lines = await db.sale_lines.where('sale_id').equals(a.sale.id).toArray();
      const first = lines[0];
      out.push({
        ...a,
        what: first ? `${first.quantity} × ${items.get(first.item_id) ?? 'Item'}${lines.length > 1 ? ` +${lines.length - 1} more` : ''}` : 'Sale',
        customer: a.sale.customer_id ? customers.get(a.sale.customer_id) ?? '' : '',
        cancelledBy: who(a.reversal.created_by),
        restoredBy: who(a.restoredAs?.created_by),
      });
    }
    return out;
  }, [], [businessId]);

  const waiting = rows.filter((r) => !r.restoredAs);
  const back = rows.filter((r) => r.restoredAs);
  const shown = tab === 'archived' ? waiting : back;

  async function restore(r: Row) {
    setBusy(true);
    setError('');
    try {
      await restoreSale(r.sale, note);
      setOpen(null);
      setNote('');
      setDone('Sale restored. It counts in your sales, stock and debts again.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Archive" onBack={onBack} />
      <p className={`-mt-2 text-[14px] leading-snug ${MUTED}`}>
        Cancelled sales are kept here with the reason. They do not count in your sales, profit, stock or customer debts. Restore one if the reason is settled.
      </p>

      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
        {([['archived', 'Archived', waiting.length], ['restored', 'Restored', back.length]] as const).map(([k, label, n]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setOpen(null); setError(''); }}
            className={`min-h-11 rounded-[11px] text-[14.5px] transition ${tab === k
              ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
              : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`}>{label} · {n}</button>
        ))}
      </div>

      {done && <p role="status" className={NOTE_OK}>{done}</p>}

      {shown.length === 0 ? (
        <div className={`${CARD} flex flex-col items-center gap-1 px-4 py-9 text-center`}>
          <span className="flex size-14 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name="archive" size={26} /></span>
          <span className="mt-2 text-lg font-extrabold">{tab === 'archived' ? 'Nothing in the Archive' : 'Nothing restored yet'}</span>
          <span className={`text-[13px] ${MUTED}`}>{tab === 'archived' ? 'When you cancel a sale it will be kept here, with the reason.' : 'Sales you restore will be listed here.'}</span>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((r) => {
            const id = r.sale.id;
            return (
              <li key={id} className={`${CARD} flex flex-col gap-3 p-3.5`}>
                <div className="flex items-center gap-3">
                  <Tile name={r.what.replace(/^[\d.]+ × /, '')} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{r.what}</span>
                    <span className={`block truncate text-[12.5px] ${MUTED}`}>{r.customer ? `${r.customer} · ` : ''}Sold {friendlyDate(r.sale.occurred_on, today).replace(/^Today/, "today").replace(/^Yesterday/, "yesterday")}</span>
                  </span>
                  <span className="shrink-0 text-[17px] font-extrabold tabular-nums">{formatNaira(r.sale.total_kobo)}</span>
                </div>

                <div className="rounded-[14px] bg-[#FFF4DC] p-3 text-[#7A4B00] dark:bg-[#3A2E12] dark:text-[#FFD27A]">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] opacity-75">Why it was cancelled</p>
                  <p className="mt-1 font-semibold">{r.reason ?? 'No reason was recorded.'}</p>
                  <p className="mt-1 text-[12.5px] opacity-80">{r.cancelledBy} · {when(r.reversal.created_at)} · {r.goodsReturned ? 'Goods back in stock' : 'Goods not returned to stock'}</p>
                </div>

                {r.restoredAs && (
                  <div className="rounded-[14px] bg-[#E6F2E9] p-3 text-[#14653A] dark:bg-[#17301F] dark:text-[#8FD6AC]">
                    <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] opacity-75">Why it was restored</p>
                    <p className="mt-1 font-semibold">{r.restoreNote ?? 'No note.'}</p>
                    <p className="mt-1 text-[12.5px] opacity-80">{r.restoredBy} · {when(r.restoredAs.created_at)}</p>
                  </div>
                )}

                {!r.restoredAs && canRestore && (open === id ? (
                  <div className="flex flex-col gap-3">
                    <label className="flex flex-col gap-1.5">
                      <span className={EYEBROW}>Why are you restoring it?</span>
                      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Customer has paid" className={FIELD} />
                    </label>
                    {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
                    <div className="flex gap-2">
                      <button type="button" disabled={busy || note.trim().length < 3} onClick={() => void restore(r)} className={`${PRIMARY} !min-h-12 flex-1 !text-base`}>
                        {busy ? 'Restoring…' : 'Restore sale'}
                      </button>
                      <button type="button" onClick={() => { setOpen(null); setNote(''); setError(''); }} className={GHOST}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => { setOpen(id); setNote(''); setError(''); setDone(''); }} className={`${GHOST} gap-2 font-bold !text-[#14653A] dark:!text-[#8FD6AC]`}>
                    <Icon name="undo" size={18} />Restore this sale
                  </button>
                ))}
              </li>
            );
          })}
        </ul>
      )}
      {!canRestore && waiting.length > 0 && tab === 'archived' && <p className={`text-center text-[13px] ${MUTED}`}>Only the owner or a manager can restore a sale.</p>}
    </main>
  );
}
