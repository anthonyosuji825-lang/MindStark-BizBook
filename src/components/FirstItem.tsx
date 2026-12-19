import { useState, type FormEvent } from 'react';
import { addItem } from '../db/actions';
import { db } from '../db/db';
import { nairaToKobo } from '../db/money';
import { CARD, FIELD, MUTED, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

const SERVICES: Record<string, string[]> = {
  laundry: ['Wash and iron (shirt)', 'Ironing only', 'Native wear', 'Bedsheet'],
  barbing_salon: ['Haircut', 'Shave', 'Hair dye', "Children's cut"],
  hair_salon: ['Braiding', 'Wash and set', 'Make-up', 'Retouching'],
  tailor: ['Sew gown', 'Sew native wear', 'Amendment'],
};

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
    <form onSubmit={save} className={`${CARD} flex flex-col gap-4 p-4`}>
      <h2 className="text-[17px] font-extrabold">Add your first {word}</h2>
      {suggestions && (
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button key={s} type="button" onClick={() => setName(s)} aria-pressed={name === s}
              className={`min-h-11 rounded-full border px-3.5 text-[14.5px] transition active:scale-[0.97] ${name === s
                ? 'border-[#14653A] bg-[#14653A]/10 font-bold text-[#14653A] dark:border-[#8FD6AC] dark:bg-[#8FD6AC]/12 dark:text-[#8FD6AC]'
                : 'border-[#E4DFCF] bg-[#FFFDF8] font-semibold dark:border-[#2A3A30] dark:bg-[#18221C]'}`}>
              {s}
            </button>
          ))}
        </div>
      )}
      <label className="flex flex-col gap-1.5">
        <span className={`text-[13px] font-semibold ${MUTED}`}>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} className={FIELD} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={`text-[13px] font-semibold ${MUTED}`}>Price (₦)</span>
        <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className={FIELD} />
      </label>
      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
      <button type="submit" disabled={busy} className={PRIMARY}>Save and continue</button>
    </form>
  );
}
