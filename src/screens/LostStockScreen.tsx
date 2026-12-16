import PageHeader from '../components/PageHeader';
import type { ReactNode } from 'react';
import Picker from '../components/Picker';
import { CARD, Chip, DANGER, EmptyEntries, EntryCard, FIELD, IconTile, Label, Notice, PickedItem, SectionTitle } from '../components/StockBits';
import { friendlyDate } from '../lib/friendlyDate';
import { useState } from 'react';
import Dexie from 'dexie';
import { db, todayLagos } from '../db/db';
import { LOSS_REASONS, undoStockLoss, visibleLosses, writeOffStock } from '../db/lostStock';
import { formatNaira } from '../db/money';
import type { StockMovement } from '../db/types';
import { useItems, useLive, useStock } from '../lib/useBusinessData';

export default function LostStockScreen({ tabs, businessId, onBack }: {
  tabs?: ReactNode; businessId: string; onBack: () => void }) {
  const items = useItems(businessId).filter((i) => i.tracks_stock);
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

  const today = todayLagos();
  const qtyN = Number(qty);
  const lossValue = item && qtyN > 0 ? Math.round(qtyN * (item.cost_price_kobo ?? 0)) : null;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col gap-4 p-4 pb-10 lg:max-w-[1180px] lg:p-8">
      <PageHeader title="Lost stock" onBack={onBack} />

      {tabs}

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
        <div className="flex flex-col gap-4">
          <div className={`${CARD} flex items-start gap-3.5 p-4`}>
            <IconTile name="alert" tone="bg-[#FFE7E3] text-[#A12A1D]" />
            <p className="text-[0.95rem] text-[#5B6B60]">
              Expired, damaged or missing goods. This takes them off your stock and counts them as a loss in
              your profit report, so nothing disappears quietly.
            </p>
          </div>

          {items.length === 0 ? (
            <Notice tone="warn">You have no items yet.</Notice>
          ) : (
            <section className={`${CARD} flex flex-col gap-4 p-4`}>
              <Picker row icon="stock" label="Which item?" placeholder="Pick an item" value={itemId} options={items}
                onPick={(id) => { setItemId(id); setError(null); setNote(null); }} />

              {item && (
                <>
                  <PickedItem name={item.name}>
                    <span className="font-semibold text-[#14653A]">{onHand} {item.base_unit}</span> in stock
                  </PickedItem>
                  {item.cost_price_kobo === null && (
                    <Notice tone="warn">This item has no cost price, so the loss will count as ₦0. Add the cost price on the Items screen first.</Notice>
                  )}

                  <label className="flex flex-col gap-1.5">
                    <Label>How many were lost? ({item.base_unit})</Label>
                    <input inputMode="decimal" placeholder="0" value={qty} onChange={(e) => setQty(e.target.value)} className={FIELD} />
                  </label>

                  <div className="flex flex-col gap-2">
                    <Label>What happened?</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {LOSS_REASONS.map((r) => (
                        <Chip key={r} tone="red" on={reason === r} onClick={() => setReason(r)}>{r}</Chip>
                      ))}
                    </div>
                  </div>

                  {lossValue !== null && (
                    <div className="flex flex-col gap-1 rounded-[16px] bg-[#FFE7E3] p-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[0.95rem] text-[#A12A1D]">Loss value</span>
                        <span className="text-xl font-extrabold text-[#A12A1D]">{formatNaira(lossValue)}</span>
                      </div>
                      {qtyN > onHand && (
                        <span className="text-[13px] text-[#A12A1D]">You only have {onHand} {item.base_unit} in stock.</span>
                      )}
                    </div>
                  )}
                </>
              )}

              {error && <Notice tone="warn">{error}</Notice>}
              {note && <Notice tone="ok">{note}</Notice>}

              <button type="button" disabled={busy || !item} onClick={() => void save()} className={DANGER}>
                {busy ? 'Saving…' : 'Record the loss'}
              </button>
            </section>
          )}
        </div>

        <section className="flex flex-col gap-3">
          <SectionTitle title="Recent losses" count={losses.length} />
          {losses.length === 0 ? (
            <EmptyEntries icon="alert" title="No losses recorded" text="Good news. Anything you write off will show here." />
          ) : (
            <ul className="flex flex-col gap-2.5">
              {losses.map((m) => {
                const it = itemsById.get(m.item_id);
                const value = Math.round(-m.change_qty * (m.unit_cost_kobo ?? 0));
                return (
                  <EntryCard key={m.id} name={it?.name ?? 'Item'}
                    tag={m.note ? <span className="rounded-full bg-[#FFE7E3] px-2 py-0.5 text-[12px] font-semibold text-[#A12A1D]">{m.note}</span> : undefined}
                    sub={`${-m.change_qty} ${it?.base_unit ?? ''} · ${friendlyDate(m.occurred_on, today)}`}
                    amount={`−${formatNaira(value)}`} amountClass="text-[#A12A1D]" onUndo={() => void undo(m)} />
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
