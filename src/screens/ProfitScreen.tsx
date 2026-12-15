import { useState, type ReactNode } from 'react';
import { formatNaira } from '../db/money';
import {
  PERIOD_LABEL, periodRange, profitAndLoss, verdictFor, type Period, type ProfitReport,
} from '../db/reports';
import SlowMovers from '../components/SlowMovers';
import { useLive } from '../lib/useBusinessData';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
];

const TONE = {
  good: 'bg-green-100 text-green-900',
  bad: 'bg-red-100 text-red-900',
  neutral: 'bg-gray-100 text-gray-800',
} as const;

function Row({ label, value, bold = false, minus = false }: {
  label: ReactNode; value: number; bold?: boolean; minus?: boolean;
}) {
  return (
    <div className={`flex justify-between gap-3 py-1 ${bold ? 'font-bold' : ''}`}>
      <span>{label}</span>
      <span>{minus && value !== 0 ? '−' : ''}{formatNaira(value)}</span>
    </div>
  );
}

export default function ProfitScreen({ businessId, onBack }: { businessId: string; onBack: () => void }) {
  const [period, setPeriod] = useState<Period>('week');
  const report = useLive<ProfitReport | null>(
    () => {
      const { from, to } = periodRange(period);
      return profitAndLoss(businessId, from, to);
    },
    null,
    [businessId, period],
  );
  const verdict = report ? verdictFor(report, period) : null;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm lg:max-w-3xl lg:p-8 flex-col gap-4 p-5 pb-10">
      <header className="-mx-5 -mt-5 flex items-center justify-between gap-3 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <h1 className="text-2xl font-bold">Profit and loss</h1>
        <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-[#7FB595] px-3">
          Back
        </button>
      </header>

      <div className="grid grid-cols-3 gap-2">
        {PERIODS.map((p) => (
          <button key={p.key} type="button" onClick={() => setPeriod(p.key)}
            className={`rounded-xl border p-3 ${period === p.key ? 'border-[#14653A] bg-[#DDF0E2] font-semibold ring-1 ring-[#14653A]' : 'border-[#B9C6B8] bg-white'}`}>
            {p.label}
          </button>
        ))}
      </div>

      {!report || !verdict ? (
        <p className="text-gray-600">Working it out…</p>
      ) : (
        <>
          <section className={`rounded-xl p-4 ${TONE[verdict.tone]}`}>
            <p className="text-2xl font-bold">{verdict.headline}</p>
            <p className="mt-2">{verdict.reason}</p>
          </section>

          <section className="rounded-2xl border border-[#D5DED3] bg-white p-4">
            <h2 className="mb-1 text-lg font-semibold">The numbers</h2>
            <Row label="You sold" value={report.sales} />
            <Row label="What the goods cost you" value={report.costOfGoods} minus />
            <Row label="Profit on goods" value={report.grossProfit} bold />
            <div className="my-2 border-t border-gray-200" />
            {report.expensesByCategory.map(([category, amount]) => (
              <Row key={category} label={category} value={amount} minus />
            ))}
            {report.commission > 0 && <Row label="Staff commission" value={report.commission} minus />}
            {report.stockLoss > 0 && <Row label="Lost or expired stock" value={report.stockLoss} minus />}
            {report.badDebt > 0 && <Row label="Debts you gave up on" value={report.badDebt} minus />}
            <div className="my-2 border-t border-gray-200" />
            <Row
              label={report.netProfit >= 0 ? `Profit ${PERIOD_LABEL[period]}` : `Loss ${PERIOD_LABEL[period]}`}
              value={Math.abs(report.netProfit)}
              bold
            />
            {report.isEstimate && (
              <p className="mt-2 text-sm text-amber-800">
                Estimated. Some items have no cost price. Add them on the Items screen for the real figure.
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-[#D5DED3] bg-white p-4">
            <h2 className="mb-1 text-lg font-semibold">Money in your hand</h2>
            <Row label="Money received" value={report.cashIn} />
            <Row label="Of that, old debts paid" value={report.debtsCollected} />
            <Row label="Still owed to you now" value={report.stillOwed} bold />
            {report.drawings > 0 && (
              <p className="mt-2 text-sm text-gray-600">
                You took {formatNaira(report.drawings)} for yourself. It is not counted against profit.
              </p>
            )}
          </section>

          {report.topItems.length > 0 && (
            <section className="rounded-2xl border border-[#D5DED3] bg-white p-4">
              <h2 className="mb-1 text-lg font-semibold">Best earners</h2>
              {report.topItems.map((i) => (
                <Row key={i.itemId} label={`${i.name} (${i.quantity})`} value={i.profit ?? 0} />
              ))}
            </section>
          )}

          <SlowMovers businessId={businessId} />

          {report.lossItems.length > 0 && (
            <section className="rounded-2xl border border-red-300 bg-white p-4">
              <h2 className="mb-1 text-lg font-semibold text-red-800">Sold for less than they cost</h2>
              {report.lossItems.map((i) => (
                <Row key={i.itemId} label={i.name} value={Math.abs(i.profit ?? 0)} minus />
              ))}
              <p className="mt-2 text-sm text-gray-600">Check the selling price or the cost price of these.</p>
            </section>
          )}
        </>
      )}
    </main>
  );
}