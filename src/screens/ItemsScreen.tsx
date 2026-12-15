import { useState, type FormEvent } from 'react';
import { addItem } from '../db/actions';
import { updateItem } from '../db/items';
import { formatNaira, nairaToKobo } from '../db/money';
import type { Item } from '../db/types';
import { koboToInput, useItems, useStock } from '../lib/useBusinessData';

const UNITS = ['piece', 'carton', 'pack', 'bag', 'bottle', 'kg', 'litre', 'dozen'];

const box = 'rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg';

export default function ItemsScreen({ readOnly = false,
  businessId, onBack, onRestock, onLost,
}: {
  readOnly?: boolean;
  can?: (p: never) => boolean;
  businessId: string;
  onBack: () => void;
  onRestock: () => void;
  onLost: () => void;
}) {
  const items = useItems(businessId);
  const stock = useStock(businessId);

  // add form
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'product' | 'service'>('product');
  const [unit, setUnit] = useState('piece');
  const [sellPrice, setSellPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [qty, setQty] = useState('');
  const [alertAt, setAlertAt] = useState('');

  // edit form
  const [editing, setEditing] = useState<Item | null>(null);
  const [eName, setEName] = useState('');
  const [eSell, setESell] = useState('');
  const [eCost, setECost] = useState('');
  const [eAlert, setEAlert] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function resetAdd() {
    setName(''); setUnit('piece'); setSellPrice(''); setCostPrice(''); setQty(''); setAlertAt('');
    setError(null); setAdding(false);
  }

  function startEdit(item: Item) {
    if (readOnly) return;
    setEditing(item);
    setEName(item.name);
    setESell(koboToInput(item.sell_price_kobo));
    setECost(item.cost_price_kobo === null ? '' : koboToInput(item.cost_price_kobo));
    setEAlert(item.reorder_level === null ? '' : String(item.reorder_level));
    setError(null);
    setAdding(false);
  }

  async function submitAdd(e: FormEvent) {
    e.preventDefault();
    const sell = nairaToKobo(sellPrice);
    const cost = costPrice.trim() === '' ? null : nairaToKobo(costPrice);
    if (sell === null) return setError('Enter the selling price as a number, for example 1500.');
    if (costPrice.trim() !== '' && cost === null) return setError('Enter the cost price as a number, or leave it empty.');
    const service = kind === 'service';
    const opening = service || qty.trim() === '' ? 0 : Number(qty);
    if (Number.isNaN(opening) || opening < 0) return setError('Enter how many you have as a number.');
    const reorder = service || alertAt.trim() === '' ? null : Number(alertAt);
    if (reorder !== null && Number.isNaN(reorder)) return setError('Enter the low-stock number as a digit.');

    setBusy(true);
    setError(null);
    try {
      await addItem(businessId, {
        name, kind, base_unit: service ? 'job' : unit, sell_price_kobo: sell, cost_price_kobo: cost,
        opening_qty: opening, reorder_level: reorder,
      });
      resetAdd();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const sell = nairaToKobo(eSell);
    const cost = eCost.trim() === '' ? null : nairaToKobo(eCost);
    if (sell === null) return setError('Enter the selling price as a number.');
    if (eCost.trim() !== '' && cost === null) return setError('Enter the cost price as a number, or leave it empty.');
    const reorder = eAlert.trim() === '' ? null : Number(eAlert);
    if (reorder !== null && Number.isNaN(reorder)) return setError('Enter the low-stock number as a digit.');

    setBusy(true);
    setError(null);
    try {
      await updateItem(editing, { name: eName, sell_price_kobo: sell, cost_price_kobo: cost, reorder_level: reorder });
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm lg:max-w-3xl lg:p-8 flex-col gap-4 p-5 pb-10">
      <header className="-mx-5 -mt-5 flex items-center justify-between gap-3 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <h1 className="text-2xl font-bold">Items and stock</h1>
        <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-[#7FB595] px-3">
          Back
        </button>
      </header>

      {!readOnly && !adding && !editing && (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => setAdding(true)}
            className="rounded-2xl bg-[#14653A] p-4 text-lg font-semibold text-white">
            Add an item
          </button>
          <button type="button" onClick={onRestock}
            className="rounded-2xl border border-[#14653A] bg-white p-4 text-lg font-semibold text-green-800">
            Restock
          </button>
          <button type="button" onClick={onLost}
            className="col-span-2 rounded-2xl border border-red-700 bg-white p-3 text-lg font-semibold text-red-800">
            Lost stock (expired, damaged, missing)
          </button>
        </div>
      )}

      {adding && (
        <form onSubmit={submitAdd} className="flex flex-col gap-3 rounded-2xl border border-[#D5DED3] bg-white p-4">
          <div className="grid grid-cols-2 gap-2">
            {(['product', 'service'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
                className={`min-h-11 rounded-xl border ${kind === k ? 'border-[#14653A] bg-[#DDF0E2] font-semibold' : 'border-[#B9C6B8] bg-white'}`}>
                {k === 'product' ? 'Product' : 'Service'}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1">
            Item name
            <input required value={name} onChange={(e) => setName(e.target.value)} className={box} />
          </label>
          {kind === 'product' && (<label className="flex flex-col gap-1">
            You sell it by the
            <input list="units" value={unit} onChange={(e) => setUnit(e.target.value)} className={box} />
            <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          </label>)}
          <label className="flex flex-col gap-1">
            Selling price (₦)
            <input required inputMode="decimal" value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} className={box} />
          </label>
          {kind === 'product' && (<label className="flex flex-col gap-1">
            What you bought it for (₦), for each one
            <input inputMode="decimal" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} className={box} />
            <span className="text-sm text-gray-500">Needed to show your real profit. You can add it later.</span>
          </label>)}
          {kind === 'product' && (<label className="flex flex-col gap-1">
            How many do you have now?
            <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} className={box} />
          </label>)}
          {kind === 'product' && (<label className="flex flex-col gap-1">
            Warn me when it gets down to (optional)
            <input inputMode="decimal" value={alertAt} onChange={(e) => setAlertAt(e.target.value)} className={box} />
          </label>)}

          {error && <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}

          <div className="flex gap-3">
            <button type="submit" disabled={busy}
              className="flex-1 rounded-2xl bg-[#14653A] p-3 text-lg font-semibold text-white disabled:opacity-60">
              {busy ? 'Saving…' : 'Save item'}
            </button>
            <button type="button" onClick={resetAdd} className="rounded-xl border border-[#B9C6B8] bg-white px-4">
              Cancel
            </button>
          </div>
        </form>
      )}

      {editing && (
        <form onSubmit={submitEdit} className="flex flex-col gap-3 rounded-2xl border border-[#14653A] bg-white p-4">
          <h2 className="text-lg font-semibold">Change {editing.name}</h2>
          <label className="flex flex-col gap-1">
            Item name
            <input required value={eName} onChange={(e) => setEName(e.target.value)} className={box} />
          </label>
          <label className="flex flex-col gap-1">
            Selling price (₦)
            <input required inputMode="decimal" value={eSell} onChange={(e) => setESell(e.target.value)} className={box} />
          </label>
          {editing.tracks_stock && (<label className="flex flex-col gap-1">
            What you bought it for (₦), for each one
            <input inputMode="decimal" value={eCost} onChange={(e) => setECost(e.target.value)} className={box} />
            <span className="text-sm text-gray-500">
              Changes only affect sales from now on. Sales you already recorded keep their old price and cost.
            </span>
          </label>)}
          {editing.tracks_stock && (<label className="flex flex-col gap-1">
            Warn me when it gets down to (optional)
            <input inputMode="decimal" value={eAlert} onChange={(e) => setEAlert(e.target.value)} className={box} />
          </label>)}

          {error && <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}

          <div className="flex gap-3">
            <button type="submit" disabled={busy}
              className="flex-1 rounded-2xl bg-[#14653A] p-3 text-lg font-semibold text-white disabled:opacity-60">
              {busy ? 'Saving…' : 'Save changes'}
            </button>
            <button type="button" onClick={() => setEditing(null)} className="rounded-xl border border-[#B9C6B8] bg-white px-4">
              Cancel
            </button>
          </div>
        </form>
      )}

      {items.length === 0 && !adding ? (
        <p className="text-gray-600">No items yet. Add what you sell, one by one.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => {
            const onHand = stock.get(item.id) ?? 0;
            const low = item.tracks_stock && item.reorder_level !== null && onHand <= item.reorder_level;
            return (
              <li key={item.id}>
                <button type="button" onClick={() => startEdit(item)}
                  className="w-full rounded-2xl border border-[#D5DED3] bg-white p-3 text-left">
                  <span className="flex justify-between gap-3">
                    <span className="font-semibold">{item.name}</span>
                    <span>{formatNaira(item.sell_price_kobo)}</span>
                  </span>
                  <span className="flex justify-between text-sm text-gray-600">
                    <span className={low ? 'font-semibold text-red-700' : ''}>
                      {item.tracks_stock ? `${onHand} ${item.base_unit} in stock${low ? ' (low)' : ''}` : 'Service'}
                    </span>
                    {!item.tracks_stock ? null : item.cost_price_kobo === null ? (
                      <span className="text-amber-700">Cost price missing. Tap to add</span>
                    ) : (
                      <span>cost {formatNaira(item.cost_price_kobo)}</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}