import { useMemo, useState } from 'react';
import { addCustomer, recordSale } from '../db/actions';
import { formatNaira, lineTotal, nairaToKobo } from '../db/money';
import type { PaymentMethod } from '../db/types';
import { koboToInput, useCustomers, useItems, useStock } from '../lib/useBusinessData';

interface CartLine {
  itemId: string;
  qty: string;      // kept as text while the person types
  price: string;
}

type PayMode = 'paid' | 'part' | 'credit';

const METHODS: { key: PaymentMethod; label: string }[] = [
  { key: 'cash', label: 'Cash' },
  { key: 'transfer', label: 'Transfer' },
  { key: 'pos', label: 'POS' },
];

export default function SaleScreen({ businessId, onDone }: { businessId: string; onDone: () => void }) {
  const items = useItems(businessId);
  const stock = useStock(businessId);
  const customers = useCustomers(businessId);

  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [mode, setMode] = useState<PayMode>('paid');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [partPaid, setPartPaid] = useState('');
  const [customerId, setCustomerId] = useState<string>('');
  const [newCustomer, setNewCustomer] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const itemsById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const lines = cart.flatMap((c) => {
    const item = itemsById.get(c.itemId);
    if (!item) return [];
    const qty = Number(c.qty);
    const price = nairaToKobo(c.price);
    return [{ c, item, qty, price, ok: qty > 0 && price !== null }];
  });
  const allValid = lines.length > 0 && lines.every((l) => l.ok);
  const total = allValid
    ? lines.reduce((sum, l) => sum + lineTotal(l.qty, l.price as number), 0)
    : 0;

  const partKobo = nairaToKobo(partPaid) ?? 0;
  const paidKobo = mode === 'paid' ? total : mode === 'credit' ? 0 : partKobo;
  const owing = total - paidKobo;

  const shown = items.filter((i) => i.name.toLowerCase().includes(search.trim().toLowerCase()));

  function addToCart(itemId: string) {
    const item = itemsById.get(itemId);
    if (!item) return;
    setCart((prev) => {
      const found = prev.find((l) => l.itemId === itemId);
      if (found) {
        return prev.map((l) => (l.itemId === itemId ? { ...l, qty: String(Number(l.qty || 0) + 1) } : l));
      }
      return [...prev, { itemId, qty: '1', price: koboToInput(item.sell_price_kobo) }];
    });
  }

  function change(itemId: string, patch: Partial<CartLine>) {
    setCart((prev) => prev.map((l) => (l.itemId === itemId ? { ...l, ...patch } : l)));
  }

  async function saveCustomer() {
    try {
      const customer = await addCustomer(businessId, custName, custPhone);
      setCustomerId(customer.id);
      setNewCustomer(false);
      setCustName('');
      setCustPhone('');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function save() {
    setError(null);
    if (!allValid) return setError('Check the quantity and price of each item.');
    if (mode === 'part' && !(partKobo > 0 && partKobo < total)) {
      return setError('For part payment, enter an amount more than zero and less than the total.');
    }
    if (mode !== 'paid' && !customerId) return setError('Pick the customer who is owing.');

    setBusy(true);
    try {
      await recordSale(businessId, {
        lines: lines.map((l) => ({ item: l.item, quantity: l.qty, unit_price_kobo: l.price as number })),
        customerId: customerId || null,
        paid_kobo: paidKobo,
        method,
      });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm lg:max-w-3xl lg:p-8 flex-col gap-4 p-5">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">New sale</h1>
        <button type="button" onClick={onDone} className="rounded-xl border border-[#B9C6B8] bg-white px-3 py-2">
          Cancel
        </button>
      </header>

      {items.length === 0 ? (
        <p className="rounded-lg bg-amber-100 p-3 text-amber-900">
          You have no items yet. Go back and add your items first.
        </p>
      ) : (
        <>
          <input
            placeholder="Search items"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg"
          />
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {shown.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => addToCart(item.id)}
                className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-left active:bg-green-100"
              >
                <span className="block font-semibold">{item.name}</span>
                <span className="block text-sm text-gray-600">{formatNaira(item.sell_price_kobo)}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {lines.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">In this sale</h2>
          {lines.map(({ c, item, qty, price, ok }) => {
            const onHand = stock.get(item.id) ?? 0;
            return (
              <div key={c.itemId} className="rounded-2xl border border-[#D5DED3] bg-white p-3">
                <div className="flex justify-between">
                  <span className="font-semibold">{item.name}</span>
                  <button type="button" onClick={() => setCart((p) => p.filter((l) => l.itemId !== c.itemId))}
                    className="text-red-700 underline">
                    Remove
                  </button>
                </div>
                <div className="mt-2 flex items-end gap-2">
                  <div className="flex flex-col text-sm text-gray-600">
                    How many
                    <div className="flex items-center gap-1">
                      <button type="button" aria-label={`One less ${item.name}`} disabled={!(qty > 1)}
                        onClick={() => change(c.itemId, { qty: String(qty - 1) })}
                        className="size-11 rounded-xl border border-[#B9C6B8] text-2xl text-black disabled:opacity-40">−</button>
                      <input aria-label={`How many ${item.name}`} inputMode="decimal" value={c.qty}
                        onChange={(e) => change(c.itemId, { qty: e.target.value })}
                        className="h-11 w-14 rounded-xl border border-[#B9C6B8] text-center text-lg text-black" />
                      <button type="button" aria-label={`One more ${item.name}`}
                        onClick={() => change(c.itemId, { qty: String((qty || 0) + 1) })}
                        className="size-11 rounded-xl border border-[#B9C6B8] text-2xl text-black">+</button>
                    </div>
                  </div>
                  <label className="flex min-w-0 flex-1 flex-col text-sm text-gray-600">
                    Price each (₦)
                    <input inputMode="decimal" value={c.price}
                      onChange={(e) => change(c.itemId, { price: e.target.value })}
                      className="h-11 w-full rounded-xl border border-[#B9C6B8] px-2 text-lg text-black" />
                  </label>
                </div>
                <div className="mt-1 flex justify-between text-sm">
                  <span className={ok && item.tracks_stock && qty > onHand ? 'text-amber-700' : 'text-gray-500'}>
                    {item.tracks_stock && ok && qty > onHand ? `Only ${onHand} in stock` : ''}
                  </span>
                  <span className="font-semibold">{ok ? formatNaira(lineTotal(qty, price as number)) : '—'}</span>
                </div>
              </div>
            );
          })}

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-lg font-semibold">How did they pay?</legend>
            <div className="grid grid-cols-3 gap-2">
              {([['paid', 'Paid'], ['part', 'Part payment'], ['credit', 'Owing']] as [PayMode, string][]).map(([k, label]) => (
                <button key={k} type="button" onClick={() => setMode(k)}
                  className={`rounded-lg border p-3 ${mode === k ? 'border-[#14653A] bg-[#DDF0E2] font-semibold ring-1 ring-[#14653A]' : 'border-[#B9C6B8] bg-white'}`}>
                  {label}
                </button>
              ))}
            </div>

            {mode !== 'credit' && (
              <div className="grid grid-cols-3 gap-2">
                {METHODS.map((m) => (
                  <button key={m.key} type="button" onClick={() => setMethod(m.key)}
                    className={`rounded-lg border p-2 ${method === m.key ? 'border-[#14653A] bg-[#DDF0E2] font-semibold ring-1 ring-[#14653A]' : 'border-[#B9C6B8] bg-white'}`}>
                    {m.label}
                  </button>
                ))}
              </div>
            )}

            {mode === 'part' && (
              <label className="flex flex-col gap-1">
                Amount paid now (₦)
                <input inputMode="decimal" value={partPaid} onChange={(e) => setPartPaid(e.target.value)}
                  className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg" />
              </label>
            )}

            {mode !== 'paid' && total > 0 && (
              <p className="font-semibold text-amber-800">Will be owing: {formatNaira(Math.max(owing, 0))}</p>
            )}
          </fieldset>

          <section className="flex flex-col gap-2">
            <label className="flex flex-col gap-1">
              Customer {mode === 'paid' ? '(optional)' : '(required)'}
              <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}
                className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg">
                <option value="">— none —</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            {!newCustomer ? (
              <button type="button" onClick={() => setNewCustomer(true)} className="text-left text-green-800 underline">
                + New customer
              </button>
            ) : (
              <div className="flex flex-col gap-2 rounded-2xl border border-[#D5DED3] bg-white p-3">
                <input placeholder="Customer name" value={custName} onChange={(e) => setCustName(e.target.value)}
                  className="rounded-xl border border-[#B9C6B8] bg-white p-2 text-lg" />
                <input placeholder="Phone (for WhatsApp reminders)" inputMode="tel" value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  className="rounded-xl border border-[#B9C6B8] bg-white p-2 text-lg" />
                <div className="flex gap-2">
                  <button type="button" onClick={() => void saveCustomer()}
                    className="flex-1 rounded-lg bg-[#14653A] p-2 font-semibold text-white">
                    Save customer
                  </button>
                  <button type="button" onClick={() => setNewCustomer(false)} className="rounded-xl border border-[#B9C6B8] bg-white px-3">
                    Cancel
                  </button>
                </div>
              </div>
            )}
        </section>

          {error && <p className="rounded-lg bg-amber-100 p-3 text-amber-900">{error}</p>}

          <div className="sticky bottom-0 -mx-5 lg:mx-0 lg:rounded-2xl flex flex-col gap-2 border-t border-[#D5DED3] bg-white p-4">
            <p className="flex items-baseline justify-between">
              <span>Total</span>
              <span className="text-3xl font-extrabold">{formatNaira(total)}</span>
            </p>
            <button type="button" disabled={busy} onClick={() => void save()}
              className="rounded-2xl bg-[#14653A] p-4 text-xl font-extrabold text-white disabled:opacity-60">
              {busy ? 'Saving…' : 'Save sale'}
            </button>
          </div>
        </section>
      )}
    </main>
  );
}