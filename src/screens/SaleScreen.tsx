import Icon from '../components/Icon';
import Picker from '../components/Picker';
import { db } from '../db/db';
import { useLive } from '../lib/useBusinessData';
import { useMemo, useState } from 'react';
import { addCustomer, recordSale } from '../db/actions';
import { formatNaira, lineTotal, nairaToKobo } from '../db/money';
import type { PaymentMethod } from '../db/types';
import { koboToInput, useCustomers, useItems, useStock } from '../lib/useBusinessData';
import FirstItem from '../components/FirstItem';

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

  // Best sellers first. Cancelled sales are negative, so they take themselves off the count.
  const sold = useLive(async () => {
    const totals = new Map<string, number>();
    for (const l of await db.sale_lines.filter((x) => x.business_id === businessId).toArray()) {
      totals.set(l.item_id, (totals.get(l.item_id) ?? 0) + l.quantity);
    }
    return totals;
  }, new Map<string, number>(), [businessId]);
  const shown = items
    .filter((i) => i.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => (sold.get(b.id) ?? 0) - (sold.get(a.id) ?? 0) || a.name.localeCompare(b.name));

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

  const inCart = new Map(lines.map((l) => [l.item.id, l.qty]));
  const count = lines.reduce((sum, l) => sum + (l.qty > 0 ? 1 : 0), 0);
  const segment = (on: boolean, base: string) =>
    `${base} min-h-11 rounded-xl font-semibold ${on ? 'bg-[#14653A] text-white' : ''}`;

  return (
    <main className="mx-auto w-full max-w-sm p-5 pb-0 lg:max-w-6xl lg:p-8">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_400px] lg:items-start lg:gap-6 [&>*]:min-w-0">
        <div className="flex flex-col gap-4">
          <header className="flex items-center gap-3">
            <button type="button" onClick={onDone} aria-label="Cancel sale"
              className="flex size-11 items-center justify-center rounded-2xl border border-[#D5DED3] bg-white">
              <Icon name="back" />
            </button>
            <h1 className="text-2xl font-extrabold">New sale</h1>
          </header>

          {items.length === 0 ? (
            <FirstItem businessId={businessId} />
          ) : (
            <>
              <label className="flex min-h-12 items-center gap-2 rounded-2xl border border-[#D5DED3] bg-white px-3 text-[#55645A]">
                <Icon name="search" />
                <input aria-label="Search items" placeholder="Search items" value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent py-3 text-lg text-black outline-none" />
              </label>
              <div className="-mx-2 grid auto-cols-[calc((100%-0.75rem)/2)] grid-flow-col grid-rows-[repeat(2,7.25rem)] gap-3 overflow-x-auto overscroll-x-contain scroll-px-2 snap-x px-2 pb-2 pt-2 [scrollbar-width:none] lg:m-0 lg:auto-cols-auto lg:grid-flow-row lg:grid-cols-4 lg:grid-rows-none lg:auto-rows-auto lg:overflow-visible lg:p-0">
                {shown.map((item) => {
                  const qty = inCart.get(item.id) ?? 0;
                  const onHand = stock.get(item.id) ?? 0;
                  const low = item.tracks_stock && item.reorder_level !== null && onHand <= item.reorder_level;
                  return (
                    <button key={item.id} type="button" onClick={() => addToCart(item.id)}
                      className={`relative flex min-h-[84px] min-w-0 snap-start flex-col gap-0.5 rounded-2xl p-3 text-left ${
                        qty > 0 ? 'border-2 border-[#14653A] bg-[#DDF0E2]' : 'border border-[#D5DED3] bg-white'}`}>
                      <span className="line-clamp-2 font-semibold leading-snug">{item.name}</span>
                      <span className="font-extrabold text-green-800">{formatNaira(item.sell_price_kobo)}</span>
                      <span className={`mt-auto text-xs ${low ? 'text-red-800' : 'text-[#55645A]'}`}>
                        {item.tracks_stock ? `${onHand} left` : 'Service'}
                      </span>
                      {qty > 0 && (
                        <span className="absolute -right-2 -top-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-[#14653A] px-1.5 text-sm font-extrabold text-white">
                          {qty}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {shown.length > 4 && <p className="-mt-2 text-center text-xs text-[#55645A] lg:hidden">Swipe sideways for more items</p>}
            </>
          )}
        </div>

        {items.length > 0 && (
          <section className="flex flex-col gap-4 lg:sticky lg:top-6 lg:rounded-3xl lg:border lg:border-[#D5DED3] lg:bg-white lg:p-5">
            <h2 className="hidden text-lg font-extrabold lg:block">Current sale</h2>
            {lines.length === 0 && <p className="hidden text-[#55645A] lg:block">Tap an item to start the sale.</p>}

            {lines.length > 0 && (
              <div className="rounded-2xl border border-[#D5DED3] bg-white px-3 lg:border-0 lg:px-0">
                {lines.map(({ c, item, qty, price, ok }) => {
                  const onHand = stock.get(item.id) ?? 0;
                  return (
                    <div key={c.itemId} className="flex flex-col gap-2 border-b border-[#D5DED3] py-3 last:border-0">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold">{item.name}</span>
                        <button type="button" onClick={() => setCart((p) => p.filter((l) => l.itemId !== c.itemId))}
                          className="min-h-9 text-sm text-red-800 underline">Remove</button>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" aria-label={`One less ${item.name}`} disabled={!(qty > 1)}
                          onClick={() => change(c.itemId, { qty: String(qty - 1) })}
                          className="flex size-10 items-center justify-center rounded-xl border border-[#B9C6B8] bg-white disabled:opacity-40"><Icon name="minus" size={18} /></button>
                        <input aria-label={`How many ${item.name}`} inputMode="decimal" value={c.qty}
                          onChange={(e) => change(c.itemId, { qty: e.target.value })}
                          className="h-10 w-12 rounded-xl border border-[#B9C6B8] bg-white text-center font-extrabold" />
                        <button type="button" aria-label={`One more ${item.name}`}
                          onClick={() => change(c.itemId, { qty: String((qty || 0) + 1) })}
                          className="flex size-10 items-center justify-center rounded-xl border border-[#B9C6B8] bg-white"><Icon name="plus" size={18} /></button>
                        <label className="flex min-w-0 flex-1 items-center gap-1 text-sm text-[#55645A]">
                          ₦
                          <input aria-label={`Price each for ${item.name} in naira`} inputMode="decimal" value={c.price}
                            onChange={(e) => change(c.itemId, { price: e.target.value })}
                            className="h-10 w-full min-w-0 rounded-xl border border-[#B9C6B8] bg-white px-2 text-base text-black" />
                        </label>
                        <span className="min-w-16 text-right font-extrabold">{ok ? formatNaira(lineTotal(qty, price as number)) : '—'}</span>
                      </div>
                      {item.tracks_stock && ok && qty > onHand && <p className="text-sm text-amber-900">Only {onHand} in stock</p>}
                    </div>
                  );
                })}
              </div>
            )}

            {lines.length > 0 && (
              <>
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-2 font-extrabold">How did they pay?</legend>
                  <div className="grid grid-cols-3 gap-1 rounded-2xl bg-gray-100 p-1">
                    {([['paid', 'Paid'], ['part', 'Part paid'], ['credit', 'Owing']] as [PayMode, string][]).map(([k, label]) => (
                      <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className={segment(mode === k, '')}>{label}</button>
                    ))}
                  </div>
                  {mode !== 'credit' && (
                    <div className="grid grid-cols-3 gap-1 rounded-2xl bg-gray-100 p-1">
                      {METHODS.map((m) => (
                        <button key={m.key} type="button" aria-pressed={method === m.key} onClick={() => setMethod(m.key)} className={segment(method === m.key, '')}>{m.label}</button>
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
                    <p className="font-semibold text-amber-900">Will be owing: {formatNaira(Math.max(owing, 0))}</p>
                  )}
                </fieldset>

                <div className="flex flex-col gap-2">
                  <Picker label={`Customer ${mode === 'paid' ? '(optional)' : '(required)'}`} placeholder="Choose a customer"
                    value={customerId} options={customers} onPick={setCustomerId} />
                  {!newCustomer ? (
                    <button type="button" onClick={() => setNewCustomer(true)} className="min-h-11 text-left text-green-800 underline">+ New customer</button>
                  ) : (
                    <div className="flex flex-col gap-2 rounded-2xl border border-[#D5DED3] bg-white p-3">
                      <input aria-label="Customer name" placeholder="Customer name" value={custName} onChange={(e) => setCustName(e.target.value)}
                        className="rounded-xl border border-[#B9C6B8] bg-white p-2 text-lg" />
                      <input aria-label="Customer phone" placeholder="Phone (for WhatsApp)" inputMode="tel" value={custPhone}
                        onChange={(e) => setCustPhone(e.target.value)} className="rounded-xl border border-[#B9C6B8] bg-white p-2 text-lg" />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => void saveCustomer()} className="min-h-11 flex-1 rounded-xl bg-[#14653A] font-semibold text-white">Save customer</button>
                        <button type="button" onClick={() => setNewCustomer(false)} className="min-h-11 rounded-xl border border-[#B9C6B8] bg-white px-3">Cancel</button>
                      </div>
                    </div>
                  )}
                </div>

                {error && <p role="alert" className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}

                <div className="sticky bottom-0 -mx-5 flex flex-col gap-2 border-t border-[#D5DED3] bg-white px-5 pb-5 pt-3 lg:static lg:mx-0 lg:border-0 lg:p-0">
                  <p className="flex items-baseline justify-between">
                    <span className="text-[#55645A]">{count} {count === 1 ? 'item' : 'items'}</span>
                    <span className="text-3xl font-extrabold">{formatNaira(total)}</span>
                  </p>
                  <button type="button" disabled={busy} onClick={() => void save()}
                    className="min-h-14 rounded-2xl bg-[#14653A] text-xl font-extrabold text-white disabled:opacity-60">
                    {busy ? 'Saving…' : 'Save sale'}
                  </button>
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
