import { reportLevel, withReportLevel, type ReportLevel } from '../lib/permissions';
import { EYEBROW, MUTED } from '../lib/ledgerStyle';

type Perms = Record<string, boolean>;

const LEVELS: { key: ReportLevel; label: string; note: string }[] = [
  { key: 'off', label: 'Nothing', note: 'Can sell, but sees no totals and no profit.' },
  { key: 'today', label: 'Today only', note: "Sees today's sales, costs and profit, and today's cash. Nothing for other days." },
  { key: 'full', label: 'Full reports', note: 'Sees profit, costs and reports for any period.' },
];

const GROUPS: { title: string; rows: { key: string; label: string; note: string }[] }[] = [
  { title: 'Selling', rows: [
    { key: 'catalog', label: 'Add items and change prices', note: 'Create items and edit what they sell for.' },
    { key: 'cancel', label: 'Cancel sales', note: 'Undo a sale that was recorded by mistake.' },
  ] },
  { title: 'Stock', rows: [
    { key: 'stock', label: 'Restock and record lost stock', note: 'Add new stock, and write off damaged or missing goods.' },
  ] },
  { title: 'Money', rows: [
    { key: 'expenses', label: 'Record and see expenses', note: 'Add what the business spends and review it.' },
    { key: 'debts', label: 'Write off debts', note: 'Give up on money a customer owes, and go past credit limits.' },
  ] },
  { title: 'Team', rows: [
    { key: 'team', label: 'Manage staff', note: "Add or remove people and change what they can do." },
    { key: 'policy', label: 'Change business policy', note: 'Propose changes to the written rules. You approve each one.' },
  ] },
];

function Switch({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-[#14653A] dark:bg-[#3F9B66]' : 'bg-[#1D2A22]/20 dark:bg-white/20'}`}>
      <span className={`absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.3)] transition-transform ${on ? 'translate-x-5' : ''}`} />
    </span>
  );
}

/** What someone can see and do. `role` only decides what an untouched permission means. */
export default function PermissionsEditor({ value, onChange, canGive, role }: {
  value: Perms; onChange: (next: Perms) => void; canGive: (key: string) => boolean; role: 'manager' | 'staff';
}) {
  const level = reportLevel(value, role);
  const allowedLevel = (k: ReportLevel) => k === 'off' || canGive(k === 'full' ? 'reports' : 'today');

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className={`mb-2 ${EYEBROW}`}>Profit and reports</p>
        <div role="radiogroup" aria-label="Profit and reports" className="grid grid-cols-3 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
          {LEVELS.map((l) => {
            const on = level === l.key;
            return (
              <button key={l.key} type="button" role="radio" aria-checked={on} disabled={!allowedLevel(l.key)}
                onClick={() => onChange(withReportLevel(value, l.key))}
                className={`min-h-11 rounded-[11px] px-1 text-[13.5px] leading-tight transition disabled:opacity-40 ${on
                  ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
                  : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`}>{l.label}</button>
            );
          })}
        </div>
        <p className={`mt-2 text-[13px] leading-snug ${MUTED}`}>{LEVELS.find((l) => l.key === level)!.note}</p>
      </div>

      {GROUPS.map((g) => (
        <div key={g.title}>
          <p className={`mb-2 ${EYEBROW}`}>{g.title}</p>
          <div className="overflow-hidden rounded-[16px] border border-[#E4DFCF] dark:border-[#2A3A30]">
            {g.rows.map((r) => {
              const on = !!value[r.key];
              return (
                <button key={r.key} type="button" role="switch" aria-checked={on} disabled={!canGive(r.key)}
                  onClick={() => onChange({ ...value, [r.key]: !on })}
                  className="flex min-h-14 w-full items-center justify-between gap-3 border-t border-[#E4DFCF] bg-[#FFFDF8] px-3.5 py-2.5 text-left first:border-t-0 disabled:opacity-45 dark:border-[#2A3A30] dark:bg-[#18221C]">
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold">{r.label}</span>
                    <span className={`block text-[12.5px] leading-snug ${MUTED}`}>{r.note}</span>
                  </span>
                  <Switch on={on} />
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
