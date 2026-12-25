import { useVocab } from '../lib/vocabulary';
import PageHeader from '../components/PageHeader';
import type { ReactNode } from 'react';
import { useState, type FormEvent } from 'react';
import { addItem } from '../db/actions';
import { archiveItem, restoreItem, updateItem } from '../db/items';
import Icon from '../components/Icon';
import { ItemBig, ItemRow, SHADOW, Tile, type ItemView } from '../components/ItemCards';
import { formatNaira, nairaToKobo } from '../db/money';
import type { Item } from '../db/types';
import { koboToInput, useArchivedItems, useItems, useStock } from '../lib/useBusinessData';

const UNITS = ['piece', 'carton', 'pack', 'bag', 'bottle', 'kg', 'litre', 'dozen'];

const box = 'rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg';

export default function ItemsScreen({ tabs, readOnly = false, showCosts = false,
  businessId, onBack,
}: {
  tabs?: ReactNode;
  readOnly?: boolean;
  showCosts?: boolean;
  businessId: string;
  onBack: () => void;
}) {
  const vocab = useVocab();
  const items = useItems(businessId);
  const archived = useArchivedItems(businessId);
  const [confirmArchive, setConfirmArchive] = useState(false);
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
  const [filter, setFilter] = useState<'all' | 'low' | 'out' | 'service' | 'archived'>('all');
  const [search, setSearch] = useState('');

  function resetAdd() {
    setName(''); setUnit('piece'); setSellPrice(''); setCostPrice(''); setQty(''); setAlertAt('');
    setError(null); setAdding(false);
  }

  function startEdit(item: Item) {
    setConfirmArchive(false);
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

  const biggest = Math.max(1, ...items.filter((i) => i.tracks_stock).map((i) => stock.get(i.id) ?? 0));
  const views: ItemView[] = items.map((item) => {
    const onHand = stock.get(item.id) ?? 0;
    const reorder = item.reorder_level;
    const state = !item.tracks_stock ? 'service' : onHand <= 0 ? 'out'
      : reorder !== null && onHand <= reorder ? 'low' : 'ok';
    const full = reorder ? reorder * 3 : biggest;
    const cost = item.cost_price_kobo;
    return {
      item, onHand, state, level: Math.min(100, Math.round((onHand / full) * 100)),
      margin: showCosts && cost !== null && item.sell_price_kobo > 0 ? ((item.sell_price_kobo - cost) / item.sell_price_kobo) * 100 : null,
      needsCost: showCosts && item.tracks_stock && cost === null,
    };
  });
  const count = { low: views.filter((v) => v.state === 'low').length, out: views.filter((v) => v.state === 'out').length,
    service: views.filter((v) => v.state === 'service').length };
  const healthy = views.length - count.low - count.out - count.service;
  const value = views.reduce((sum, v) => sum + (v.item.cost_price_kobo ?? 0) * Math.max(0, v.onHand), 0);
  const shown = views.filter((v) => (filter === 'all' || (filter === 'service' ? v.state === 'service' : v.state === filter))
    && v.item.name.toLowerCase().includes(search.trim().toLowerCase()));
  const open = (item: Item) => () => startEdit(item);
  const chips: ['all' | 'low' | 'out' | 'service' | 'archived', string][] = [
    ['all', `All ${views.length}`], ['low', `Low ${count.low}`], ['out', `Out ${count.out}`], ['service', `Services ${count.service}`],
    ...(!readOnly && archived.length > 0 ? [['archived', `Archived ${archived.length}`] as ['archived', string]] : [])];
  const statCard = (label: string, big: string, sub: string, tone: string, icon: 'stock' | 'chart' | 'alert' | 'expense') => (
    <div className={`flex items-center gap-3.5 rounded-[20px] border border-[#E3EAE1] bg-white p-4 ${SHADOW}`}>
      <span className={`flex size-[46px] shrink-0 items-center justify-center rounded-[14px] ${tone}`}><Icon name={icon} /></span>
      <span>
        <span className="block text-[13px] text-[#5B6B60]">{label}</span>
        <span className="block text-2xl font-extrabold leading-tight">{big}</span>
        <span className="text-[13px] text-[#5B6B60]">{sub}</span>
      </span>
    </div>
  );
  const addButton = 'items-center gap-2 rounded-full bg-gradient-to-br from-[#14653A] to-[#0F4A2C] font-extrabold text-white shadow-[0_14px_26px_-10px_rgba(15,74,44,0.75),0_2px_4px_rgba(15,74,44,0.3)] transition active:scale-[0.97]';

  return (
    <main className="mx-auto flex w-full flex-1 max-w-sm flex-col gap-3.5 p-4 pb-10 lg:max-w-[1180px] lg:gap-5 lg:px-8 lg:py-7">
      <PageHeader title={vocab.itemsAndStock} onBack={onBack}
        action={!readOnly && !adding && !editing ? (
          <button type="button" onClick={() => setAdding(true)} className={`hidden h-[52px] px-5 lg:flex ${addButton}`}>
            <Icon name="plus" />{vocab.addItem}
          </button>
        ) : undefined} />

      {tabs}

      {!readOnly && !adding && !editing && (
        <button type="button" onClick={() => setAdding(true)} aria-label="Add an item"
          className={`fixed bottom-24 right-[max(1.125rem,calc(50%-11.5rem))] z-30 flex h-14 px-5 lg:hidden ${addButton}`}>
          <Icon name="plus" />{vocab.addItem}
        </button>
      )}

      {adding && (
        <form onSubmit={submitAdd} className="flex flex-col gap-3 rounded-2xl border border-[#E3EAE1] bg-white p-4">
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

          <div className="mt-1 border-t border-[#E3EAE1] pt-3">
            {!confirmArchive ? (
              <button type="button" onClick={() => setConfirmArchive(true)} className="min-h-11 font-semibold text-red-800 underline">
                Archive this item
              </button>
            ) : (
              <div role="alert" className="flex flex-col gap-3 rounded-2xl bg-[#FFF4DC] p-3.5 text-[#7A4B00]">
                <p className="font-semibold">Archive {editing.name}?</p>
                <p className="text-[14px]">
                  It will disappear from New sale and your stock list.
                  {editing.tracks_stock && (stock.get(editing.id) ?? 0) > 0 ? ` You still have ${stock.get(editing.id)} ${editing.base_unit} on record, which will no longer be counted in your stock value.` : ''}
                  {' '}Past sales and reports keep it, and you can restore it from Archived.
                </p>
                <div className="flex gap-2">
                  <button type="button" disabled={busy}
                    onClick={async () => { setBusy(true); try { await archiveItem(editing); setEditing(null); setConfirmArchive(false); } finally { setBusy(false); } }}
                    className="min-h-11 flex-1 rounded-xl bg-red-800 font-semibold text-white disabled:opacity-60">Yes, archive it</button>
                  <button type="button" onClick={() => setConfirmArchive(false)} className="min-h-11 rounded-xl border border-[#B9C6B8] bg-white px-4 text-[#132019]">Keep it</button>
                </div>
              </div>
            )}
          </div>
        </form>
      )}

      {items.length === 0 && !adding ? (
        <p className="text-[#5B6B60]">No items yet. Add what you sell, one by one.</p>
      ) : (
        <>
          <div className="hidden gap-4 lg:grid lg:grid-cols-4">
            {statCard(vocab.items, String(views.length), `${count.service} ${count.service === 1 ? 'is a service' : 'are services'}`, 'bg-[#E6F2E9] text-[#14653A]', 'stock')}
            {showCosts ? statCard('Stock value', formatNaira(value), 'at cost price', 'bg-[#EEF1EC] text-[#5B6B60]', 'expense')
              : statCard('In stock', String(healthy), 'healthy items', 'bg-[#EEF1EC] text-[#5B6B60]', 'chart')}
            {statCard('Running low', String(count.low), 'restock soon', 'bg-[#FFE7E3] text-[#A12A1D]', 'alert')}
            {statCard('Out of stock', String(count.out), 'not available', 'bg-[#FFF4DC] text-[#7A4B00]', 'chart')}
          </div>

          <section className={`flex flex-col gap-3 rounded-[20px] border border-[#E3EAE1] bg-white p-4 lg:hidden ${SHADOW}`}>
            <span className="flex items-end justify-between">
              <span>
                <span className="block text-[13px] text-[#5B6B60]">{showCosts ? 'Stock value' : 'Items in stock'}</span>
                <span className="text-[28px] font-extrabold leading-tight">{showCosts ? formatNaira(value) : healthy}</span>
              </span>
              <span className="text-right">
                <span className="block text-[26px] font-extrabold leading-tight">{views.length}</span>
                <span className="text-[13px] text-[#5B6B60]">items</span>
              </span>
            </span>
            <span aria-hidden="true" className="flex h-2.5 gap-[3px] overflow-hidden rounded-full">
              <span className="rounded-full bg-gradient-to-r from-[#14653A] to-[#3FA56A]" style={{ flex: Math.max(healthy, 0.0001) }} />
              <span className="rounded-full bg-[#E5604A]" style={{ flex: count.low || 0.0001 }} />
              <span className="rounded-full bg-[#CBD6C9]" style={{ flex: count.out || 0.0001 }} />
            </span>
            <span className="flex gap-3.5 text-[13px] text-[#5B6B60]">
              <span><b className="text-[#14653A]">●</b> {healthy} healthy</span>
              <span><b className="text-[#E5604A]">●</b> {count.low} low</span>
              <span><b className="text-[#9AA79E]">●</b> {count.out} out</span>
            </span>
          </section>

          <div className="flex flex-col gap-3.5 lg:flex-row-reverse lg:items-center lg:justify-between lg:gap-4">
            <label className={`flex min-h-12 items-center gap-2.5 rounded-[18px] border border-[#E3EAE1] bg-white px-3.5 text-[#5B6B60] lg:w-64 lg:min-h-11 lg:rounded-full ${SHADOW}`}>
              <Icon name="search" size={18} />
              <input aria-label="Search items" placeholder="Search items" value={search} onChange={(e) => setSearch(e.target.value)}
                className="min-w-0 flex-1 bg-transparent py-2.5 text-black outline-none" />
            </label>
            <div className="-mx-4 -mb-2 flex gap-2 overflow-x-auto px-4 pb-3 pt-1 [scrollbar-width:none] lg:m-0 lg:overflow-visible lg:p-0">
              {chips.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
                  className={`min-h-10 shrink-0 rounded-full border px-3.5 font-semibold ${filter === key
                    ? 'border-[#14653A] bg-[#14653A] text-white shadow-[0_6px_14px_-8px_rgba(20,101,58,0.7)]'
                    : `border-[#E3EAE1] bg-white ${SHADOW}`}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filter === 'archived' ? (
            <section className="flex flex-col gap-2.5">
              <p className="text-[13px] text-[#5B6B60]">Archived items do not show in New sale or in your stock. Past sales, receipts and reports still keep them.</p>
              {archived.filter((i) => i.name.toLowerCase().includes(search.trim().toLowerCase())).map((item) => (
                <div key={item.id} className={`flex items-center gap-3 rounded-[20px] border border-[#E3EAE1] bg-white p-3 ${SHADOW}`}>
                  <Tile name={item.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{item.name}</span>
                    <span className="block text-[13px] text-[#5B6B60]">{formatNaira(item.sell_price_kobo)}{item.tracks_stock ? ` · ${stock.get(item.id) ?? 0} ${item.base_unit} on record` : ' · Service'}</span>
                  </span>
                  <button type="button" onClick={() => void restoreItem(item)}
                    className="min-h-11 rounded-xl border border-[#14653A] px-3.5 font-semibold text-[#14653A] active:scale-[0.97]">Restore</button>
                </div>
              ))}
            </section>
          ) : (
            <>
              {shown.length === 0 && <p className="py-4 text-center text-[#5B6B60]">No items match.</p>}
              <ul className="flex flex-col gap-2.5 lg:hidden [&>*]:min-w-0">
                {shown.map((v) => <li key={v.item.id}><ItemRow v={v} onOpen={open(v.item)} /></li>)}
              </ul>
              <ul className="hidden gap-4 lg:grid lg:grid-cols-3 [&>*]:min-w-0">
                {shown.map((v) => <li key={v.item.id} className="flex flex-col [&>button]:h-full"><ItemBig v={v} onOpen={open(v.item)} /></li>)}
              </ul>
            </>
          )}
        </>
      )}
    </main>
  );
}