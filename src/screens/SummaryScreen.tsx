import { useVocab } from '../lib/vocabulary';
import { useState, type ReactNode } from 'react';
import Icon from '../components/Icon';
import WhatsAppIcon from '../components/WhatsAppIcon';
import { clockTime } from '../db/attendance';
import PageHeader from '../components/PageHeader';
import CancelledSales from '../components/CancelledSales';
import OccurrencesSummary from '../components/OccurrencesSummary';
import CashCheck from '../components/CashCheck';
import { gapText } from '../db/cashCount';
import { formatNaira } from '../db/money';
import type { Member } from '../db/types';
import { dailySummary, summaryText, whatsappShareLink, type DailySummary } from '../db/summary';
import { CARD, EYEBROW, MUTED, PRIMARY } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

const HERO = {
  good: 'from-[#14653A] to-[#0B3A22]',
  bad: 'from-[#A12A1D] to-[#6A1A12]',
  neutral: 'from-[#1E5A3A] to-[#0F3A25]',
} as const;
const LABEL = { good: 'Good day', bad: 'Needs attention', neutral: 'Today' } as const;
const RULE = 'border-[#E4DFCF] dark:border-[#2A3A30]';

const signed = (kobo: number) => `${kobo < 0 ? '−' : ''}${formatNaira(Math.abs(kobo))}`;

