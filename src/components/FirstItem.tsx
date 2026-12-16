import { useState, type FormEvent } from 'react';
import { addItem } from '../db/actions';
import { db } from '../db/db';
import { nairaToKobo } from '../db/money';
import { useLive } from '../lib/useBusinessData';

const SERVICES: Record<string, string[]> = {
  laundry: ['Wash and iron (shirt)', 'Ironing only', 'Native wear', 'Bedsheet'],
  barbing_salon: ['Haircut', 'Shave', 'Hair dye', "Children's cut"],
  hair_salon: ['Braiding', 'Wash and set', 'Make-up', 'Retouching'],
  tailor: ['Sew gown', 'Sew native wear', 'Amendment'],
};

const box = 'rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg';

export default function FirstItem({ businessId }: { businessId: string }) {
  const type = useLive(async () => (await db.businesses.get(businessId))?.business_type ?? '', '', [businessId]);
  const suggestions = SERVICES[type];
  const word = suggestions ? 'service' : 'item';
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const sell = nairaToKobo(price);
    if (!name.trim() || sell === null) return setError(`Enter the ${word} name and its price in numbers.`);
    setBusy(true);
    try {
      await addItem(businessId, {
        name, base_unit: 'piece', sell_price_kobo: sell, cost_price_kobo: null,
        opening_qty: 0, reorder_level: null, kind: suggestions ? 'service' : 'product',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3 rounded-2xl border border-[#E3EAE1] bg-white p-4">
      <h2 className="text-lg font-semibold">Add your first {word}</h2>
      {suggestions && (
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button key={s} type="button" onClick={() => setName(s)}
              className={`min-h-11 rounded-full border px-3 ${name === s ? 'border-[#14653A] bg-[#DDF0E2] font-semibold' : 'border-[#B9C6B8] bg-white'}`}>
              {s}
            </button>
          ))}
        </div>
      )}
      <label className="flex flex-col gap-1">
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} className={box} />
      </label>
      <label className="flex flex-col gap-1">
        Price (₦)
        <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className={box} />
      </label>
      {error && <p role="alert" className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
      <button type="submit" disabled={busy} className="rounded-2xl bg-[#14653A] p-4 text-lg font-semibold text-white disabled:opacity-60">
        Save and continue
      </button>
    </form>
  );
}
