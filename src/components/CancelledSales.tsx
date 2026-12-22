import { formatNaira } from '../db/money';
import type { CancelledSummary } from '../db/archive';
import { friendlyDate } from '../lib/friendlyDate';
import { CARD, EYEBROW, MUTED } from '../lib/ledgerStyle';

const PILL = 'shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-bold';

/**
 * Sales cancelled in the period, each with its reason, so nothing disappears quietly.
 * Used on the daily and monthly summaries. Shows nothing when nothing was cancelled.
 */
export default function CancelledSales({ data, today, title = 'Cancelled sales' }: { data: CancelledSummary; today: string; title?: string }) {
  if (data.count === 0) return null;
  const day = (d: string) => friendlyDate(d, today);
  return (
    <section className={`${CARD} p-4`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={EYEBROW}>{title}</h2>
        <span className="text-[13px] font-bold text-[#8A5A00] dark:text-[#FFD27A]">{data.count} · {formatNaira(data.amount)}</span>
      </div>
      <p className={`mt-1 text-[13px] leading-snug ${MUTED}`}>Not counted in sales or profit while cancelled.</p>
      <ul className="mt-2 flex flex-col">
        {data.rows.map((r) => (
          <li key={r.reversal.id} className="border-t border-[#E4DFCF] py-3 first:border-t-0 dark:border-[#2A3A30]">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate font-bold">{r.what}{r.customer ? ` · ${r.customer}` : ''}</span>
              <span className={`shrink-0 font-extrabold tabular-nums ${r.restoredAs ? MUTED : ''}`}>{formatNaira(r.sale.total_kobo)}</span>
            </div>
            <p className="mt-1 break-words text-[14px] font-semibold text-[#8A5A00] dark:text-[#FFD27A]">
              “{r.reason ?? 'No reason recorded'}”
            </p>
            <p className={`mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12.5px] ${MUTED}`}>
              <span>Sold {day(r.soldOn).toLowerCase()}</span>
              <span>· Cancelled {day(r.cancelledOn).toLowerCase()} by {r.cancelledBy}</span>
              {r.restoredAs && <span className={`${PILL} bg-[#DDF0E2] text-[#0F4A2C] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]`}>Restored</span>}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
