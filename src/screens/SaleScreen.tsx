import { useVocab } from '../lib/vocabulary';
import Icon from '../components/Icon';
import { creditLimitProblem } from '../db/debts';
import Picker from '../components/Picker';
import { Tile } from '../components/ItemCards';
import { db } from '../db/db';
import { useLive } from '../lib/useBusinessData';
import { useEffect, useMemo, useRef, useState } from 'react';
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

// Desktop look (lg and up). On a phone none of these apply, so the phone screen is exactly as it was.
const D_CARD =
  'lg:rounded-[28px] lg:border lg:border-[#EADFC4]/80 lg:bg-[#FFFBF1] lg:shadow-[0_1px_2px_rgba(60,45,10,0.05),0_18px_36px_-20px_rgba(60,45,10,0.32)] dark:lg:border-[#2A3A30] dark:lg:bg-[#18221C] dark:lg:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_14px_28px_-14px_rgba(0,0,0,0.8)]';
const GOLD_CHIP = 'rounded-full bg-[#F6CB4F]/25 px-2.5 py-0.5 text-[0.85rem] font-bold text-[#7A4F00] dark:bg-[#F6CB4F]/15 dark:text-[#F6CB4F]';
const STEP_BTN = 'flex size-9 items-center justify-center rounded-lg text-[#16301F] transition active:scale-90 enabled:hover:bg-[#14653A]/10 dark:text-[#E7EFE8] dark:enabled:hover:bg-white/10';
const KBD = 'rounded-md border border-[#D9CFAE] bg-[#FFFDF6] px-1.5 py-px text-[12px] font-bold text-[#4F5648] dark:border-[#33453A] dark:bg-[#1D2A22] dark:text-[#B4C3B9]';
const wide = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;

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
  const searchRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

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
    const left = stock.get(itemId) ?? 0;
    const inBasket = Number(cart.find((l) => l.itemId === itemId)?.qty || 0);
    if (item.tracks_stock && inBasket + 1 > left) {
      setError(left > 0 ? `Only ${left} ${item.name} in stock.` : `${item.name} is out of stock.`);
      return;
    }
    setError(null);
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

  // Keyboard shortcuts for a computer: "/" jumps to search, Ctrl or Cmd + Enter saves the sale.
  const saveRef = useRef(save);
  const hasLines = lines.length > 0;
  const busyRef = useRef(busy);
  useEffect(() => {
    saveRef.current = save;
    busyRef.current = busy;
  });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && hasLines && !busyRef.current) {
        e.preventDefault();
        void saveRef.current();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasLines]);

  // If the panel is scrolled, make sure a new message can be seen.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  const inCart = new Map(lines.map((l) => [l.item.id, l.qty]));
  const count = lines.reduce((sum, l) => sum + (l.qty > 0 ? l.qty : 0), 0);
  const segment = (on: boolean, base: string) =>
    `${base} min-h-11 rounded-[11px] font-semibold ${on ? 'bg-[#14653A] text-white' : ''}`;

  return (
    <>
      {/* Same cream page colour as the dashboard, on a computer. */}
      <div aria-hidden="true" className="fixed inset-0 -z-10 hidden bg-gradient-to-b from-[#FDF8EA] to-[#F6EED8] lg:block dark:from-[#101712] dark:to-[#101712]" />

      <main className="mx-auto w-full max-w-sm p-4 pb-0 lg:max-w-[1280px] lg:p-8">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start lg:gap-8 [&>*]:min-w-0">
          <div className="flex flex-col gap-4">
            <header className="flex items-center gap-3">
              <button type="button" onClick={onDone} aria-label="Cancel sale"
                className="flex size-11 items-center justify-center rounded-[14px] border border-[#E3EAE1] bg-white lg:border-[#EADFC4] lg:bg-[#FFFDF6] lg:transition lg:hover:bg-white">
                <Icon name="back" />
              </button>
              <div className="min-w-0 flex-1">
                <h1 className="whitespace-nowrap text-[22px] font-extrabold lg:text-[30px] lg:leading-tight">{vocab.newSale}</h1>
                <span aria-hidden="true" className="mt-1 hidden h-[3px] w-8 rounded-full bg-gradient-to-r from-[#E9A81C] to-[#F5C84B] lg:block" />
              </div>
            </header>

            <p className="-mt-1 hidden flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-[#6A6F62] lg:flex dark:text-[#9FAEA4]">
              <kbd className={KBD}>/</kbd> search
              <span aria-hidden="true" className="mx-1 opacity-40">·</span>
              <kbd className={KBD}>Enter</kbd> add first match
              <span aria-hidden="true" className="mx-1 opacity-40">·</span>
              <kbd className={KBD}>Ctrl</kbd>+<kbd className={KBD}>Enter</kbd> save the sale
            </p>

            {items.length === 0 ? (
              canAddItems ? <FirstItem businessId={businessId} /> : <p className="rounded-2xl border border-[#E3EAE1] bg-white p-4 text-[#5B6B60]">No items yet. Ask the owner to add what you sell.</p>
            ) : (
              <>
                <label className="flex min-h-12 items-center gap-2 rounded-[18px] border border-[#E3EAE1] bg-white px-3.5 text-[#5B6B60] transition lg:min-h-14 lg:rounded-2xl lg:border-[#EADFC4] lg:bg-[#FFFDF6] lg:px-4 lg:shadow-[0_1px_2px_rgba(60,45,10,0.05)] lg:focus-within:border-[#E9B63E] lg:focus-within:ring-[3px] lg:focus-within:ring-[#F6CB4F]/30">
                  <Icon name="search" />
                  <input ref={searchRef} aria-label="Search items" placeholder="Search items" value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setSearch('');
                      else if (e.key === 'Enter' && wide() && shown[0]) {
                        e.preventDefault();
                        addToCart(shown[0].id);
                        setSearch('');
                      }
                    }}
                    className="min-w-0 flex-1 bg-transparent py-3 text-lg text-black outline-none lg:text-[17px]" />
                  {search ? (
                    <button type="button" onClick={() => { setSearch(''); searchRef.current?.focus(); }} aria-label="Clear search"
                      className="hidden size-8 items-center justify-center rounded-full text-[#6A6F62] transition hover:bg-black/5 lg:flex">
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                    </button>
                  ) : (
                    <kbd className={`${KBD} hidden lg:inline`}>/</kbd>
                  )}
                </label>

                <p className="hidden items-baseline justify-between px-1 text-[13px] text-[#6A6F62] lg:flex dark:text-[#9FAEA4]">
                  <span className="font-semibold">Best sellers first</span>
                  <span>{shown.length} {shown.length === 1 ? 'item' : 'items'}</span>
                </p>

                <div className="-mx-2 grid auto-cols-[calc((100%-0.75rem)/2)] grid-flow-col grid-rows-[repeat(2,7.25rem)] gap-3 overflow-x-auto overscroll-x-contain scroll-px-2 snap-x px-2 pb-4 pt-2 [scrollbar-width:none] lg:m-0 lg:auto-cols-auto lg:grid-flow-row lg:grid-cols-[repeat(auto-fill,minmax(184px,1fr))] lg:grid-rows-none lg:auto-rows-[9.5rem] lg:gap-4 lg:overflow-visible lg:p-0 lg:pt-1">
                  {shown.map((item) => {
                    const qty = inCart.get(item.id) ?? 0;
                    const onHand = stock.get(item.id) ?? 0;
                    const low = item.tracks_stock && (onHand <= 0 || (item.reorder_level !== null && onHand <= item.reorder_level));
                    const chip = (item.tracks_stock || item.kind === 'service') && (
                      <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        !item.tracks_stock ? 'bg-green-100 text-green-900 dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]'
                          : low ? 'bg-red-100 text-red-900 dark:bg-[#FFB4A8]/15 dark:text-[#FFB4A8]'
                            : 'bg-gray-100 text-[#55645A] dark:bg-white/10 dark:text-[#B4C3B9]'}`}>
                        {item.tracks_stock ? (onHand > 0 ? `${onHand} left` : 'Sold out') : 'Service'}
                      </span>
                    );
                    return (
                      <button key={item.id} type="button" onClick={() => addToCart(item.id)}
                        aria-disabled={item.tracks_stock && onHand <= 0 && qty === 0}
                        className={`${item.tracks_stock && onHand <= 0 && qty === 0 ? 'opacity-55 ' : ''}group relative flex h-full min-w-0 snap-start flex-col justify-between rounded-[18px] p-3.5 text-left transition duration-150 ease-out active:scale-[0.97] lg:rounded-[22px] lg:p-4 lg:hover:-translate-y-0.5 ${
                          qty > 0
                            ? 'border-2 border-[#14653A] bg-[#E9F5EC] shadow-[0_10px_22px_-10px_rgba(20,101,58,0.55)]'
                            : 'border border-[#E3EAE1] bg-white shadow-[0_1px_2px_rgba(14,26,19,0.06),0_8px_18px_-12px_rgba(14,26,19,0.22)] lg:border-[#EADFC4]/80 lg:bg-[#FFFBF1] lg:hover:border-[#14653A]/40 lg:hover:shadow-[0_1px_2px_rgba(60,45,10,0.06),0_16px_28px_-14px_rgba(60,45,10,0.35)]'}`}>
                        <span className="hidden items-start justify-between gap-2 lg:flex">
                          <Tile name={item.name} size={36} />
                          {chip}
                        </span>
                        <span className="line-clamp-2 text-[15px] font-semibold leading-snug lg:text-[15.5px] lg:font-bold">{item.name}</span>
                        <span className="flex items-end justify-between gap-2">
                          <span className="text-[17px] font-extrabold leading-none text-green-800 lg:text-[19px]">{formatNaira(item.sell_price_kobo)}</span>
                          <span className="lg:hidden">{chip}</span>
                        </span>
                        {qty > 0 && (
                          <span className="absolute -right-2 -top-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-[#14653A] px-1.5 text-sm font-extrabold text-white shadow-md ring-2 ring-white lg:bg-gradient-to-b lg:from-[#F8D56A] lg:to-[#DE9A1E] lg:text-[#3A2600] lg:ring-[#FFFBF1] dark:lg:ring-[#18221C]">
                            {qty}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {shown.length === 0 && (
                  <p className="rounded-2xl border border-dashed border-[#CDBF98] p-6 text-center text-[#6A6F62] dark:border-[#4A5E51] dark:text-[#9FAEA4]">
                    No item matches “{search}”.
                  </p>
                )}
                {shown.length > 4 && <p className="-mt-3 text-center text-xs text-[#55645A] lg:hidden">Swipe sideways for more items</p>}
              </>
            )}
          </div>

          {items.length > 0 && (
            <section className={`flex flex-col gap-4 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:gap-0 lg:overflow-hidden ${D_CARD}`}>
              {/* The sale so far (computer only: on a phone the sale sits under the items) */}
              <div className="hidden items-center justify-between gap-3 px-6 pb-3 pt-5 lg:flex">
                <h2 className="flex items-center gap-2.5 text-[18px] font-extrabold">
                  <span className="grid size-9 place-items-center rounded-full bg-[#DDEBD8] text-[#14653A] dark:bg-[#1F4A33] dark:text-[#8FD6AC]">
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" /></svg>
                  </span>
                  Current sale
                </h2>
                <div className="flex items-center gap-3">
                  {hasLines && <span className={GOLD_CHIP}>{count} {count === 1 ? 'item' : 'items'}</span>}
                  {hasLines && (
                    <button type="button" onClick={() => { setCart([]); setError(null); }} className="text-[13px] font-bold text-[#A12A1D] hover:underline dark:text-[#FFB4A8]">Clear</button>
                  )}
                </div>
              </div>

              <div className="contents lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:gap-4 lg:overflow-y-auto lg:px-6 lg:pb-4">
                {lines.length === 0 && (
                  <div className="hidden flex-col items-center gap-1.5 px-4 py-14 text-center lg:flex">
                    <span className="grid size-16 place-items-center rounded-full bg-[#DDEBD8] text-[#14653A] dark:bg-[#1F4A33] dark:text-[#8FD6AC]">
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 4h2.2l2.1 10.4a1 1 0 0 0 1 .8h8.4a1 1 0 0 0 1-.8L19.4 8H6.4" /><circle cx="9.5" cy="19" r="1.3" /><circle cx="16.5" cy="19" r="1.3" /></svg>
                    </span>
                    <p className="mt-2 text-[17px] font-extrabold">Nothing in this sale yet</p>
                    <p className="max-w-[17rem] text-[14px] text-[#6A6F62] dark:text-[#9FAEA4]">Click an item on the left to add it. Click again to add one more.</p>
                  </div>
                )}

                {lines.length > 0 && (
                  <div className="rounded-[18px] border border-[#E3EAE1] bg-white px-3.5 py-1.5 lg:rounded-none lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
                    {lines.map(({ c, item, qty, price, ok }) => {
                      const onHand = stock.get(item.id) ?? 0;
                      const editing = priceFor === c.itemId;
                      const less = () => (qty > 1 ? change(c.itemId, { qty: String(qty - 1) }) : setCart((p) => p.filter((l) => l.itemId !== c.itemId)));
                      const more = () => {
                        if (item.tracks_stock && (qty || 0) + 1 > onHand) return setError(onHand > 0 ? `Only ${onHand} ${item.name} in stock.` : `${item.name} is out of stock.`);
                        setError(null);
                        change(c.itemId, { qty: String((qty || 0) + 1) });
                      };
                      const remove = () => setCart((p) => p.filter((l) => l.itemId !== c.itemId));
                      const priceEditor = (
                        <label className="flex items-center gap-1 text-[13px] text-[#5B6B60]">₦
                          <input autoFocus aria-label={`Price each for ${item.name} in naira`} inputMode="decimal" value={c.price}
                            onChange={(e) => change(c.itemId, { price: e.target.value })} onBlur={() => setPriceFor(null)}
                            className="h-8 w-24 rounded-lg border border-[#B9C6B8] bg-white px-2 text-black" />
                        </label>
                      );
                      return (
                        <div key={c.itemId} className="border-b border-[#E3EAE1] py-2.5 last:border-0 lg:border-[#EADFC4] lg:py-3.5 dark:lg:border-[#2A3A30]">
                          {/* Phone: one compact row */}
                          <div className="flex items-center gap-1.5 min-[380px]:gap-2.5 lg:hidden">
                            <span className="min-w-0 flex-1">
                              <span className="line-clamp-2 block break-words font-semibold leading-tight">{item.name}</span>
                              {editing ? priceEditor : (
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
                            <button type="button" aria-label={`One more ${item.name}`} onClick={more}
                              className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#CBD6C9] bg-white min-[380px]:size-10"><Icon name="plus" size={18} /></button>
                            <span className="min-w-[4.25rem] text-right font-extrabold tabular-nums">{ok ? formatNaira(lineTotal(qty, price as number)) : '—'}</span>
                          </div>

                          {/* Computer: name and total on top, price and quantity underneath */}
                          <div className="hidden lg:block">
                            <div className="flex items-start gap-3">
                              <Tile name={item.name} size={40} />
                              <div className="min-w-0 flex-1">
                                <p className="line-clamp-2 break-words font-bold leading-tight">{item.name}</p>
                                {editing ? priceEditor : (
                                  <button type="button" onClick={() => setPriceFor(c.itemId)} aria-label={`Change price of ${item.name}`}
                                    className="mt-0.5 inline-flex items-center gap-1 text-[13px] text-[#6A6F62] transition hover:text-[#14653A] dark:text-[#9FAEA4] dark:hover:text-[#8FD6AC]">
                                    {ok ? formatNaira(price as number) : c.price} each
                                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4" /></svg>
                                  </button>
                                )}
                              </div>
                              <p className="shrink-0 text-right text-[17px] font-extrabold tabular-nums">{ok ? formatNaira(lineTotal(qty, price as number)) : '—'}</p>
                            </div>
                            <div className="mt-2.5 flex items-center justify-between pl-[52px]">
                              <button type="button" onClick={remove} aria-label={`Remove ${item.name}`}
                                className="text-[13px] font-semibold text-[#A12A1D] hover:underline dark:text-[#FFB4A8]">Remove</button>
                              <div className="inline-flex items-center rounded-xl border border-[#EADFC4] bg-[#FFFDF6] p-0.5 dark:border-[#2A3A30] dark:bg-[#1D2A22]">
                                <button type="button" aria-label={qty > 1 ? `One less ${item.name}` : `Remove ${item.name}`} onClick={less} className={STEP_BTN}><Icon name="minus" size={16} /></button>
                                <input aria-label={`How many ${item.name}`} inputMode="decimal" value={c.qty}
                                  onChange={(e) => change(c.itemId, { qty: e.target.value })}
                                  className="w-11 bg-transparent text-center font-extrabold tabular-nums outline-none" />
                                <button type="button" aria-label={`One more ${item.name}`} onClick={more} className={STEP_BTN}><Icon name="plus" size={16} /></button>
                              </div>
                            </div>
                          </div>
                          {item.tracks_stock && ok && qty > onHand && <p className="mt-1 text-sm text-amber-900 lg:pl-[52px] dark:text-[#FFD27A]">Only {onHand} in stock. Reduce it to continue.</p>}
                        </div>
                      );
                    })}
                  </div>
                )}

                {lines.length > 0 && (
                  <>
                    <div aria-hidden="true" className="hidden h-px bg-[#EADFC4] lg:block dark:bg-[#2A3A30]" />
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
                        <p className="font-semibold text-amber-900 dark:text-[#FFD27A]">Will be owing: {formatNaira(Math.max(owing, 0))}</p>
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

                    {error && <p ref={errorRef} role="alert" className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
                  </>
                )}
              </div>

              {lines.length > 0 && (
                <div className="sticky bottom-0 -mx-4 flex flex-col gap-2.5 rounded-t-[24px] border-t border-[#E4DFCF] bg-[#FFFDF8] px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 shadow-[0_-14px_30px_-18px_rgba(29,42,34,0.45)] dark:border-[#2A3A30] dark:bg-[#18221C] dark:shadow-[0_-14px_30px_-14px_rgba(0,0,0,0.85)] lg:static lg:mx-0 lg:rounded-none lg:border-[#EADFC4] lg:bg-[#F8F1DC]/60 lg:px-6 lg:pb-6 lg:pt-5 lg:shadow-none dark:lg:border-[#2A3A30] dark:lg:bg-[#141D17]">
                  <p className="flex items-baseline justify-between">
                    <span className="text-[#55645A] lg:hidden">{count} {count === 1 ? 'item' : 'items'}</span>
                    <span className="hidden text-[14px] font-semibold text-[#6A6F62] lg:block dark:text-[#9FAEA4]">Total to pay</span>
                    <span className="text-[32px] font-extrabold tracking-tight lg:text-[38px] lg:leading-none">{formatNaira(total)}</span>
                  </p>
                  <button type="button" disabled={busy} onClick={() => void save()}
                    className="min-h-14 rounded-2xl bg-gradient-to-br from-[#14653A] to-[#0F4A2C] text-xl font-extrabold text-white shadow-[0_14px_26px_-10px_rgba(15,74,44,0.75),0_2px_4px_rgba(15,74,44,0.3)] transition active:scale-[0.98] disabled:opacity-60 lg:enabled:hover:brightness-110">
                    {busy ? 'Saving…' : vocab.saveSale}
                  </button>
                  <p className="hidden text-center text-[12px] text-[#6A6F62] lg:block dark:text-[#9FAEA4]">or press <kbd className={KBD}>Ctrl</kbd> + <kbd className={KBD}>Enter</kbd></p>
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </>
  );
}