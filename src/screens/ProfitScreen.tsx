import { useState, type ReactNode } from 'react';
import ExportSheet, { ExportButton } from '../components/ExportSheet';
import PageHeader from '../components/PageHeader';
import Icon from '../components/Icon';
import SlowMovers from '../components/SlowMovers';
import { Tile } from '../components/ItemCards';
import { formatNaira } from '../db/money';
import {
  PERIOD_LABEL, periodRange, profitAndLoss, verdictFor, type Period, type ProfitReport,
} from '../db/reports';
import { useLive } from '../lib/useBusinessData';

// Ledger look, shared with the dashboard: warm paper cards, dotted leaders, rules.
const PAPER_EDGE = 'border border-[#E4DFCF] bg-[#FFFDF8] dark:border-[#2A3A30] dark:bg-[#18221C]';
const SHADOW = 'shadow-[0_1px_2px_rgba(29,42,34,0.05),0_8px_18px_-12px_rgba(29,42,34,0.22)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_10px_20px_-12px_rgba(0,0,0,0.8)]';
const SHADOW_LG = 'shadow-[0_1px_2px_rgba(29,42,34,0.06),0_16px_32px_-16px_rgba(29,42,34,0.3)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_18px_34px_-14px_rgba(0,0,0,0.85)]';
const CARD = `${PAPER_EDGE} ${SHADOW} rounded-[20px]`;
const RULE = 'border-[#E4DFCF] dark:border-[#2A3A30]';
const MUTED = 'text-[#6A6F62] dark:text-[#9FAEA4]';
const GOOD = 'text-[#14653A] dark:text-[#8FD6AC]';
const BAD = 'text-[#A12A1D] dark:text-[#FFB4A8]';
const AMBER = 'text-[#8A5A00] dark:text-[#FFD27A]';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
];

