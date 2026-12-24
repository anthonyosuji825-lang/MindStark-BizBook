import type { ReactNode } from 'react';
import Icon from './Icon';
import { CARD, EYEBROW, MUTED } from '../lib/ledgerStyle';

/** Small building blocks shared by the Settings and Profile screens. */

export type GlyphName =
  | 'lock' | 'fingerprint' | 'clock' | 'moon' | 'textsize' | 'sync' | 'doc' | 'key'
  | 'download' | 'logout' | 'building' | 'user' | 'phone' | 'pin' | 'pencil' | 'camera' | 'palette' | 'bell';

const PATHS: Record<GlyphName, string> = {
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  fingerprint: 'M12 4a6 6 0 0 0-6 6v2M12 7.5a2.5 2.5 0 0 0-2.5 2.5v3.5c0 1.5-.4 3-1.2 4.2M12 10v4.5c0 2-.5 3.8-1.5 5.5M15 10.5v3c0 2.2-.4 4.2-1.2 6M18 9.5V13c0 2-.3 3.8-.8 5.4',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  textsize: 'M3.5 19l4.5-12 4.5 12M5.2 14.5h5.6M15 19l2.8-7 2.7 7M16 17h3.6',
  sync: 'M4 5v5h5M20 19v-5h-5M5.8 14.5A7 7 0 0 0 19 12.5M18.2 9.5A7 7 0 0 0 5 11.5',
  doc: 'M7 3h7l4 4v14H7zM14 3v4h4M10 13h5M10 17h5',
  key: 'M15 8a4 4 0 1 0-3.8 4L4 19.2V21h3v-2h2v-2h1.8l1.4-1.4A4 4 0 0 0 15 8z',
  download: 'M12 4v11m0 0 4-4m-4 4-4-4M5 20h14',
  logout: 'M9 4H5v16h4M16 16l4-4-4-4M20 12H9',
  building: 'M4 20V8l8-4 8 4v12M9 20v-6h6v6M8.5 11h.01M12 11h.01M15.5 11h.01',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20c0-3.3 3.1-6 7-6s7 2.7 7 6',
  phone: 'M6.5 3h3l1.5 4-2 1.3a11 11 0 0 0 5.7 5.7L16 12l4 1.5v3A2.5 2.5 0 0 1 17.5 19 14.5 14.5 0 0 1 5 6.5 2.5 2.5 0 0 1 6.5 3z',
  pin: 'M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  pencil: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4',
  palette: 'M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.8 1.7-1.6 0-.5-.3-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4c0-4.4-4-8.2-9-8.2zM7.5 12h.01M9.5 8h.01M14 7.5h.01M16.5 10.5h.01',
  bell: 'M6 17v-6a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4',
  camera: 'M4 8h3l1.6-2.5h6.8L17 8h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
};

export function Glyph({ name, className = 'size-5' }: { name: GlyphName; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={PATHS[name]} />
    </svg>
  );
}

const TONES = {
  green: 'bg-[#DDEBD8] text-[#14653A] dark:bg-[#1F4A33] dark:text-[#8FD6AC]',
  gold: 'bg-[#F7E3B0] text-[#8A5A00] dark:bg-[#3A3014] dark:text-[#FFD27A]',
  red: 'bg-[#FBE0DB] text-[#A12A1D] dark:bg-[#4A2420] dark:text-[#FFB4A8]',
};

/** The round coloured badge at the left of a row. */
export function IconDisc({ children, tone = 'green' }: { children: ReactNode; tone?: keyof typeof TONES }) {
  return <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${TONES[tone]}`}>{children}</span>;
}

/** A small status label, such as "On" or "Off". */
export function Pill({ children, tone = 'green' }: { children: ReactNode; tone?: 'green' | 'gold' | 'red' }) {
  const look = tone === 'green'
    ? 'bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]'
    : tone === 'gold'
      ? 'bg-[#F6CB4F]/25 text-[#7A4F00] dark:bg-[#F6CB4F]/15 dark:text-[#F6CB4F]'
      : 'bg-[#A12A1D]/10 text-[#A12A1D] dark:bg-[#FFB4A8]/15 dark:text-[#FFB4A8]';
  return <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-extrabold ${look}`}>{children}</span>;
}

/** A titled group: a small heading above one card whose rows are separated by thin lines. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className={`px-1 ${EYEBROW}`}>{title}</h2>
      <div className={`${CARD} divide-y divide-[#E4DFCF] overflow-hidden dark:divide-[#2A3A30]`}>{children}</div>
    </section>
  );
}

export const ChevronRight = () => <span className={MUTED}><Icon name="chevron" size={20} /></span>;

/** One row: badge, title, small description, and something on the right. Tappable when given onClick. */
export function Row({ icon, title, sub, trailing, onClick, danger = false, className = '' }: {
  icon: ReactNode; title: string; sub?: string; trailing?: ReactNode; onClick?: () => void; danger?: boolean; className?: string;
}) {
  const body = (
    <>
      {icon}
      <span className="min-w-0 flex-1">
        <span className={`block text-[15.5px] font-bold leading-snug ${danger ? 'text-[#A12A1D]' : ''}`}>{title}</span>
        {sub && <span className={`block text-[13px] leading-snug ${MUTED}`}>{sub}</span>}
      </span>
      {trailing}
    </>
  );
  const base = `flex min-h-[68px] w-full items-center gap-3.5 p-4 text-left ${className}`;
  return onClick ? (
    <button type="button" onClick={onClick} className={`${base} transition active:bg-[#F6EFDA] dark:active:bg-[#1D2A22]`}>{body}</button>
  ) : (
    <div className={base}>{body}</div>
  );
}

/** Space for controls (buttons, inputs) that sit inside a group. */
export function Block({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 p-4">{children}</div>;
}

export function Switch({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-[#14653A] dark:bg-[#3F9B66]' : 'bg-[#1D2A22]/20 dark:bg-white/20'}`}>
      <span className={`absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.3)] transition-transform ${on ? 'translate-x-5' : ''}`} />
    </span>
  );
}

/** A row of choices where exactly one is picked. */
export function Seg({ label, value, options, onPick }: {
  label: string; value: string; options: [string, string][]; onPick: (v: string) => void;
}) {
  return (
    <fieldset>
      <legend className={`mb-2 text-[13px] font-semibold ${MUTED}`}>{label}</legend>
      <div className="grid grid-flow-col auto-cols-fr gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
        {options.map(([key, text]) => (
          <button key={key} type="button" aria-pressed={value === key} onClick={() => onPick(key)}
            className={`min-h-11 rounded-[11px] px-2 text-[14.5px] transition ${value === key
              ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
              : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`}>
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}