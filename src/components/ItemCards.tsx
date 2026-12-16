import { formatNaira } from '../db/money';
import type { Item } from '../db/types';

export type StockState = 'ok' | 'low' | 'out' | 'service';

export interface ItemView {
  item: Item;
  onHand: number;
  state: StockState;
  level: number;          // 0 to 100, how full the stock meter is
  margin: number | null;  // percent of the selling price that is profit
  needsCost: boolean;
}

export const SHADOW = 'shadow-[0_1px_2px_rgba(14,26,19,0.06),0_12px_24px_-16px_rgba(14,26,19,0.28)]';
const LIFT = 'transition duration-150 ease-out active:scale-[0.98] lg:hover:-translate-y-0.5 lg:hover:shadow-[0_1px_2px_rgba(14,26,19,0.06),0_18px_30px_-16px_rgba(14,26,19,0.38)]';

// Soft gradient tiles. Inline styles keep them readable in dark mode too.
const TONES = [
  { a: '#E6EEF5', b: '#CCDCEA', c: '#23405A' },
  { a: '#DDF0E2', b: '#BFE3CB', c: '#124A2D' },
  { a: '#FFF1D6', b: '#FFE0A3', c: '#6B4200' },
  { a: '#F1E6F7', b: '#E0CAEE', c: '#4B2A63' },
];

export function Tile({ name, size = 48 }: { name: string; size?: number }) {
  const t = TONES[[...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % TONES.length];
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center justify-center font-extrabold"
      style={{ width: size, height: size, borderRadius: size < 56 ? 14 : 16, fontSize: size / 2.4,
        background: `linear-gradient(145deg,${t.a},${t.b})`, color: t.c,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,.7),0 4px 10px -6px rgba(14,26,19,.35)' }}>
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

function Meter({ v, wide }: { v: ItemView; wide?: boolean }) {
  if (v.state === 'service') return null;
  const fill = v.state === 'low' ? 'linear-gradient(90deg,#C9442F,#F07A5F)'
    : v.state === 'out' ? '#CBD6C9' : 'linear-gradient(90deg,#14653A,#3FA56A)';
  return (
    <span aria-hidden="true" className={`block h-1.5 overflow-hidden rounded-full bg-[#E8EEE6] ${wide ? 'w-full' : 'w-14'}`}>
      <span className="block h-full rounded-full" style={{ width: `${Math.max(v.level, 4)}%`, background: fill }} />
    </span>
  );
}

function Tag({ v }: { v: ItemView }) {
  const base = 'whitespace-nowrap rounded-full px-2 py-[3px] text-[11px] font-semibold';
  if (v.state === 'low') return <span className={`${base} bg-[#FFE7E3] text-[#A12A1D]`}>Low stock</span>;
  if (v.state === 'out') return <span className={`${base} bg-[#EEF1EC] text-[#5B6B60]`}>Out of stock</span>;
  if (v.state === 'service') return <span className={`${base} bg-green-100 text-green-900`}>Service</span>;
  if (v.needsCost) return <span className={`${base} bg-[#FFF4DC] text-[#7A4B00]`}>Add cost price</span>;
  if (v.margin !== null) return <span className={`${base} bg-[#E6F2E9] text-[#14653A]`}>{Math.round(v.margin)}% margin</span>;
  return null;
}

const qtyColor = (s: StockState) => (s === 'low' ? 'text-[#A12A1D]' : s === 'out' ? 'text-[#9AA79E]' : '');

/** Phone: one compact row per item. */
export function ItemRow({ v, onOpen }: { v: ItemView; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen}
      className={`flex min-h-[76px] w-full items-center gap-3 rounded-[20px] border border-[#E3EAE1] bg-white p-3 text-left ${SHADOW} ${LIFT} ${
        v.state === 'low' ? 'border-l-4 border-l-[#E5604A]' : ''}`}>
      <Tile name={v.item.name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{v.item.name}</span>
        <span className="mt-0.5 flex items-center gap-2">
          <span className="font-extrabold text-[#14653A]">{formatNaira(v.item.sell_price_kobo)}</span>
          <Tag v={v} />
        </span>
      </span>
      {v.state !== 'service' && (
        <span className="flex flex-col items-end gap-1.5">
          <span className={`text-xl font-extrabold leading-none ${qtyColor(v.state)}`}>
            {v.onHand}<span className="text-[11px] font-semibold text-[#5B6B60]"> {v.item.base_unit === 'piece' ? 'left' : v.item.base_unit}</span>
          </span>
          <Meter v={v} />
        </span>
      )}
    </button>
  );
}

/** Desktop: a roomier card with a full-width meter. */
export function ItemBig({ v, onOpen }: { v: ItemView; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen}
      className={`flex flex-col gap-3.5 rounded-[20px] border border-[#E3EAE1] bg-white p-4 text-left ${SHADOW} ${LIFT} ${
        v.state === 'low' ? 'border-t-4 border-t-[#E5604A]' : ''}`}>
      <span className="flex items-center gap-3">
        <Tile name={v.item.name} size={52} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-extrabold">{v.item.name}</span>
          <span className="block text-lg font-extrabold text-[#14653A]">{formatNaira(v.item.sell_price_kobo)}</span>
        </span>
        <Tag v={v} />
      </span>
      {v.state !== 'service' && (
        <span className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between">
            <span className="text-[13px] text-[#5B6B60]">In stock</span>
            <span className={`text-[22px] font-extrabold leading-none ${qtyColor(v.state)}`}>{v.onHand} <span className="text-xs font-semibold text-[#5B6B60]">{v.item.base_unit}</span></span>
          </span>
          <Meter v={v} wide />
        </span>
      )}
    </button>
  );
}
