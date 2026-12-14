import { useState } from 'react';
import Dexie from 'dexie';
import { db } from '../db/db';
import { LOSS_REASONS, undoStockLoss, visibleLosses, writeOffStock } from '../db/lostStock';
import { formatNaira } from '../db/money';
import type { StockMovement } from '../db/types';
import { useItems, useLive, useStock } from '../lib/useBusinessData';

export default function LostStockScreen({ businessId, onBack }: { businessId: string; onBack: () => void }) {
  const items = useItems(businessId);
  const stock = useStock(businessId);
  const losses = useLive<StockMovement[]>(
    async () =>
      visibleLosses(
        await db.stock_movements
          .where('[business_id+occurred_on]')
          .between([businessId, Dexie.minKey], [businessId, Dexie.maxKey])
          .toArray(),
      ).slice(0, 10),
    [],
    [businessId],
  );

  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState<string>(LOSS_REASONS[0]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const item = items.find((i) => i.id === itemId) ?? null;
  const itemsById = new Map(items.map((i) => [i.id, i]));
  const onHand = item ? stock.get(item.id) ?? 0 : 0;

  async function save() {
    setError(null);
    setNote(null);
    if (!item) return setError('Pick the item first.');
    const quantity = Number(qty);
    if (!(quantity > 0)) return setError('Enter how many were lost, for example 3.');
    setBusy(true);
    try {
      await writeOffStock(businessId, item, quantity, reason);
      setNote(`Saved. ${quantity} ${item.base_unit} of ${item.name} written off as a loss.`);
      setQty('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function undo(loss: StockMovement) {
    setError(null);
    setNote(null);
    try {
      await undoStockLoss(businessId, loss);
      setNote('Loss undone. The stock was put back.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm lg:max-w-3xl lg:p-8 flex-col gap-4 p-5 pb-10">
      <header className="-mx-5 -mt-5 flex items-center justify-between gap-3 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <h1 className="text-2xl font-bold">Lost stock</h1>
        <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-[#7FB595] px-3">
          Back
        </button>
      </header>

      <p className="text-gray-600">
        Expired, damaged or missing goods. This takes them off your stock and counts them as a loss in
        your profit report, so nothing disappears quietly.
      </p>

      {items.length === 0 ? (
        <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">You have no items yet.</p>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-lg">
            Which item?
            <select value={itemId} onChange={(e) => { setItemId(e.target.value); setError(null); setNote(null); }}
              className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg">
              <option value="">— pick an item —</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </label>

          {item && (
            <>
              <p className="text-gray-600">You have {onHand} {item.base_unit} in stock.</p>
              {item.cost_price_kobo === null && (
                <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">
                  This item has no cost price, so the loss will count as ₦0. Add the cost price on the Items screen first.
                </p>
              )}
              <label className="flex flex-col gap-1 text-lg">
                How many were lost? ({item.base_unit})
                <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)}
                  className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                {LOSS_REASONS.map((r) => (
                  <button key={r} type="button" onClick={() => setReason(r)}
                    className={`rounded-xl border p-3 ${reason === r ? 'border-[#14653A] bg-[#DDF0E2] font-semibold ring-1 ring-[#14653A]' : 'border-[#B9C6B8] bg-white'}`}>
                    {r}
                  </button>
                ))}
              </div>
            </>
          )}

          {error && <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
          {note && <p className="rounded-2xl bg-green-100 p-3 text-green-900">{note}</p>}

          <button type="button" disabled={busy || !item} onClick={() => void save()}
            className="rounded-2xl bg-red-700 p-5 text-xl font-semibold text-white disabled:opacity-50">
            {busy ? 'Saving…' : 'Record the loss'}
          </button>
        </>
      )}

      <section>
        <h2 className="mb-2 text-lg font-semibold">Recent losses</h2>
        {losses.length === 0 ? (
          <p className="text-gray-600">None yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {losses.map((m) => {
              const it = itemsById.get(m.item_id);
              const value = Math.round(-m.change_qty * (m.unit_cost_kobo ?? 0));
              return (
                <li key={m.id} className="flex items-center justify-between rounded-2xl border border-[#D5DED3] bg-white p-3">
                  <span>
                    <span className="block font-semibold">{it?.name ?? 'Item'}</span>
                    <span className="block text-sm text-gray-500">
                      {-m.change_qty} {it?.base_unit ?? ''} · {m.note} · {m.occurred_on}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="font-semibold text-red-700">{formatNaira(value)}</span>
                    <button type="button" onClick={() => void undo(m)} className="text-sm text-red-700 underline">
                      Undo
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}