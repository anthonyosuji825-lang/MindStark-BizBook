import { hoursText, kindOf, occurrenceLine, occurrenceTotals } from '../db/occurrences';
import type { Occurrence } from '../db/types';
import { CARD, EYEBROW, MUTED } from '../lib/ledgerStyle';

/**
 * What happened in the shop that is not a sale: a list for one day, or counts for a month.
 * Shows nothing when nothing happened.
 */
export default function OccurrencesSummary({ rows, title, month }: { rows: Occurrence[]; title: string; month?: { from: string; to: string } }) {
  if (rows.length === 0) return null;
  const totals = month ? occurrenceTotals(rows, month.from, month.to) : [];
  return (
    <section className={`${CARD} p-4`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={EYEBROW}>{title}</h2>
        <span className="text-[13px] font-bold text-[#8A5A00] dark:text-[#FFD27A]">{rows.length}</span>
      </div>
      <ul className="mt-2 flex flex-col">
        {month
          ? totals.map((t) => (
              <li key={t.kind} className="flex items-baseline justify-between gap-3 border-t border-[#E4DFCF] py-2.5 first:border-t-0 dark:border-[#2A3A30]">
                <span className="font-bold">{kindOf(t.kind).label}</span>
                <span className={`text-[14px] tabular-nums ${MUTED}`}>{t.count} {t.count === 1 ? 'time' : 'times'}{t.minutes ? ` · ${hoursText(t.minutes)}` : ''}</span>
              </li>
            ))
          : rows.map((o) => (
              <li key={o.id} className="border-t border-[#E4DFCF] py-2.5 text-[14.5px] font-semibold leading-snug first:border-t-0 dark:border-[#2A3A30]">{occurrenceLine(o)}</li>
            ))}
      </ul>
    </section>
  );
}
