import type { ReactNode } from 'react';
import Icon, { type IconName } from './Icon';
import { SHADOW, Tile } from './ItemCards';

// Shared pieces for the Restock and Lost stock tabs, so they look like the Items tab.
// Colours are ones that already have dark-mode versions in index.css.

/** White card with the Items-tab shadow. In dark mode a plain shadow cannot be seen, so there is a top highlight too. */
export const CARD = `rounded-[20px] border border-[#E3EAE1] bg-white ${SHADOW} dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_10px_20px_-12px_rgba(0,0,0,0.8)]`;

export const FIELD =
  'h-14 w-full rounded-[14px] border border-[#B9C6B8] bg-white px-3.5 text-lg font-semibold text-black outline-none transition placeholder:font-normal placeholder:text-[#9AA79E] focus:border-[#14653A] focus:ring-4 focus:ring-[#14653A]/15 dark:focus:ring-[#8FD6AC]/25';

const BTN = 'flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br text-lg font-extrabold text-white transition enabled:active:scale-[0.98] disabled:opacity-45 disabled:shadow-none';
export const PRIMARY = `${BTN} from-[#14653A] to-[#0F4A2C] shadow-[0_14px_26px_-10px_rgba(15,74,44,0.75),0_2px_4px_rgba(15,74,44,0.3)]`;
export const DANGER = `${BTN} from-[#C9442F] to-[#A12A1D] shadow-[0_14px_26px_-10px_rgba(161,42,29,0.75),0_2px_4px_rgba(161,42,29,0.3)]`;

export function Label({ children }: { children: ReactNode }) {
  return <span className="text-[13px] font-semibold text-[#5B6B60]">{children}</span>;
}

/** A round pill like the filter chips on the Items tab. */
export function Chip({ on, onClick, children, tone = 'green', className = '', dashed = false }: {
  on?: boolean; onClick: () => void; children: ReactNode; tone?: 'green' | 'red'; className?: string; dashed?: boolean;
}) {
  const onCls = tone === 'red'
    ? 'border-[#C9442F] bg-[#C9442F] text-white shadow-[0_6px_14px_-8px_rgba(201,68,47,0.7)]'
    : 'border-[#14653A] bg-[#14653A] text-white shadow-[0_6px_14px_-8px_rgba(20,101,58,0.7)]';
  const offCls = dashed ? 'border-dashed border-[#B9C6B8] bg-white text-[#14653A]' : `border-[#E3EAE1] bg-white ${SHADOW}`;
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`min-h-11 rounded-full border px-4 font-semibold transition active:scale-[0.97] ${on ? onCls : offCls} ${className}`}>
      {children}
    </button>
  );
}

/** Messages. "ok" is green, "warn" is amber. */
export function Notice({ tone, children }: { tone: 'ok' | 'warn'; children: ReactNode }) {
  const ok = tone === 'ok';
  return (
    <p role={ok ? 'status' : 'alert'}
      className={`flex items-start gap-2.5 rounded-[16px] p-3.5 text-[0.95rem] ${ok ? 'bg-[#E6F2E9] text-[#14653A]' : 'bg-[#FFF4DC] text-[#7A4B00]'}`}>
      <span className="mt-0.5 shrink-0"><Icon name={ok ? 'check' : 'alert'} size={20} /></span>
      <span>{children}</span>
    </p>
  );
}

/** The item you picked: its letter tile, its name and a line of facts. */
export function PickedItem({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-[16px] bg-[#E8EEE6] p-3">
      <Tile name={name} size={44} />
      <span className="min-w-0">
        <span className="block truncate font-extrabold">{name}</span>
        <span className="block text-[13px] text-[#5B6B60]">{children}</span>
      </span>
    </div>
  );
}

/** A small icon on a soft square, for card headings. */
export function IconTile({ name, tone }: { name: IconName; tone: string }) {
  return <span className={`flex size-11 shrink-0 items-center justify-center rounded-[14px] ${tone}`}><Icon name={name} /></span>;
}

export function SectionTitle({ title, count }: { title: string; count?: number }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="text-[17px] font-extrabold">{title}</h2>
      {count !== undefined && count > 0 && (
        <span className="rounded-full bg-[#E8EEE6] px-2.5 py-0.5 text-[13px] font-semibold text-[#5B6B60]">Last {count}</span>
      )}
    </div>
  );
}

/** One row in a history list: item tile, what happened, the amount and an Undo button. */
export function EntryCard({ name, sub, tag, amount, amountClass = '', onUndo }: {
  name: string; sub: ReactNode; tag?: ReactNode; amount: string; amountClass?: string; onUndo: () => void;
}) {
  return (
    <li className={`${CARD} flex min-h-[76px] items-center gap-3 p-3`}>
      <Tile name={name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{name}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[#5B6B60]">
          {tag}
          <span>{sub}</span>
        </span>
      </span>
      <span className="flex flex-col items-end gap-1.5">
        <span className={`text-lg font-extrabold leading-none ${amountClass}`}>{amount}</span>
        <button type="button" onClick={onUndo} aria-label={`Undo ${name}`}
          className="flex min-h-9 items-center gap-1 rounded-full border border-[#E3EAE1] px-3 text-[13px] font-semibold text-[#A12A1D] transition active:bg-[#FFE7E3]">
          <Icon name="undo" size={14} />Undo
        </button>
      </span>
    </li>
  );
}

export function EmptyEntries({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <div className={`${CARD} flex items-center gap-3.5 p-4`}>
      <IconTile name={icon} tone="bg-[#E8EEE6] text-[#5B6B60]" />
      <span>
        <span className="block font-extrabold">{title}</span>
        <span className="block text-[13px] text-[#5B6B60]">{text}</span>
      </span>
    </div>
  );
}
