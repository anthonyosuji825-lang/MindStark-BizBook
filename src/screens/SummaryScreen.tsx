import CashCheck from '../components/CashCheck';
import { formatNaira } from '../db/money';
import { dailySummary, summaryText, whatsappShareLink, type DailySummary } from '../db/summary';
import { useLive } from '../lib/useBusinessData';

const TONE = {
  good: 'bg-green-100 text-green-900',
  bad: 'bg-red-100 text-red-900',
  neutral: 'bg-gray-100 text-gray-800',
} as const;

function Row({ label, value, bold = false }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-1 ${bold ? 'font-bold' : ''}`}>
      <span>{label}</span>
      <span>{formatNaira(value)}</span>
    </div>
  );
}

export default function SummaryScreen({
  businessId, businessName, onBack,
}: {
  businessId: string;
  businessName: string;
  onBack: () => void;
}) {
  const summary = useLive<DailySummary | null>(() => dailySummary(businessId), null, [businessId]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm lg:max-w-3xl lg:p-8 flex-col gap-4 p-5 pb-10">
      <header className="-mx-5 -mt-5 flex items-center justify-between gap-3 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <h1 className="text-2xl font-bold">Today's summary</h1>
        <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-[#7FB595] px-3">
          Back
        </button>
      </header>

      {!summary ? (
        <p className="text-gray-600">Working it out…</p>
      ) : (
        <>
          <p className="text-gray-600">{summary.date}</p>

          <section className={`rounded-xl p-4 ${TONE[summary.verdict.tone]}`}>
            <p className="text-2xl font-bold">{summary.verdict.headline}</p>
          </section>

          <section className="rounded-2xl border border-[#D5DED3] bg-white p-4">
            <Row label="Sold today" value={summary.report.sales} />
            <Row label="Money received" value={summary.report.cashIn} />
            <Row label="New debts (sold, not paid)" value={summary.newDebts} />
            <Row label="Old debts collected" value={summary.report.debtsCollected} />
            <div className="my-2 border-t border-gray-200" />
            <Row
              label={summary.report.netProfit >= 0 ? 'Profit today' : 'Loss today'}
              value={Math.abs(summary.report.netProfit)}
              bold
            />
            {summary.report.isEstimate && (
              <p className="mt-2 text-sm text-amber-800">Estimated. Some items have no cost price.</p>
            )}
          </section>

          <section className="rounded-2xl border border-[#D5DED3] bg-white p-4">
            <h2 className="mb-2 text-lg font-semibold">Running low</h2>
            {summary.lowStock.length === 0 ? (
              <p className="text-gray-600">Nothing is running low.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {summary.lowStock.map((i) => (
                  <li key={i.itemId} className="flex justify-between">
                    <span>{i.name}</span>
                    <span className="font-semibold text-red-700">{i.onHand} {i.unit} left</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <CashCheck businessId={businessId} date={summary.date} />

          <a
            href={whatsappShareLink(summaryText(businessName, summary))}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-2xl bg-[#14653A] p-4 text-center text-lg font-semibold text-white"
          >
            Send this summary on WhatsApp
          </a>
        </>
      )}
    </main>
  );
}