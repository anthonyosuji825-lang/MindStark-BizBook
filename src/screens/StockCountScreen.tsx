import { useState, type ReactNode } from 'react';
import { Tile } from '../components/ItemCards';
import PageHeader from '../components/PageHeader';
import Icon from '../components/Icon';
import { CARD, EmptyEntries, FIELD, IconTile, Label, Notice, PRIMARY, SectionTitle } from '../components/StockBits';
import { clockTime } from '../db/attendance';
import { todayLagos } from '../db/db';
import { formatNaira } from '../db/money';
import {
  applyCount, canCount, canReviewCounts, countableItems, diffOf, dismissCount, listCounts, submitCount, valueOf, type CountEntry, type CountView,
} from '../db/stockCount';
import type { Member, StockCountLine } from '../db/types';
import { friendlyDate } from '../lib/friendlyDate';
import { useLive } from '../lib/useBusinessData';

const GHOST = 'flex h-14 w-full items-center justify-center rounded-2xl border border-[#B9C6B8] bg-white text-lg font-bold transition active:scale-[0.98] disabled:opacity-45';
const draftKey = (b: string, u: string) => `stockcount-draft:${b}:${u}`;
const readDraft = (key: string): Record<string, string> => { try { return JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, string>; } catch { return {}; } };
const writeDraft = (key: string, v: Record<string, string>) => { try { if (Object.keys(v).length) localStorage.setItem(key, JSON.stringify(v)); else localStorage.removeItem(key); } catch { /* private mode */ } };

const STATUS = {
  pending: { label: 'Waiting for review', cls: 'bg-[#FFF4DC] text-[#7A4B00]' },
  applied: { label: 'Stock adjusted', cls: 'bg-[#E6F2E9] text-[#14653A]' },
  dismissed: { label: 'Record only', cls: 'bg-[#E8EEE6] text-[#5B6B60]' },
} as const;

const qtyText = (n: number, unit: string) => `${n} ${unit}`;
function Gap({ line }: { line: Pick<StockCountLine, 'system_qty' | 'counted_qty' | 'unit'> }) {
  const d = diffOf(line);
  if (d === 0) return <span className="rounded-full bg-[#E6F2E9] px-2.5 py-0.5 text-[12.5px] font-bold text-[#14653A]">Matches</span>;
  return <span className={`rounded-full px-2.5 py-0.5 text-[12.5px] font-bold ${d < 0 ? 'bg-[#FFE7E3] text-[#A12A1D]' : 'bg-[#FFF4DC] text-[#7A4B00]'}`}>{d < 0 ? `${-d} ${line.unit} missing` : `${d} ${line.unit} extra`}</span>;
}

