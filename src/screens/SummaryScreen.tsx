import Icon from '../components/Icon';
import WhatsAppIcon from '../components/WhatsAppIcon';
import PageHeader from '../components/PageHeader';
import CancelledSales from '../components/CancelledSales';
import CashCheck from '../components/CashCheck';
import { formatNaira } from '../db/money';
import { dailySummary, summaryText, whatsappShareLink, type DailySummary } from '../db/summary';
import { CARD, EYEBROW, MUTED, PRIMARY } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

const TONE = {
  good: { box: 'bg-[#DDF0E2] text-[#0F4A2C] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]', label: 'Good day' },
  bad: { box: 'bg-[#FDE7E3] text-[#A12A1D] dark:bg-[#3A1612] dark:text-[#FFB4A8]', label: 'Needs attention' },
  neutral: { box: 'bg-[#1D2A22]/[0.06] text-[#1D2A22] dark:bg-white/10 dark:text-[#E6EFE9]', label: 'Today' },
} as const;

function Row({ label, value, bold = false }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-2.5 ${bold ? 'text-[17px] font-extrabold' : ''}`}>
      <span className={bold ? '' : MUTED}>{label}</span>
      <span className={`tabular-nums ${bold ? '' : 'font-bold'}`}>{formatNaira(value)}</span>
    </div>
  );
}

export default function SummaryScreen({
  businessId, businessName, fullReports, onBack, onHistory,
}: {
  businessId: string;
  /** Without this, no cost, profit or loss is shown, only what was sold and received. */
  fullReports: boolean;
  businessName: string;
  onBack: () => void;
  onHistory: () => void;
}) {
  const summary = useLive<DailySummary | null>(() => dailySummary(businessId), null, [businessId]);
  const rule = 'border-t border-[#E4DFCF] dark:border-[#2A3A30]';

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Today's summary" onBack={onBack} />

      {!summary ? (
        <p className={MUTED}>Working it out…</p>
      ) : (
        <>
          <section className={`rounded-[22px] p-5 ${TONE[fullReports ? summary.verdict.tone : 'neutral'].box}`}>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] opacity-70">{TONE[fullReports ? summary.verdict.tone : 'neutral'].label} · {new Date(`${summary.date}T12:00:00`).toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" })}</p>
            <p className="mt-1.5 text-[24px] font-extrabold leading-tight tracking-tight">{fullReports ? summary.verdict.headline : `You sold ${formatNaira(summary.report.sales)} today`}</p>
          </section>

          <section className={`${CARD} px-4 py-1.5`}>
            <Row label="Sold today" value={summary.report.sales} />
            <div className={rule}><Row label="Money received" value={summary.report.cashIn} /></div>
            <div className={rule}><Row label="New debts (sold, not paid)" value={summary.newDebts} /></div>
            <div className={rule}><Row label="Old debts collected" value={summary.report.debtsCollected} /></div>
            {fullReports && (
              <div className={`${rule} border-t-2`}>
                <Row label={summary.report.netProfit >= 0 ? 'Profit today' : 'Loss today'} value={Math.abs(summary.report.netProfit)} bold />
              </div>
            )}
            {fullReports && summary.report.isEstimate && (
              <p className="pb-2.5 text-[13px] text-[#8A5A00] dark:text-[#FFD27A]">Estimated. Some items have no cost price.</p>
            )}
          </section>

          <CancelledSales data={summary.cancelled} today={summary.date} title="Cancelled today" />

          <section className={`${CARD} p-4`}>
            <h2 className={EYEBROW}>Running low</h2>
            {summary.lowStock.length === 0 ? (
              <p className={`mt-2 flex items-center gap-2 ${MUTED}`}><Icon name="check" size={18} />Nothing is running low.</p>
            ) : (
              <ul className="mt-2 flex flex-col">
                {summary.lowStock.map((i) => (
                  <li key={i.itemId} className={`flex items-center justify-between gap-3 py-2.5 first:pt-0 ${rule} first:border-t-0`}>
                    <span className="min-w-0 truncate font-semibold">{i.name}</span>
                    <span className="shrink-0 rounded-full bg-[#FDE7E3] px-2.5 py-1 text-[12.5px] font-bold text-[#A12A1D] dark:bg-[#3A1612] dark:text-[#FFB4A8]">{i.onHand} {i.unit} left</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <CashCheck businessId={businessId} date={summary.date} />

          <a href={whatsappShareLink(summaryText(businessName, summary, fullReports))} target="_blank" rel="noopener noreferrer" className={PRIMARY}>
            <WhatsAppIcon size={20} />Send summary on WhatsApp
          </a>
          {fullReports && (
            <button type="button" onClick={onHistory} className={`${CARD} flex min-h-14 items-center justify-between gap-3 px-4 text-left font-bold`}>
              Past months, by year
              <Icon name="chevron" size={20} />
            </button>
          )}
        </>
      )}
    </main>
  );
}
