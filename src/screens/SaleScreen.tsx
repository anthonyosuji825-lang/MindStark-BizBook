import { useVocab } from '../lib/vocabulary';
import Icon from '../components/Icon';
import { creditLimitProblem } from '../db/debts';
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

export default function SaleScreen({ canAddItems = true, canOverrideLimit = false, businessId, onDone }: {
  canAddItems?: boolean; canOverrideLimit?: boolean; businessId: string; onDone: () => void }) {
  const vocab = useVocab();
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
  const [priceFor, setPriceFor] = useState<string | null>(null);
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

    if (customerId) {
      const problem = await creditLimitProblem(customerId, total - paidKobo);
      if (problem) {
        if (!canOverrideLimit) return setError(`${problem} Ask the owner or a manager to approve this sale.`);
        if (!window.confirm(`${problem}\n\nSell on credit anyway?`)) return;
      }
    }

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
  const count = lines.reduce((sum, l) => sum + (l.qty > 0 ? l.qty : 0), 0);
  const segment = (on: boolean, base: string) =>
    `${base} min-h-11 rounded-[11px] font-semibold ${on ? 'bg-[#14653A] text-white' : ''}`;

  return (
    <main className="mx-auto w-full max-w-sm p-4 pb-0 lg:max-w-[1180px] lg:p-8">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_400px] lg:items-start lg:gap-6 [&>*]:min-w-0">
        <div className="flex flex-col gap-4">
          <header className="flex items-center gap-3">
            <button type="button" onClick={onDone} aria-label="Cancel sale"
              className="flex size-11 items-center justify-center rounded-[14px] border border-[#E3EAE1] bg-white">
              <Icon name="back" />
            </button>
            <h1 className="text-[22px] font-extrabold lg:text-[28px]">{vocab.newSale}</h1>
          </header>

          {items.length === 0 ? (
            canAddItems ? <FirstItem businessId={businessId} /> : <p className="rounded-2xl border border-[#E3EAE1] bg-white p-4 text-[#5B6B60]">No items yet. Ask the owner to add what you sell.</p>
          ) : (
            <>
              <label className="flex min-h-12 items-center gap-2 rounded-[18px] border border-[#E3EAE1] bg-white px-3.5 text-[#5B6B60]">
                <Icon name="search" />
                <input aria-label="Search items" placeholder="Search items" value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent py-3 text-lg text-black outline-none" />
              </label>
              <div className="-mx-2 grid auto-cols-[calc((100%-0.75rem)/2)] grid-flow-col grid-rows-[repeat(2,7.25rem)] gap-3 overflow-x-auto overscroll-x-contain scroll-px-2 snap-x px-2 pb-4 pt-2 [scrollbar-width:none] lg:m-0 lg:auto-cols-auto lg:grid-flow-row lg:grid-cols-4 lg:grid-rows-none lg:auto-rows-[7.25rem] lg:overflow-visible lg:p-0">
                {shown.map((item) => {
                  const qty = inCart.get(item.id) ?? 0;
                  const onHand = stock.get(item.id) ?? 0;
                  const low = item.tracks_stock && item.reorder_level !== null && onHand <= item.reorder_level;
                  return (
                    <button key={item.id} type="button" onClick={() => addToCart(item.id)}
                      className={`group relative flex h-full min-w-0 snap-start flex-col justify-between rounded-[18px] p-3.5 text-left transition duration-150 ease-out active:scale-[0.97] lg:hover:-translate-y-0.5 ${
                        qty > 0
                          ? 'border-2 border-[#14653A] bg-[#E9F5EC] shadow-[0_10px_22px_-10px_rgba(20,101,58,0.55)]'
                          : 'border border-[#E3EAE1] bg-white shadow-[0_1px_2px_rgba(14,26,19,0.06),0_8px_18px_-12px_rgba(14,26,19,0.22)] lg:hover:shadow-[0_1px_2px_rgba(14,26,19,0.06),0_14px_26px_-12px_rgba(14,26,19,0.3)]'}`}>
                      <span className="line-clamp-2 text-[15px] font-semibold leading-snug">{item.name}</span>
                      <span className="flex items-end justify-between gap-2">
                        <span className="text-[17px] font-extrabold leading-none text-green-800">{formatNaira(item.sell_price_kobo)}</span>
                        {(item.tracks_stock || item.kind === 'service') && (
                          <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            !item.tracks_stock ? 'bg-green-100 text-green-900 dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]'
                              : low ? 'bg-red-100 text-red-900 dark:bg-[#FFB4A8]/15 dark:text-[#FFB4A8]'
                                : 'bg-gray-100 text-[#55645A] dark:bg-white/10 dark:text-[#B4C3B9]'}`}>
                            {item.tracks_stock ? `${onHand} left` : 'Service'}
                          </span>
                        )}
                      </span>
                      {qty > 0 && (
                        <span className="absolute -right-2 -top-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-[#14653A] px-1.5 text-sm font-extrabold text-white shadow-md ring-2 ring-white">
                          {qty}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {shown.length > 4 && <p className="-mt-3 text-center text-xs text-[#55645A] lg:hidden">Swipe sideways for more items</p>}
            </>
          )}
        </div>

        {items.length > 0 && (
          <section className="flex flex-col gap-4 lg:sticky lg:top-6 lg:rounded-3xl lg:border lg:border-[#E3EAE1] lg:bg-white lg:p-5">
            <h2 className="hidden text-lg font-extrabold lg:block">Current sale</h2>
            {lines.length === 0 && <p className="hidden text-[#55645A] lg:block">Tap an item to start the sale.</p>}

            {lines.length > 0 && (
              <div className="rounded-[18px] border border-[#E3EAE1] bg-white px-3.5 py-1.5 lg:border-0 lg:px-0">
                {lines.map(({ c, item, qty, price, ok }) => {
                  const onHand = stock.get(item.id) ?? 0;
                  const editing = priceFor === c.itemId;
                  const less = () => (qty > 1 ? change(c.itemId, { qty: String(qty - 1) }) : setCart((p) => p.filter((l) => l.itemId !== c.itemId)));
                  return (
                    <div key={c.itemId} className="border-b border-[#E3EAE1] py-2.5 last:border-0">
                      <div className="flex items-center gap-1.5 min-[380px]:gap-2.5">
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 block break-words font-semibold leading-tight">{item.name}</span>
                          {editing ? (
                            <label className="flex items-center gap-1 text-[13px] text-[#5B6B60]">₦
                              <input autoFocus aria-label={`Price each for ${item.name} in naira`} inputMode="decimal" value={c.price}
                                onChange={(e) => change(c.itemId, { price: e.target.value })} onBlur={() => setPriceFor(null)}
                                className="h-8 w-24 rounded-lg border border-[#B9C6B8] bg-white px-2 text-black" />
                            </label>
                          ) : (
                            <button type="button" onClick={() => setPriceFor(c.itemId)} aria-label={`Change price of ${item.name}`}
                              className="text-[13px] text-[#5B6B60]">
                              {ok ? formatNaira(price as number) : c.price} each
                            </button>
                          )}
                        </span>
                        <button type="button" aria-label={qty > 1 ? `One less ${item.name}` : `Remove ${item.name}`} onClick={less}
                          className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#CBD6C9] bg-white min-[380px]:size-10"><Icon name="minus" size={18} /></button>
                        <input aria-label={`How many ${item.name}`} inputMode="decimal" value={c.qty}
                          onChange={(e) => change(c.itemId, { qty: e.target.value })}
                          className="w-6 bg-transparent text-center font-extrabold min-[380px]:w-7" />
                        <button type="button" aria-label={`One more ${item.name}`}
                          onClick={() => change(c.itemId, { qty: String((qty || 0) + 1) })}
                          className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#CBD6C9] bg-white min-[380px]:size-10"><Icon name="plus" size={18} /></button>
                        <span className="min-w-[4.25rem] text-right font-extrabold tabular-nums">{ok ? formatNaira(lineTotal(qty, price as number)) : '—'}</span>
                      </div>
                      {item.tracks_stock && ok && qty > onHand && <p className="mt-1 text-sm text-amber-900">Only {onHand} in stock</p>}
                    </div>
                  );
                })}
              </div>
            )}

            {lines.length > 0 && (
              <>
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-2 font-extrabold">How did they pay?</legend>
                  <div className="grid grid-cols-3 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
                    {([['paid', 'Paid'], ['part', 'Part paid'], ['credit', 'Owing']] as [PayMode, string][]).map(([k, label]) => (
                      <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className={segment(mode === k, '')}>{label}</button>
                    ))}
                  </div>
                  {mode !== 'credit' && (
                    <div className="grid grid-cols-3 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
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
                  <Picker row label={`Customer ${mode === 'paid' ? '(optional)' : '(required)'}`} placeholder={mode === 'paid' ? 'Add a customer (optional)' : 'Choose the customer (required)'}
                    value={customerId} options={customers} onPick={setCustomerId} />
                  {!newCustomer ? (
                    <button type="button" onClick={() => setNewCustomer(true)} className="min-h-11 text-left text-green-800 underline">+ New customer</button>
                  ) : (
                    <div className="flex flex-col gap-2 rounded-2xl border border-[#E3EAE1] bg-white p-3">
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

                <div className="sticky bottom-0 -mx-4 flex flex-col gap-2.5 rounded-t-[24px] border-t border-[#E4DFCF] bg-[#FFFDF8] px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 shadow-[0_-14px_30px_-18px_rgba(29,42,34,0.45)] dark:border-[#2A3A30] dark:bg-[#18221C] dark:shadow-[0_-14px_30px_-14px_rgba(0,0,0,0.85)] lg:static lg:mx-0 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none dark:lg:bg-transparent">
                  <p className="flex items-baseline justify-between">
                    <span className="text-[#55645A]">{count} {count === 1 ? 'item' : 'items'}</span>
                    <span className="text-[32px] font-extrabold tracking-tight">{formatNaira(total)}</span>
                  </p>
                  <button type="button" disabled={busy} onClick={() => void save()}
                    className="min-h-14 rounded-2xl bg-gradient-to-br from-[#14653A] to-[#0F4A2C] text-xl font-extrabold text-white shadow-[0_14px_26px_-10px_rgba(15,74,44,0.75),0_2px_4px_rgba(15,74,44,0.3)] transition active:scale-[0.98] disabled:opacity-60">
                    {busy ? 'Saving…' : vocab.saveSale}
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