/** The lines that differ, with what each gap is worth. */
function Differences({ lines }: { lines: StockCountLine[] }) {
  const differ = lines.filter((l) => diffOf(l) !== 0);
  if (differ.length === 0) return <p className="text-[14px] text-[#5B6B60]">Everything counted matched.</p>;
  return (
    <ul className="flex flex-col divide-y divide-[#E3EAE1]">
      {differ.map((l) => (
        <li key={l.item_id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
          <Tile name={l.name} size={40} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{l.name}</span>
            <span className="block text-[13px] text-[#5B6B60]">System {qtyText(l.system_qty, l.unit)}, counted {qtyText(l.counted_qty, l.unit)}</span>
          </span>
          <span className="flex flex-col items-end gap-1"><Gap line={l} />{l.cost_kobo > 0 && <span className="text-[12.5px] text-[#5B6B60]">{formatNaira(valueOf(l))}</span>}</span>
        </li>
      ))}
    </ul>
  );
}

function Totals({ loss, extra }: { loss: number; extra: number }) {
  if (loss === 0 && extra === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-2.5 text-center">
      <div className="rounded-[14px] bg-[#FFE7E3] p-2.5"><span className="block text-[12px] font-semibold text-[#A12A1D]">Missing, at cost</span><span className="block font-extrabold tabular-nums text-[#A12A1D]">{formatNaira(loss)}</span></div>
      <div className="rounded-[14px] bg-[#FFF4DC] p-2.5"><span className="block text-[12px] font-semibold text-[#7A4B00]">Extra, at cost</span><span className="block font-extrabold tabular-nums text-[#7A4B00]">{formatNaira(extra)}</span></div>
    </div>
  );
}

/** Count the shelf and compare it with BizBook. */
export default function StockCountScreen({ tabs, businessId, me, onBack }: { tabs?: ReactNode; businessId: string; me: Member; onBack: () => void }) {
  const reviewer = canReviewCounts(me);
  const key = draftKey(businessId, me.user_id);
  const [mode, setMode] = useState<'list' | 'count' | 'review'>('list');
  const [values, setValues] = useState<Record<string, string>>(() => readDraft(key));
  const [search, setSearch] = useState('');
  const [note, setNote] = useState('');
  const [adjust, setAdjust] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const rows = useLive(() => countableItems(businessId), [] as Awaited<ReturnType<typeof countableItems>>, [businessId]);
  const counts = useLive(() => listCounts(businessId, me), [] as CountView[], [businessId, me.role, me.user_id]);
  const today = todayLagos();

  const set = (id: string, v: string) => { const next = { ...values, [id]: v }; if (v.trim() === '') delete next[id]; setValues(next); writeDraft(key, next); };
  const entries: CountEntry[] = rows.filter((r) => values[r.item.id] !== undefined && values[r.item.id].trim() !== '' && Number.isFinite(Number(values[r.item.id])))
    .map((r) => ({ itemId: r.item.id, counted: Number(values[r.item.id]) }));
  const differ = entries.filter((e) => { const r = rows.find((x) => x.item.id === e.itemId)!; return Math.round((e.counted - r.onHand) * 1000) !== 0; });
  const preview: StockCountLine[] = entries.map((e) => { const r = rows.find((x) => x.item.id === e.itemId)!; return { item_id: r.item.id, name: r.item.name, unit: r.item.base_unit, system_qty: r.onHand, counted_qty: e.counted, cost_kobo: r.item.cost_price_kobo ?? 0 }; });
  const loss = preview.filter((l) => diffOf(l) < 0).reduce((s, l) => s + valueOf(l), 0);
  const extra = preview.filter((l) => diffOf(l) > 0).reduce((s, l) => s + valueOf(l), 0);

  async function run(fn: () => Promise<string>) {
    setBusy(true); setError(''); setMessage('');
    try { setMessage(await fn()); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }
  const save = () => run(async () => {
    const c = await submitCount(businessId, me, entries, { note, adjust });
    setValues({}); writeDraft(key, {}); setNote(''); setMode('list'); setAdjust(true);
    return c.status === 'pending' ? 'Sent. The owner or a manager will review it before any stock changes.'
      : c.status === 'dismissed' ? 'Saved. The stock was left as it is.'
      : c.differ_items === 0 ? 'Saved. Everything matched.' : 'Saved, and your stock now matches the count.';
  });

  const q = search.trim().toLowerCase();
  const shown = q ? rows.filter((r) => r.item.name.toLowerCase().includes(q)) : rows;

  return (
    <main className="mx-auto flex w-full flex-1 max-w-sm flex-col gap-4 p-4 pb-28 lg:max-w-[760px] lg:p-8">
      <PageHeader title={mode === 'list' ? 'Stock count' : mode === 'count' ? 'Counting' : 'Check your count'} onBack={mode === 'list' ? onBack : () => { setMode(mode === 'review' ? 'count' : 'list'); setError(''); }} />
      {mode === 'list' && tabs}

      {message && <Notice tone="ok">{message}</Notice>}
      {error && <Notice tone="warn">{error}</Notice>}

      {mode === 'list' && (
        <>
          <section className={`${CARD} flex flex-col gap-3.5 p-4`}>
            <div className="flex items-start gap-3.5">
              <IconTile name="stock" tone="bg-[#E6F2E9] text-[#14653A]" />
              <p className="text-[0.95rem] text-[#5B6B60]">
                Count what is really on the shelf and BizBook shows where it differs from its figures. Count when nobody is buying, so the figures do not move while you count.
              </p>
            </div>
            {canCount(me) ? (
              rows.length === 0 ? <Notice tone="warn">You have no items that keep stock yet.</Notice> : (
                <button type="button" onClick={() => { setMode('count'); setMessage(''); setError(''); }} className={PRIMARY}>
                  {Object.keys(values).length > 0 ? `Continue your count (${Object.keys(values).length})` : 'Start a count'}
                </button>
              )
            ) : <Notice tone="warn">You are not allowed to count stock. Ask the owner.</Notice>}
          </section>

          <section className="flex flex-col gap-3">
            <SectionTitle title="Past counts" />
            {counts.length === 0 ? <EmptyEntries icon="stock" title="No counts yet" text="When you count your stock, it is kept here." /> : (
              <ul className="flex flex-col gap-3">
                {counts.map((c) => {
                  const s = STATUS[c.status];
                  const isOpen = open === c.id;
                  return (
                    <li key={c.id} className={`${CARD} flex flex-col`}>
                      <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : c.id)} className="flex min-h-[72px] items-center gap-3 p-3.5 text-left">
                        <span className="min-w-0 flex-1">
                          <span className="block font-extrabold">{friendlyDate(c.count_date, today)} <span className="font-normal text-[#5B6B60]">· {c.counted_by === me.user_id ? 'you' : c.name}, {clockTime(c.created_at)}</span></span>
                          <span className="mt-0.5 block text-[13px] text-[#5B6B60]">
                            {c.differ_items === 0 ? `All ${c.counted_items} counted matched` : `${c.differ_items} of ${c.counted_items} differ${c.loss_kobo > 0 ? `, ${formatNaira(c.loss_kobo)} missing` : ''}`}
                          </span>
                        </span>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-bold ${s.cls}`}>{s.label}</span>
                      </button>
                      {isOpen && (
                        <div className="flex flex-col gap-3.5 border-t border-[#E3EAE1] p-3.5">
                          <Totals loss={c.loss_kobo} extra={c.extra_kobo} />
                          <Differences lines={c.lines} />
                          {c.note && <p className="text-[13.5px] italic text-[#5B6B60]">“{c.note}”</p>}
                          {c.status === 'pending' && reviewer && (
                            <div className="flex flex-col gap-2">
                              <button type="button" disabled={busy} onClick={() => void run(async () => { await applyCount(c, me); setOpen(null); return 'Done. Your stock now matches this count.'; })} className={PRIMARY}>Adjust my stock to match</button>
                              <button type="button" disabled={busy} onClick={() => void run(async () => { await dismissCount(c, me); setOpen(null); return 'Kept as a record. Your stock was not changed.'; })} className={GHOST}>Keep the record only</button>
                              <p className="text-[12.5px] text-[#5B6B60]">Only what was found at the count is adjusted, so sales made since do not matter.</p>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {mode === 'count' && (
        <>
          <label className="relative block">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5B6B60]"><Icon name="search" size={20} /></span>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find an item" aria-label="Find an item" className={`${FIELD} !pl-11`} />
          </label>
          <p className="text-[13.5px] text-[#5B6B60]">Type what you counted. Leave an item empty if you did not count it.</p>
          <ul className="flex flex-col gap-2.5">
            {shown.map(({ item, onHand }) => {
              const raw = values[item.id] ?? '';
              const n = raw.trim() === '' ? null : Number(raw);
              const d = n !== null && Number.isFinite(n) ? Math.round((n - onHand) * 1000) / 1000 : null;
              return (
                <li key={item.id} className={`${CARD} flex items-center gap-3 p-3`}>
                  <Tile name={item.name} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{item.name}</span>
                    <span className="block text-[13px] text-[#5B6B60]">BizBook says {onHand} {item.base_unit}</span>
                    {d !== null && <span className="mt-1 inline-block"><Gap line={{ system_qty: onHand, counted_qty: n!, unit: item.base_unit }} /></span>}
                  </span>
                  <input inputMode="decimal" aria-label={`Counted ${item.name}`} placeholder="–" value={raw} onChange={(e) => set(item.id, e.target.value.replace(',', '.'))}
                    className="h-14 w-24 shrink-0 rounded-[14px] border border-[#B9C6B8] bg-white px-2 text-center text-lg font-bold text-black outline-none focus:border-[#14653A] focus:ring-4 focus:ring-[#14653A]/15" />
                </li>
              );
            })}
            {shown.length === 0 && <li className="py-6 text-center text-[#5B6B60]">No item matches “{search}”.</li>}
          </ul>
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#E3EAE1] bg-[#F6F3EA]/95 p-3 backdrop-blur lg:left-[var(--sidebar-w,0px)]">
            <div className="mx-auto flex max-w-sm items-center gap-3 lg:max-w-[760px]">
              <span className="min-w-0 flex-1 text-[13.5px] leading-tight text-[#5B6B60]"><b className="text-[15px] text-black">{entries.length}</b> of {rows.length} counted<br />{differ.length} {differ.length === 1 ? 'differs' : 'differ'}</span>
              <button type="button" disabled={entries.length === 0} onClick={() => { setMode('review'); setError(''); }} className={`${PRIMARY} !h-12 !w-auto px-6 !text-base`}>Check count</button>
            </div>
          </div>
        </>
      )}

      {mode === 'review' && (
        <>
          <section className={`${CARD} flex flex-col gap-3.5 p-4`}>
            <p className="font-extrabold">{entries.length} counted, {differ.length} {differ.length === 1 ? 'differs' : 'differ'}</p>
            <Totals loss={loss} extra={extra} />
            <Differences lines={preview} />
          </section>
          <label className="flex flex-col gap-1.5">
            <Label>Note (optional)</Label>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. Monthly count, back shelf only" className={FIELD} />
          </label>
          {reviewer && differ.length > 0 && (
            <label className={`${CARD} flex items-start gap-3 p-4`}>
              <input type="checkbox" checked={adjust} onChange={(e) => setAdjust(e.target.checked)} className="mt-1 size-5 accent-[#14653A]" />
              <span><span className="block font-bold">Adjust my stock to match this count</span><span className="block text-[13px] text-[#5B6B60]">Missing items count as a loss. Untick to keep only the record.</span></span>
            </label>
          )}
          {!reviewer && differ.length > 0 && <Notice tone="ok">The owner or a manager will review this before any stock changes.</Notice>}
          <button type="button" disabled={busy} onClick={() => void save()} className={adjust || !reviewer || differ.length === 0 ? PRIMARY : GHOST}>
            {busy ? 'Saving…' : !reviewer && differ.length > 0 ? 'Send for review' : reviewer && differ.length > 0 && !adjust ? 'Save the record only' : reviewer && differ.length > 0 ? 'Save and adjust stock' : 'Save count'}
          </button>
        </>
      )}
    </main>
  );
}
