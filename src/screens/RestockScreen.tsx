import { useState } from 'react';
import Dexie from 'dexie';
import { db } from '../db/db';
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

export default function RestockScreen({ businessId, onBack }: { businessId: string; onBack: () => void }) {
  const items = useItems(businessId);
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

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm lg:max-w-3xl lg:p-8 flex-col gap-4 p-5 pb-10">
      <header className="-mx-5 -mt-5 flex items-center justify-between gap-3 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <h1 className="text-2xl font-bold">Restock</h1>
        <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-[#7FB595] px-3">
          Back
        </button>
      </header>

      {items.length === 0 ? (
        <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">Add your items first, then come back to restock.</p>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-lg">
            What did you buy?
            <select value={itemId} onChange={(e) => pickItem(e.target.value)}
              className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg">
              <option value="">— pick an item —</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </label>

          {item && (
            <>
              <p className="text-gray-600">
                You have {onHand} {item.base_unit} now.
                {item.cost_price_kobo !== null ? ` Average cost: ${formatNaira(item.cost_price_kobo)} each.` : ' No cost price yet.'}
              </p>

              <div>
                <p className="mb-1 text-lg">Bought by the</p>
                <div className="flex flex-wrap gap-2">
                  {[item.base_unit, ...units.map((u) => u.unit_name)].map((name) => (
                    <button key={name} type="button" onClick={() => pickUnit(name)}
                      className={`rounded-xl border px-4 py-2 ${unitName === name ? 'border-[#14653A] bg-[#DDF0E2] font-semibold ring-1 ring-[#14653A]' : 'border-[#B9C6B8] bg-white'}`}>
                      {name}
                    </button>
                  ))}
                  <button type="button" onClick={() => setAddingUnit(true)}
                    className="rounded-xl border border-dashed border-[#B9C6B8] px-4 py-2 text-green-800">
                    + Bigger pack
                  </button>
                </div>
              </div>

              {addingUnit && (
                <div className="flex flex-col gap-2 rounded-2xl border border-[#D5DED3] bg-white p-3">
                  <input placeholder="Name of the pack, e.g. carton" value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                    className="rounded-xl border border-[#B9C6B8] bg-white p-2 text-lg" />
                  <input inputMode="decimal" placeholder={`How many ${item.base_unit} in one?`} value={newUnitFactor}
                    onChange={(e) => setNewUnitFactor(e.target.value)}
                    className="rounded-xl border border-[#B9C6B8] bg-white p-2 text-lg" />
                  <div className="flex gap-2">
                    <button type="button" onClick={() => void saveUnit()}
                      className="flex-1 rounded-2xl bg-[#14653A] p-2 font-semibold text-white">
                      Save pack
                    </button>
                    <button type="button" onClick={() => setAddingUnit(false)}
                      className="rounded-xl border border-[#B9C6B8] bg-white px-3">
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="flex gap-3">
                <label className="flex flex-1 flex-col gap-1">
                  How many {unitName}
                  <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)}
                    className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg" />
                </label>
                <label className="flex flex-1 flex-col gap-1">
                  Paid for each (₦)
                  <input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)}
                    className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg" />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {METHODS.map((m) => (
                  <button key={m.key} type="button" onClick={() => setMethod(m.key)}
                    className={`min-h-11 rounded-xl border p-2 ${method === m.key ? 'border-[#14653A] bg-[#DDF0E2] font-semibold ring-1 ring-[#14653A]' : 'border-[#B9C6B8] bg-white'}`}>
                    {m.label}
                  </button>
                ))}
              </div>

              {ready && costK !== null && (
                <section className="rounded-2xl border border-[#D5DED3] bg-white p-3">
                  <p>Total paid: <span className="font-semibold">{formatNaira(lineTotal(qtyN, costK))}</span></p>
                  <p>Stock after: <span className="font-semibold">{round3(onHand + baseQty)} {item.base_unit}</span></p>
                  {newAverage !== null && (
                    <p>New average cost: <span className="font-semibold">{formatNaira(newAverage)}</span> each</p>
                  )}
                </section>
              )}
            </>
          )}

          {error && <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
          {note && <p className="rounded-2xl bg-green-100 p-3 text-green-900">{note}</p>}

          <button type="button" disabled={busy || !ready} onClick={() => void save()}
            className="rounded-2xl bg-[#14653A] p-5 text-xl font-semibold text-white disabled:opacity-50">
            {busy ? 'Saving…' : 'Save restock'}
          </button>
        </>
      )}

      <section>
        <h2 className="mb-2 text-lg font-semibold">Recent restocks</h2>
        {recent.length === 0 ? (
          <p className="text-gray-600">None yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {recent.map((p) => (
              <li key={p.id} className="flex items-center justify-between rounded-2xl border border-[#D5DED3] bg-white p-3">
                <span>
                  <span className="block font-semibold">{itemsById.get(p.item_id)?.name ?? 'Item'}</span>
                  <span className="block text-sm text-gray-500">
                    {p.quantity} {p.unit_name} × {formatNaira(p.unit_cost_kobo)} · {p.occurred_on}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-semibold">{formatNaira(p.total_kobo)}</span>
                  <button type="button" onClick={() => void undo(p)} className="text-sm text-red-700 underline">
                    Undo
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}