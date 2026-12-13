import { useState, type FormEvent } from 'react';
import { addItem } from '../db/actions';
import { formatNaira, nairaToKobo } from '../db/money';
import { useItems, useStock } from '../lib/useBusinessData';

const UNITS = ['piece', 'carton', 'pack', 'bag', 'bottle', 'kg', 'litre', 'dozen'];

export default function ItemsScreen({ businessId, onBack }: { businessId: string; onBack: () => void }) {
  const items = useItems(businessId);
  const stock = useStock(businessId);

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('piece');
  const [sellPrice, setSellPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [qty, setQty] = useState('');
  const [alertAt, setAlertAt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function reset() {
    setName(''); setUnit('piece'); setSellPrice(''); setCostPrice(''); setQty(''); setAlertAt('');
    setError(null); setAdding(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const sell = nairaToKobo(sellPrice);
    const cost = costPrice.trim() === '' ? null : nairaToKobo(costPrice);
    if (sell === null) return setError('Enter the selling price as a number, for example 1500.');
    if (costPrice.trim() !== '' && cost === null) return setError('Enter the cost price as a number, or leave it empty.');
    const opening = qty.trim() === '' ? 0 : Number(qty);
    if (Number.isNaN(opening) || opening < 0) return setError('Enter how many you have as a number.');
    const reorder = alertAt.trim() === '' ? null : Number(alertAt);
    if (reorder !== null && Number.isNaN(reorder)) return setError('Enter the low-stock number as a digit.');

    setBusy(true);
    setError(null);
    try {
      await addItem(businessId, {
        name, base_unit: unit, sell_price_kobo: sell, cost_price_kobo: cost,
        opening_qty: opening, reorder_level: reorder,
      });
      reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col gap-4 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Items and stock</h1>
        <button type="button" onClick={onBack} className="rounded-lg border border-gray-400 px-3 py-2">
          Back
        </button>
      </header>

      {!adding && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="rounded-lg bg-green-700 p-4 text-xl font-semibold text-white"
        >
          Add an item
        </button>
      )}

      {adding && (
        <form onSubmit={submit} className="flex flex-col gap-3 rounded-lg border border-gray-300 p-4">
          <label className="flex flex-col gap-1">
            Item name
            <input required value={name} onChange={(e) => setName(e.target.value)}
              className="rounded-lg border border-gray-400 p-3 text-lg" />
          </label>
          <label className="flex flex-col gap-1">
            You sell it by the
            <input list="units" value={unit} onChange={(e) => setUnit(e.target.value)}
              className="rounded-lg border border-gray-400 p-3 text-lg" />
            <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          </label>
          <label className="flex flex-col gap-1">
            Selling price (₦)
            <input required inputMode="decimal" value={sellPrice} onChange={(e) => setSellPrice(e.target.value)}
              className="rounded-lg border border-gray-400 p-3 text-lg" />
          </label>
          <label className="flex flex-col gap-1">
            What you bought it for (₦), for each one
            <input inputMode="decimal" value={costPrice} onChange={(e) => setCostPrice(e.target.value)}
              className="rounded-lg border border-gray-400 p-3 text-lg" />
            <span className="text-sm text-gray-500">Needed to show your real profit. You can add it later.</span>
          </label>
          <label className="flex flex-col gap-1">
            How many do you have now?
            <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)}
              className="rounded-lg border border-gray-400 p-3 text-lg" />
          </label>
          <label className="flex flex-col gap-1">
            Warn me when it gets down to (optional)
            <input inputMode="decimal" value={alertAt} onChange={(e) => setAlertAt(e.target.value)}
              className="rounded-lg border border-gray-400 p-3 text-lg" />
          </label>

          {error && <p className="rounded-lg bg-amber-100 p-3 text-amber-900">{error}</p>}

          <div className="flex gap-3">
            <button type="submit" disabled={busy}
              className="flex-1 rounded-lg bg-green-700 p-3 text-lg font-semibold text-white disabled:opacity-60">
              {busy ? 'Saving…' : 'Save item'}
            </button>
            <button type="button" onClick={reset} className="rounded-lg border border-gray-400 px-4">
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
            const low = item.reorder_level !== null && onHand <= item.reorder_level;
            return (
              <li key={item.id} className="rounded-lg border border-gray-300 p-3">
                <div className="flex justify-between gap-3">
                  <span className="font-semibold">{item.name}</span>
                  <span>{formatNaira(item.sell_price_kobo)}</span>
                </div>
                <div className="flex justify-between text-sm text-gray-600">
                  <span className={low ? 'font-semibold text-red-700' : ''}>
                    {onHand} {item.base_unit} in stock{low ? ' (low)' : ''}
                  </span>
                  {item.cost_price_kobo === null && (
                    <span className="text-amber-700">Cost price missing</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}