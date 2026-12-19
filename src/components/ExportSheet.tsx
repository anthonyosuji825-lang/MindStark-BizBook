import { useState } from 'react';
import { db, todayLagos } from '../db/db';
import { periodRange } from '../db/reports';
import { collectReport } from '../lib/exports/collect';
import { expensesCsv, salesCsv, stockCsv } from '../lib/exports/csv';
import { deliver } from '../lib/exports/deliver';
import { CARD, EYEBROW, FIELD, MUTED } from '../lib/ledgerStyle';
import Icon, { type IconName } from './Icon';

type Preset = 'week' | 'month' | 'last' | 'year' | 'custom';
type Kind = 'pdf' | 'sales' | 'expenses' | 'stock';

const pad = (n: number) => String(n).padStart(2, '0');
const nice = (d: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

function rangeFor(preset: Preset, today: string): { from: string; to: string } {
  const [y, m] = today.split('-').map(Number);
  if (preset === 'week') return periodRange('week');
  if (preset === 'month') return { from: `${y}-${pad(m)}-01`, to: today };
  if (preset === 'year') return { from: `${y}-01-01`, to: today };
  const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1;
  return { from: `${ly}-${pad(lm)}-01`, to: `${ly}-${pad(lm)}-${pad(new Date(Date.UTC(ly, lm, 0)).getUTCDate())}` };
}

/** The small button that opens the export panel. */
export function ExportButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Export"
      className="flex h-11 shrink-0 items-center gap-1.5 rounded-[14px] border border-[#E4DFCF] bg-[#FFFDF8] px-3.5 font-bold text-[#14653A] shadow-[0_1px_2px_rgba(29,42,34,0.05)] active:scale-[0.97] dark:border-[#2A3A30] dark:bg-[#18221C] dark:text-[#8FD6AC]">
      <Icon name="download" size={18} />Export
    </button>
  );
}

export default function ExportSheet({ businessId, initial, onClose }: {
  businessId: string; initial?: { from: string; to: string }; onClose: () => void;
}) {
  const today = todayLagos();
  const [preset, setPreset] = useState<Preset>(initial ? 'custom' : 'month');
  const [from, setFrom] = useState(initial?.from ?? rangeFor('month', today).from);
  const [to, setTo] = useState(initial?.to ?? today);
  const [busy, setBusy] = useState<Kind | null>(null);
  const [done, setDone] = useState<Kind | null>(null);
  const [error, setError] = useState('');

  const pick = (p: Preset) => {
    setPreset(p);
    setDone(null);
    if (p !== 'custom') {
      const r = rangeFor(p, today);
      setFrom(r.from);
      setTo(r.to);
    }
  };
  const bad = !from || !to || from > to;

  async function run(kind: Kind) {
    setBusy(kind);
    setError('');
    setDone(null);
    try {
      const business = await db.businesses.get(businessId);
      if (!business) throw new Error('Could not find this business.');
      const data = await collectReport(business, from, to);
      let file: File;
      if (kind === 'pdf') {
        const { buildReportPdf } = await import('../lib/exports/pdf');   // loaded only when needed
        file = await buildReportPdf(data);
      } else {
        file = kind === 'sales' ? salesCsv(data) : kind === 'expenses' ? expensesCsv(data) : stockCsv(data);
      }
      await deliver(file);
      setDone(kind);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  const actions: [Kind, IconName, string, string, string][] = [
    ['pdf', 'summary', 'Business report', 'PDF', 'Profit, expenses, best sellers, who owes you and every sale. Ready for an accountant or a bank.'],
    ['sales', 'items', 'Sales list', 'CSV', 'One row per sale. Opens in Excel or Google Sheets.'],
    ['expenses', 'expense', 'Expenses list', 'CSV', 'Every expense with its category and date.'],
    ['stock', 'stock', 'Stock list', 'CSV', 'What you have now, with cost and value. Not tied to the dates.'],
  ];

  return (
    <div role="dialog" aria-modal="true" aria-label="Export" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 lg:items-center">
      <div onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-sm flex-col gap-3.5 overflow-y-auto rounded-t-3xl bg-[#F4F1E8] p-4 pb-6 dark:bg-[#101712] lg:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold">Reports and exports</h2>
          <button type="button" onClick={onClose} className="min-h-11 px-2 font-semibold underline">Close</button>
        </div>

        <div>
          <p className={`mb-2 ${EYEBROW}`}>Period</p>
          <div className="grid grid-cols-5 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
            {([['week', 'Week'], ['month', 'Month'], ['last', 'Last'], ['year', 'Year'], ['custom', 'Dates']] as [Preset, string][]).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={preset === k} onClick={() => pick(k)}
                className={`min-h-10 rounded-[11px] text-[14px] ${preset === k
                  ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
                  : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`}>{label}</button>
            ))}
          </div>
          {preset === 'custom' ? (
            <div className="mt-3 grid grid-cols-2 gap-3">
              {([['From', from, setFrom], ['To', to, setTo]] as const).map(([label, value, set]) => (
                <label key={label} className={`flex flex-col gap-1.5 text-[13px] font-semibold ${MUTED}`}>{label}
                  <input type="date" value={value} max={today} onChange={(e) => { set(e.target.value); setDone(null); }} className={`${FIELD} !h-12 !text-base`} />
                </label>
              ))}
            </div>
          ) : (
            <p className={`mt-2 text-[13px] ${MUTED}`}>{nice(from)} to {nice(to)}</p>
          )}
          {bad && <p role="alert" className="mt-2 text-[13px] font-semibold text-[#A12A1D] dark:text-[#FFB4A8]">The start date must come before the end date.</p>}
        </div>

        <ul className="flex flex-col gap-2.5">
          {actions.map(([kind, icon, title, tag, sub]) => (
            <li key={kind}>
              <button type="button" disabled={busy !== null || (bad && kind !== 'stock')} onClick={() => void run(kind)}
                className={`${CARD} flex w-full items-center gap-3 p-3.5 text-left transition active:scale-[0.98] disabled:opacity-60`}>
                <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-[#DDF0E2] text-[#14653A] dark:bg-[#1F4A33] dark:text-[#8FD6AC]">
                  <Icon name={icon} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="font-extrabold">{title}</span>
                    <span className="rounded-full bg-[#1D2A22]/[0.07] px-2 py-0.5 text-[11px] font-bold dark:bg-white/10">{tag}</span>
                  </span>
                  <span className={`block text-[13px] leading-snug ${MUTED}`}>{sub}</span>
                </span>
                <span className="shrink-0 text-sm font-bold text-[#14653A] dark:text-[#8FD6AC]">
                  {busy === kind ? 'Preparing…' : done === kind ? 'Done ✓' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="rounded-2xl bg-[#FFE7E3] p-3 text-[#A12A1D] dark:bg-[#42201C] dark:text-[#FFB4A8]">{error}</p>}
        <p className={`text-[12px] leading-snug ${MUTED}`}>On a phone, you pick where to send the file (WhatsApp, email, Drive). On a computer it downloads.</p>
      </div>
    </div>
  );
}
