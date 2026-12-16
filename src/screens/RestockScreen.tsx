import PageHeader from '../components/PageHeader';
import type { ReactNode } from 'react';
import Picker from '../components/Picker';
import { CARD, Chip, EmptyEntries, EntryCard, FIELD, Label, Notice, PRIMARY, PickedItem, SectionTitle } from '../components/StockBits';
import { friendlyDate } from '../lib/friendlyDate';
import { useState } from 'react';
import Dexie from 'dexie';
import { db, todayLagos } from '../db/db';
import { formatNaira, lineTotal, nairaToKobo, weightedAverageCost } from '../db/money';
import { addItemUnit, recordPurchase, undoPurchase } from '../db/restock';
import type { ItemUnit, PaymentMethod, Purchase } from '../db/types';
import { koboToInput, useItems, useLive, useStock } from '../lib/useBusinessData';

const METHODS: { key: PaymentMethod; label: string }[] = [
  { key: 'cash', label: 'Cash' },
  { key: 'transfer', label: 'Transfer' },
  { key: 'pos', label: 'POS' },
];

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export default function RestockScreen({ tabs, businessId, onBack }: {
  tabs?: ReactNode; businessId: string; onBack: () => void }) {
  const items = useItems(businessId).filter((i) => i.tracks_stock);
  const stock = useStock(businessId);

  const [itemId, setItemId] = useState('');
  const [unitName, setUnitName] = useState('');
  const [qty, setQty] = useState('');
  const [cost, setCost] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [addingUnit, setAddingUnit] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [newUnitFactor, setNewUnitFactor] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const item = items.find((i) => i.id === itemId) ?? null;
  const itemsById = new Map(items.map((i) => [i.id, i]));

  const units = useLive<ItemUnit[]>(
    async () =>
      itemId
        ? (await db.item_units.where('item_id').equals(itemId).toArray()).filter((u) => !u.deleted_at)
        : [],
    [],
    [itemId],
  );

  const recent = useLive<Purchase[]>(
    async () => {
      const rows = (
        await db.purchases
          .where('[business_id+occurred_on]')
          .between([businessId, Dexie.minKey], [businessId, Dexie.maxKey])
          .toArray()
      ).filter((r) => !r.deleted_at);
      const undone = new Set(rows.map((r) => r.reverses_id).filter((id): id is string => !!id));
      return rows
        .filter((r) => !r.reverses_id && !undone.has(r.id))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 10);
    },
    [],
    [businessId],
  );

  // What the numbers will be after this restock.
  const qtyN = Number(qty);
  const costK = nairaToKobo(cost);
  const factor =
    !item || unitName === item.base_unit
      ? 1
      : units.find((u) => u.unit_name === unitName)?.factor_to_base ?? 1;
  const ready = !!item && qtyN > 0 && costK !== null && costK > 0;
  const onHand = item ? stock.get(item.id) ?? 0 : 0;
  const baseQty = ready ? round3(qtyN * factor) : 0;
  const newAverage =
    ready && item
      ? weightedAverageCost(onHand, item.cost_price_kobo, baseQty, Math.round((costK as number) / factor))
      : null;

  function pickItem(id: string) {
    const picked = items.find((i) => i.id === id);
    setItemId(id);
    setUnitName(picked?.base_unit ?? '');
    setCost(picked && picked.cost_price_kobo !== null ? koboToInput(picked.cost_price_kobo) : '');
    setQty('');
    setError(null);
    setNote(null);
    setAddingUnit(false);
  }

  function pickUnit(name: string) {
    setUnitName(name);
    // The cost shown for the base unit is a good guess. For a bigger pack, start empty.
    setCost(item && name === item.base_unit && item.cost_price_kobo !== null ? koboToInput(item.cost_price_kobo) : '');
  }

  async function saveUnit() {
    if (!item) return;
    setError(null);
    try {
      const created = await addItemUnit(businessId, item, newUnitName, Number(newUnitFactor));
      setUnitName(created.unit_name);
      setCost('');
      setAddingUnit(false);
      setNewUnitName('');
      setNewUnitFactor('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function save() {
    setError(null);
    setNote(null);
    if (!item || !ready || costK === null) return setError('Pick the item, then enter how many and what you paid.');
    setBusy(true);
    try {
      await recordPurchase(businessId, { item, unitName, quantity: qtyN, unitCostKobo: costK, method });
      setNote(`Saved. ${item.name} now has ${round3(onHand + baseQty)} ${item.base_unit} in stock.`);
      setQty('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function undo(purchase: Purchase) {
    setError(null);
    setNote(null);
    try {
      await undoPurchase(businessId, purchase);
      setNote('Restock undone. Stock and cost were put back.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const today = todayLagos();

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col gap-4 p-4 pb-10 lg:max-w-[1180px] lg:p-8">
      <PageHeader title="Restock" onBack={onBack} />

      {tabs}

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
        <div className="flex flex-col gap-4">
          {items.length === 0 ? (
            <Notice tone="warn">Add your items first, then come back to restock.</Notice>
          ) : (
            <section className={`${CARD} flex flex-col gap-4 p-4`}>
              <Picker row icon="stock" label="What did you buy?" placeholder="Pick an item" value={itemId} options={items} onPick={pickItem} />

              {item && (
                <>
                  <PickedItem name={item.name}>
                    <span className="font-semibold text-[#14653A]">{onHand} {item.base_unit}</span> in stock
                    {item.cost_price_kobo !== null ? ` · avg cost ${formatNaira(item.cost_price_kobo)}` : ' · no cost price yet'}
                  </PickedItem>

                  <div className="flex flex-col gap-2">
                    <Label>Bought by the</Label>
                    <div className="flex flex-wrap gap-2">
                      {[item.base_unit, ...units.map((u) => u.unit_name)].map((name) => (
                        <Chip key={name} on={unitName === name} onClick={() => pickUnit(name)}>{name}</Chip>
                      ))}
                      <Chip dashed onClick={() => setAddingUnit(true)}>+ Bigger pack</Chip>
                    </div>
                  </div>

                  {addingUnit && (
                    <div className="flex flex-col gap-2.5 rounded-[16px] border border-dashed border-[#B9C6B8] bg-[#E8EEE6] p-3">
                      <input aria-label="Name of the pack" placeholder="Name of the pack, e.g. carton" value={newUnitName}
                        onChange={(e) => setNewUnitName(e.target.value)} className={FIELD} />
                      <input aria-label="Items in one pack" inputMode="decimal" placeholder={`How many ${item.base_unit} in one?`}
                        value={newUnitFactor} onChange={(e) => setNewUnitFactor(e.target.value)} className={FIELD} />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => void saveUnit()}
                          className="min-h-12 flex-1 rounded-2xl bg-[#14653A] font-bold text-white active:scale-[0.98]">Save pack</button>
                        <button type="button" onClick={() => setAddingUnit(false)}
                          className="min-h-12 rounded-2xl border border-[#B9C6B8] bg-white px-5 font-semibold">Cancel</button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex min-w-0 flex-col gap-1.5">
                      <Label>How many {unitName}</Label>
                      <input inputMode="decimal" placeholder="0" value={qty} onChange={(e) => setQty(e.target.value)} className={FIELD} />
                    </label>
                    <label className="flex min-w-0 flex-col gap-1.5">
                      <Label>Paid for each (₦)</Label>
                      <input inputMode="decimal" placeholder="0" value={cost} onChange={(e) => setCost(e.target.value)} className={FIELD} />
                    </label>
                  </div>

                  <div className="flex flex-col gap-2">
                    <Label>Paid by</Label>
                    <div className="grid grid-cols-3 gap-2">
                      {METHODS.map((m) => (
                        <Chip key={m.key} on={method === m.key} onClick={() => setMethod(m.key)}>{m.label}</Chip>
                      ))}
                    </div>
                  </div>

                  {ready && costK !== null && (
                    <dl className="flex flex-col gap-1.5 rounded-[16px] bg-[#E6F2E9] p-3.5 text-[0.95rem]">
                      <div className="flex justify-between gap-3">
                        <dt className="text-[#5B6B60]">Total paid</dt>
                        <dd className="text-xl font-extrabold text-[#14653A]">{formatNaira(lineTotal(qtyN, costK))}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-[#5B6B60]">Stock after</dt>
                        <dd className="font-bold">{round3(onHand + baseQty)} {item.base_unit}</dd>
                      </div>
                      {newAverage !== null && (
                        <div className="flex justify-between gap-3">
                          <dt className="text-[#5B6B60]">New average cost</dt>
                          <dd className="font-bold">{formatNaira(newAverage)} each</dd>
                        </div>
                      )}
                    </dl>
                  )}
                </>
              )}

              {error && <Notice tone="warn">{error}</Notice>}
              {note && <Notice tone="ok">{note}</Notice>}

              <button type="button" disabled={busy || !ready} onClick={() => void save()} className={PRIMARY}>
                {busy ? 'Saving…' : 'Save restock'}
              </button>
            </section>
          )}
        </div>

        <section className="flex flex-col gap-3">
          <SectionTitle title="Recent restocks" count={recent.length} />
          {recent.length === 0 ? (
            <EmptyEntries icon="stock" title="No restocks yet" text="What you buy shows up here, and you can undo a mistake." />
          ) : (
            <ul className="flex flex-col gap-2.5">
              {recent.map((p) => (
                <EntryCard key={p.id} name={itemsById.get(p.item_id)?.name ?? 'Item'}
                  sub={`${p.quantity} ${p.unit_name} × ${formatNaira(p.unit_cost_kobo)} · ${friendlyDate(p.occurred_on, today)}`}
                  amount={formatNaira(p.total_kobo)} amountClass="text-[#14653A]" onUndo={() => void undo(p)} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