const fmt = (day: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-NG', { ...opts, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));

function rangeText(from: string, to: string): string {
  if (from === to) return fmt(from, { weekday: 'long', day: 'numeric', month: 'long' });
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return `${fmt(from, sameMonth ? { weekday: 'short', day: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' })} to ${fmt(to, { weekday: 'short', day: 'numeric', month: 'short' })}`;
}

/** One line of the statement: label, dotted leader, amount. */
function Line({ label, value, minus = false, bold = false, indent = false, tone = '' }: {
  label: ReactNode; value: number; minus?: boolean; bold?: boolean; indent?: boolean; tone?: string;
}) {
  return (
    <div className={`flex items-baseline gap-2 py-[5px] ${indent ? 'pl-3' : ''} ${bold ? 'font-extrabold' : ''}`}>
      <span className={`min-w-0 ${indent ? MUTED : ''}`}>{label}</span>
      <span aria-hidden="true" className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-[#BDB7A3] dark:border-[#4A5E51]" />
      <span className={`shrink-0 tabular-nums ${tone}`}>{minus && value !== 0 ? '−' : ''}{formatNaira(value)}</span>
    </div>
  );
}

function Heading({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <h2 className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#6A6F62] dark:text-[#9FAEA4]">{children}</h2>
      {right}
    </div>
  );
}

// Where the money from sales went. Colours are kept apart in both themes.
const SEGMENTS = {
  goods: { label: 'Goods', color: '#9AA79A' },
  expenses: { label: 'Expenses', color: '#D9A21B' },
  commission: { label: 'Commission', color: '#E0875B' },
  loss: { label: 'Lost stock', color: '#C9442F' },
  debt: { label: 'Bad debts', color: '#7A2E22' },
  profit: { label: 'Profit', color: '#14653A' },
} as const;

function Split({ r }: { r: ProfitReport }) {
  const parts: { key: keyof typeof SEGMENTS; amount: number }[] = [
    { key: 'goods', amount: r.costOfGoods },
    { key: 'expenses', amount: r.expenses },
    { key: 'commission', amount: r.commission },
    { key: 'loss', amount: r.stockLoss },
    { key: 'debt', amount: r.badDebt },
    { key: 'profit', amount: Math.max(0, r.netProfit) },
  ];
  const shown = parts.filter((p) => p.amount > 0);
  const base = shown.reduce((sum, p) => sum + p.amount, 0);
  if (r.sales <= 0 || base <= 0) return null;
  const costs = r.costOfGoods + r.expenses + r.commission + r.stockLoss + r.badDebt;
  const kept = Math.round((r.netProfit / r.sales) * 100);

  return (
    <div className={`mt-5 border-t pt-4 ${RULE}`}>
      <p className="text-[15px] font-semibold">
        {r.netProfit > 0
          ? <>You kept <span className={`font-extrabold ${GOOD}`}>₦{kept}</span> of every ₦100 you sold.</>
          : r.netProfit < 0
            ? <>You spent <span className={`font-extrabold ${BAD}`}>{formatNaira(costs - r.sales)}</span> more than you sold.</>
            : <>Your costs matched what you sold.</>}
      </p>
      <div role="img" aria-label="Where your sales went" className="mt-3 flex h-3.5 gap-[3px] overflow-hidden rounded-full">
        {shown.map((p) => (
          <span key={p.key} style={{ flexGrow: p.amount, flexBasis: 0, background: SEGMENTS[p.key].color }} className="min-w-[5px] first:rounded-l-full last:rounded-r-full" />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
        {shown.map((p) => (
          <li key={p.key} className={`flex items-center gap-1.5 text-[13px] ${MUTED}`}>
            <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: SEGMENTS[p.key].color }} />
            {SEGMENTS[p.key].label}
            <span className="font-bold tabular-nums text-[#1D2A22] dark:text-[#EAF2EC]">{Math.round((p.amount / base) * 100) || '<1'}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ProfitScreen({ businessId, onBack, onHistory }: { businessId: string; onBack: () => void; onHistory: () => void }) {
  const [period, setPeriod] = useState<Period>('week');
  const [exporting, setExporting] = useState(false);
  const report = useLive<ProfitReport | null>(
    () => {
      const { from, to } = periodRange(period);
      return profitAndLoss(businessId, from, to);
    },
    null,
    [businessId, period],
  );
  const verdict = report ? verdictFor(report, period) : null;
  const when = PERIOD_LABEL[period].toUpperCase();

  return (
    <main className="mx-auto flex w-full flex-1 max-w-sm flex-col gap-4 p-4 pb-10 lg:max-w-4xl lg:p-8">
      <PageHeader title="Profit and loss" onBack={onBack} action={<ExportButton onClick={() => setExporting(true)} />} />
      <button type="button" onClick={onHistory} className="-mt-1 flex min-h-11 items-center gap-2 self-start text-[14px] font-bold text-[#14653A] dark:text-[#8FD6AC]">Past months, by year<Icon name="chevron" size={16} /></button>

      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}
            className={`min-h-11 rounded-full border px-2 text-[15px] font-semibold transition active:scale-[0.97] ${
              period === p.key
                ? 'border-[#14653A] bg-[#14653A] text-white shadow-[0_6px_14px_-8px_rgba(20,101,58,0.7)]'
                : `${PAPER_EDGE} ${SHADOW}`
            }`}>
            {p.label}
          </button>
        ))}
      </div>

      {!report || !verdict ? (
        <div className={`${CARD} h-56 animate-pulse`} aria-label="Working it out" />
      ) : (
        <>
          <section className={`${PAPER_EDGE} ${SHADOW_LG} rounded-[22px] p-5`}>
            <p className={`text-[11px] font-extrabold uppercase tracking-[0.14em] ${MUTED}`}>
              {report.netProfit < 0 ? 'Loss' : 'Profit'} {when}
            </p>
            <p className={`mt-1.5 text-[42px] font-extrabold leading-none tracking-tight tabular-nums ${
              report.netProfit > 0 ? GOOD : report.netProfit < 0 ? BAD : ''}`}>
              {report.netProfit < 0 ? '−' : ''}{formatNaira(Math.abs(report.netProfit))}
            </p>
            <p className={`mt-2 text-[13px] font-semibold ${MUTED}`}>{rangeText(report.from, report.to)}</p>
            {report.isEstimate && (
              <p className={`mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#D9A21B]/20 px-3 py-1 text-[12px] font-bold ${AMBER}`}>
                <Icon name="alert" size={14} />Estimate. Some items have no cost price.
              </p>
            )}
            <p className="mt-3 text-[15px] leading-snug">{verdict.reason.replace(' Some items have no cost price, so this is only an estimate.', '')}</p>
            <Split r={report} />
          </section>

          {(report.sales > 0 || report.expenses > 0 || report.stockLoss > 0 || report.badDebt > 0) && (
            <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
              <section className={`${CARD} p-4`}>
                <Heading>The statement</Heading>
                <div className="text-[16px]">
                  <Line label="You sold" value={report.sales} />
                  <Line label="Cost of goods" value={report.costOfGoods} minus />
                  <div className={`my-1.5 border-t ${RULE}`} />
                  <Line label="Profit on goods" value={report.grossProfit} bold />

                  {(report.expensesByCategory.length > 0 || report.commission > 0 || report.stockLoss > 0 || report.badDebt > 0) && (
                    <p className={`mb-0.5 mt-3 text-[11px] font-extrabold uppercase tracking-[0.14em] ${MUTED}`}>Then you spent</p>
                  )}
                  {report.expensesByCategory.map(([category, amount]) => (
                    <Line key={category} label={category} value={amount} minus indent />
                  ))}
                  {report.commission > 0 && <Line label="Staff commission" value={report.commission} minus indent />}
                  {report.stockLoss > 0 && <Line label="Lost or expired stock" value={report.stockLoss} minus indent />}
                  {report.badDebt > 0 && <Line label="Debts you gave up on" value={report.badDebt} minus indent />}

                  <div className={`mb-2 mt-2 h-[5px] border-y ${RULE}`} />
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-extrabold">{report.netProfit >= 0 ? 'Profit' : 'Loss'}</span>
                    <span className={`text-[24px] font-extrabold tabular-nums ${report.netProfit > 0 ? GOOD : report.netProfit < 0 ? BAD : ''}`}>
                      {report.netProfit < 0 ? '−' : ''}{formatNaira(Math.abs(report.netProfit))}
                    </span>
                  </div>
                </div>
              </section>

              <section className="flex flex-col gap-4">
                <div className={`${CARD} p-4`}>
                  <Heading>Money in your hand</Heading>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-[14px] bg-[#F6F3EA] p-3 dark:bg-[#141D17]">
                      <p className={`text-[12px] font-semibold ${MUTED}`}>Received</p>
                      <p className="mt-1 truncate text-[19px] font-extrabold tabular-nums">{formatNaira(report.cashIn)}</p>
                    </div>
                    <div className="rounded-[14px] bg-[#F6F3EA] p-3 dark:bg-[#141D17]">
                      <p className={`text-[12px] font-semibold ${MUTED}`}>Old debts paid</p>
                      <p className="mt-1 truncate text-[19px] font-extrabold tabular-nums">{formatNaira(report.debtsCollected)}</p>
                    </div>
                  </div>
                  <div className={`mt-3 flex items-center justify-between gap-3 border-t pt-3 ${RULE}`}>
                    <span className="font-semibold">Still owed to you</span>
                    <span className={`text-[19px] font-extrabold tabular-nums ${report.stillOwed > 0 ? AMBER : ''}`}>{formatNaira(report.stillOwed)}</span>
                  </div>
                  {report.drawings > 0 && (
                    <p className={`mt-2 text-[13px] ${MUTED}`}>
                      You took {formatNaira(report.drawings)} for yourself. It is not counted against profit.
                    </p>
                  )}
                </div>

                {report.topItems.length > 0 && (
                  <div className={`${CARD} p-4`}>
                    <Heading>Best earners</Heading>
                    <ol className="flex flex-col gap-3.5">
                      {report.topItems.map((i, n) => {
                        const top = report.topItems[0].profit ?? 1;
                        return (
                          <li key={i.itemId} className="flex items-center gap-3">
                            <span className="relative shrink-0">
                              <Tile name={i.name} size={42} />
                              <span className="absolute -left-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full border-2 border-[#FFFDF8] bg-[#1D2A22] text-[10px] font-extrabold text-white dark:border-[#18221C] dark:bg-[#8FD6AC] dark:text-[#101712]">{n + 1}</span>
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-baseline justify-between gap-2">
                                <span className="truncate font-bold">{i.name}</span>
                                <span className={`shrink-0 font-extrabold tabular-nums ${GOOD}`}>+{formatNaira(i.profit ?? 0)}</span>
                              </span>
                              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[#14653A]/10 dark:bg-[#8FD6AC]/15">
                                <span className="block h-full rounded-full bg-gradient-to-r from-[#14653A] to-[#2C9A62] dark:from-[#5FBF8A] dark:to-[#8FD6AC]" style={{ width: `${Math.max(6, Math.round(((i.profit ?? 0) / top) * 100))}%` }} />
                              </span>
                              <span className={`mt-1 block text-[12px] ${MUTED}`}>{i.quantity} sold</span>
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
              </section>
            </div>
          )}

          {report.lossItems.length > 0 && (
            <section className={`${CARD} p-4`}>
              <div className="mb-3 flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#C9442F]/12 text-[#A12A1D] dark:bg-[#FFB4A8]/15 dark:text-[#FFB4A8]"><Icon name="alert" size={20} /></span>
                <div>
                  <h2 className="font-extrabold leading-tight">Sold for less than they cost</h2>
                  <p className={`text-[13px] ${MUTED}`}>Check the selling price or the cost price.</p>
                </div>
              </div>
              <ul className="flex flex-col gap-2.5">
                {report.lossItems.map((i) => (
                  <li key={i.itemId} className="flex items-center gap-3">
                    <Tile name={i.name} size={38} />
                    <span className="min-w-0 flex-1 truncate font-semibold">{i.name}</span>
                    <span className={`font-extrabold tabular-nums ${BAD}`}>−{formatNaira(Math.abs(i.profit ?? 0))}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <SlowMovers businessId={businessId} />
        </>
      )}
      {exporting && <ExportSheet businessId={businessId} initial={periodRange(period)} onClose={() => setExporting(false)} />}
    </main>
  );
}