function Stat({ label, value, dot, hint }: { label: string; value: number; dot: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-[16px] bg-[#F6F3EA] p-3.5 dark:bg-[#141D17]">
      <p className={`flex items-center gap-1.5 text-[12px] font-bold ${MUTED}`}>
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dot}`} />
        <span className="truncate">{label}</span>
      </p>
      <p className="mt-1.5 truncate text-[20px] font-extrabold leading-none tabular-nums">{formatNaira(value)}</p>
      {hint && <p className={`mt-1.5 truncate text-[12px] ${MUTED}`}>{hint}</p>}
    </div>
  );
}

function Line({ label, value, minus = false }: { label: string; value: number; minus?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span className={MUTED}>{label}</span>
      <span className="font-semibold tabular-nums">{minus && value > 0 ? '−' : ''}{formatNaira(value)}</span>
    </div>
  );
}

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${CARD} p-4`}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className={EYEBROW}>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export default function SummaryScreen({
  businessId, businessName, me, fullReports, canHistory, onBack, onHistory,
}: {
  businessId: string;
  me: Member;
  /** Without this, no cost, profit or loss is shown, only what was sold and received. Today's profit is allowed at the "Today only" level. */
  fullReports: boolean;
  /** Past months need full reports, not just today's totals. */
  canHistory: boolean;
  businessName: string;
  onBack: () => void;
  onHistory: () => void;
}) {
  const vocab = useVocab();
  const summary = useLive<DailySummary | null>(() => dailySummary(businessId, me), null, [businessId, me.role, me.user_id]);
  const [cashOpen, setCashOpen] = useState(false);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-4xl lg:p-8">
      <PageHeader title="Today's summary" onBack={onBack} />

      {!summary ? (
        <div className="flex flex-col gap-4" aria-busy="true">
          <div className="h-44 animate-pulse rounded-[24px] bg-[#E4DFCF]/70 dark:bg-[#18221C]" />
          <div className={`${CARD} h-40 animate-pulse`} />
        </div>
      ) : (() => {
        const r = summary.report;
        const tone = fullReports ? summary.verdict.tone : 'neutral';
        const profit = r.netProfit;
        const paidShare = r.sales > 0 ? Math.max(0, Math.min(100, Math.round(((r.sales - summary.newDebts) / r.sales) * 100))) : 0;
        const date = new Date(`${summary.date}T12:00:00`).toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long' });
        const quiet = r.sales === 0 && r.cashIn === 0 && r.expenses === 0;
        return (
          <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5">
            <section className={`relative overflow-hidden rounded-[24px] bg-gradient-to-br p-5 text-white shadow-[0_18px_34px_-16px_rgba(11,58,34,0.7)] lg:col-span-2 lg:p-7 ${HERO[tone]}`}>
              <svg aria-hidden="true" viewBox="0 0 120 80" className="pointer-events-none absolute -bottom-2 -right-2 h-28 w-40 text-white opacity-[0.09]" fill="currentColor">
                <rect x="4" y="48" width="16" height="32" rx="3" /><rect x="28" y="34" width="16" height="46" rx="3" />
                <rect x="52" y="40" width="16" height="40" rx="3" /><rect x="76" y="18" width="16" height="62" rx="3" /><rect x="100" y="8" width="16" height="72" rx="3" />
              </svg>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-white/70">{LABEL[tone]} · {date}</p>
              {summary.opened && <p className="mt-1 text-[12.5px] font-semibold text-white/75">Opened at {clockTime(summary.opened.at)} by {summary.opened.name}</p>}
              <p className="mt-4 text-[13px] font-semibold text-white/75">
                {fullReports ? (profit < 0 ? 'Loss today' : 'Profit today') : vocab.sold}
              </p>
              <p className="mt-1 text-[44px] font-extrabold leading-none tracking-tight tabular-nums lg:text-[56px]">
                {fullReports ? signed(profit) : formatNaira(r.sales)}
              </p>
              <p className="relative mt-3 max-w-[30ch] text-[15px] font-semibold leading-snug text-white/90">
                {quiet ? 'Nothing recorded yet today.' : fullReports ? summary.verdict.headline : `${paidShare}% of it is paid for`}
              </p>
              <div className="relative mt-4 flex flex-wrap gap-2">
                {[
                  `${summary.salesCount} ${summary.salesCount === 1 ? 'sale' : 'sales'}`,
                  ...(fullReports ? [`Sold ${formatNaira(r.sales)}`] : [`Received ${formatNaira(r.cashIn)}`]),
                  ...(summary.cancelled.count ? [`${summary.cancelled.count} cancelled`] : []),
                ].map((t) => (
                  <span key={t} className="rounded-full bg-white/15 px-3 py-1 text-[12.5px] font-bold backdrop-blur-sm">{t}</span>
                ))}
              </div>
              {fullReports && r.isEstimate && <p className="relative mt-3 text-[12.5px] font-semibold text-[#FFD27A]">Estimate. Some items have no cost price.</p>}
            </section>

            <Section title="Money today">
              <div className="grid grid-cols-2 gap-2.5">
                <Stat label="Sold" value={r.sales} dot="bg-[#14653A]" />
                <Stat label="Received" value={r.cashIn} dot="bg-[#2E8B57]" />
                <Stat label="New debts" value={summary.newDebts} dot="bg-[#C98A1B]" hint="Sold, not paid" />
                <Stat label="Old debts paid" value={r.debtsCollected} dot="bg-[#4F7CAC]" hint="Collected today" />
              </div>
              {r.sales > 0 && (
                <div className="mt-4">
                  <div className="flex items-baseline justify-between text-[13px]">
                    <span className={`font-semibold ${MUTED}`}>Paid on today's sales</span>
                    <span className="font-extrabold tabular-nums">{paidShare}%</span>
                  </div>
                  <div role="img" aria-label={`${paidShare} percent of today's sales are paid`} className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[#E4DFCF] dark:bg-[#2A3A30]">
                    <div className="h-full rounded-full bg-gradient-to-r from-[#14653A] to-[#2E8B57]" style={{ width: `${paidShare}%` }} />
                  </div>
                </div>
              )}
            </Section>

            {fullReports && !quiet && (
              <Section title="How the profit works out">
                <Line label="You sold" value={r.sales} />
                <Line label="Cost of goods" value={r.costOfGoods} minus />
                <div className={`my-1 border-t ${RULE}`} />
                <div className="flex items-baseline justify-between gap-3 py-1.5 font-bold">
                  <span>Profit on goods</span><span className="tabular-nums">{signed(r.grossProfit)}</span>
                </div>
                {r.expenses + r.commission > 0 && <Line label="Expenses" value={r.expenses + r.commission} minus />}
                {r.stockLoss > 0 && <Line label="Lost or expired stock" value={r.stockLoss} minus />}
                {r.badDebt > 0 && <Line label="Debts given up on" value={r.badDebt} minus />}
                <div className={`mb-2 mt-1.5 h-[5px] border-y ${RULE}`} />
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-extrabold">{profit < 0 ? 'Loss' : 'Profit'}</span>
                  <span className={`text-[22px] font-extrabold tabular-nums ${profit < 0 ? 'text-[#A12A1D] dark:text-[#FFB4A8]' : 'text-[#14653A] dark:text-[#8FD6AC]'}`}>{signed(profit)}</span>
                </div>
              </Section>
            )}

            <CancelledSales data={summary.cancelled} today={summary.date} title="Cancelled today" />
            <OccurrencesSummary rows={summary.occurrences} title="What happened today" />

            <Section
              title="Running low"
              aside={summary.lowStock.length > 0 ? <span className="rounded-full bg-[#FDE7E3] px-2.5 py-0.5 text-[12px] font-bold text-[#A12A1D] dark:bg-[#3A1612] dark:text-[#FFB4A8]">{summary.lowStock.length}</span> : undefined}
            >
              {summary.lowStock.length === 0 ? (
                <p className={`flex items-center gap-2 ${MUTED}`}><Icon name="check" size={18} />Nothing is running low.</p>
              ) : (
                <ul className="flex flex-col">
                  {summary.lowStock.map((i) => (
                    <li key={i.itemId} className={`flex items-center justify-between gap-3 border-t py-2.5 first:border-t-0 first:pt-0 ${RULE}`}>
                      <span className="min-w-0 truncate font-semibold">{i.name}</span>
                      <span className="shrink-0 rounded-full bg-[#FDE7E3] px-2.5 py-1 text-[12.5px] font-bold text-[#A12A1D] dark:bg-[#3A1612] dark:text-[#FFB4A8]">{i.onHand} {i.unit} left</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <div className="flex flex-col gap-3">
              <button type="button" onClick={() => setCashOpen((o) => !o)} aria-expanded={cashOpen}
                className={`${CARD} flex min-h-16 items-center gap-3 px-4 text-left`}>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-[#DDF0E2] text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name="debt" size={20} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-extrabold">Cash check</span>
                  <span className={`block truncate text-[13px] ${MUTED}`}>{summary.cash ? `Counted ${formatNaira(summary.cash.counted_kobo)}, ${gapText(summary.cash.gap_kobo).toLowerCase().replace(/\.$/, '')}` : 'Count the drawer and see if it balances'}</span>
                </span>
                <span className={`transition-transform ${cashOpen ? 'rotate-90' : ''}`}><Icon name="chevron" size={20} /></span>
              </button>
              {cashOpen && <CashCheck businessId={businessId} date={summary.date} me={me} />}
            </div>

            <div className="flex flex-col gap-3 lg:col-span-2 lg:flex-row">
              <a href={whatsappShareLink(summaryText(businessName, summary, fullReports))} target="_blank" rel="noopener noreferrer" className={`${PRIMARY} !text-base lg:flex-1`}>
                <WhatsAppIcon size={20} />Send on WhatsApp
              </a>
              {canHistory && (
                <button type="button" onClick={onHistory} className={`${CARD} flex min-h-14 items-center justify-between gap-3 px-4 text-left font-bold lg:flex-1`}>
                  Past months, by year
                  <Icon name="chevron" size={20} />
                </button>
              )}
            </div>
          </div>
        );
      })()}
    </main>
  );
}
