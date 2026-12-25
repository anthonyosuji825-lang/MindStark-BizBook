import { useState } from 'react';
import { collectReport } from '../lib/exports/collect';
import { deliver } from '../lib/exports/deliver';
import Icon from '../components/Icon';
import WhatsAppIcon from '../components/WhatsAppIcon';
import { Tile } from '../components/ItemCards';
import ExportSheet, { ExportButton } from '../components/ExportSheet';
import PageHeader from '../components/PageHeader';
import { db, todayLagos } from '../db/db';
import { formatNaira } from '../db/money';
import { profitAndLoss, type ProfitReport } from '../db/reports';
import { cancelledLines, whatsappShareLink } from '../db/summary';
import { cancelledBetween, type CancelledSummary } from '../db/archive';
import CancelledSales from '../components/CancelledSales';
import OccurrencesSummary from '../components/OccurrencesSummary';
import { occurrenceTotalLines, occurrencesBetween } from '../db/occurrences';
import type { Occurrence } from '../db/types';
import { CARD, EYEBROW, MUTED, PRIMARY } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

const GOOD = 'text-[#14653A] dark:text-[#8FD6AC]';
const BAD = 'text-[#A12A1D] dark:text-[#FFB4A8]';
const RULE = 'border-[#E4DFCF] dark:border-[#2A3A30]';

const pad = (n: number) => String(n).padStart(2, '0');
const monthName = (y: number, m: number) => new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-NG', { month: 'long', timeZone: 'UTC' });
const monthRange = (y: number, m: number) => ({ from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}` });
const signed = (kobo: number) => `${kobo < 0 ? '−' : ''}${formatNaira(Math.abs(kobo))}`;
const tone = (kobo: number) => (kobo > 0 ? GOOD : kobo < 0 ? BAD : '');
const idle = (r: ProfitReport) => r.sales === 0 && r.expenses === 0 && r.stockLoss === 0 && r.badDebt === 0;

/** The first day anything was recorded, so we know which years to show. */
async function firstDay(businessId: string, today: string): Promise<string> {
  const lo = [businessId, ''], hi = [businessId, '\uffff'];
  const [s, e] = await Promise.all([
    db.sales.where('[business_id+occurred_on]').between(lo, hi).first(),
    db.expenses.where('[business_id+occurred_on]').between(lo, hi).first(),
  ]);
  return [s?.occurred_on, e?.occurred_on, today].filter((d): d is string => !!d).sort()[0];
}

function monthText(name: string, y: number, m: number, r: ProfitReport, c: CancelledSummary, happened: Occurrence[], range: { from: string; to: string }): string {
  const lines = [
    `Monthly summary: ${name} (${monthName(y, m)} ${y})`,
    `Sold: ${formatNaira(r.sales)}`,
    `Money received: ${formatNaira(r.cashIn)}`,
    `Expenses: ${formatNaira(r.expenses + r.commission)}`,
    `${r.netProfit >= 0 ? 'Profit' : 'Loss'}: ${formatNaira(Math.abs(r.netProfit))}${r.isEstimate ? ' (estimated)' : ''}`,
    ...cancelledLines(c),
    ...occurrenceTotalLines(happened, range.from, range.to),
    '', 'Sent with BizBook',
  ];
  return lines.join('\n');
}

function Folder({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26" fill={open ? 'currentColor' : 'none'} fillOpacity={open ? 0.14 : 0}
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7a2 2 0 012-2h4l2 2.2h8a2 2 0 012 2V17a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
    </svg>
  );
}

function YearFolder({ businessId, year, months, defaultOpen, onPick }: {
  businessId: string; year: number; months: number[]; defaultOpen: boolean; onPick: (m: number) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const total = useLive<ProfitReport | null>(() => profitAndLoss(businessId, `${year}-01-01`, `${year}-12-31`), null, [businessId, year]);
  const list = useLive<ProfitReport[]>(
    () => (open ? Promise.all(months.map((m) => { const r = monthRange(year, m); return profitAndLoss(businessId, r.from, r.to); })) : Promise.resolve([])),
    [], [businessId, year, open, months.join()],
  );
  const best = Math.max(1, ...list.map((r) => r.sales));
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  async function exportYear() {
    setState('busy');
    try {
      const business = await db.businesses.get(businessId);
      if (!business) throw new Error('missing');
      const to = `${year}-12-31` < todayLagos() ? `${year}-12-31` : todayLagos();
      const data = await collectReport(business, `${year}-01-01`, to, { summary: true });
      const { buildReportPdf } = await import('../lib/exports/pdf');
      await deliver(await buildReportPdf(data));
      setState('done');
    } catch {
      setState('error');
    }
  }

  return (
    <section className={`${CARD} overflow-hidden`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex min-h-[76px] w-full items-center gap-3.5 p-4 text-left transition active:bg-[#F6F3EA] dark:active:bg-[#1D2A22]">
        <span className="text-[#8A5A00] dark:text-[#FFD27A]"><Folder open={open} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[22px] font-extrabold leading-none tracking-tight">{year}</span>
          <span className={`mt-1.5 block truncate text-[13px] ${MUTED}`}>
            {total ? <>Sold {formatNaira(total.sales)} · <span className={`font-bold ${tone(total.netProfit)}`}>{total.netProfit < 0 ? 'Loss' : 'Profit'} {formatNaira(Math.abs(total.netProfit))}</span></> : 'Adding up…'}
          </span>
        </span>
        <span className={`${MUTED} transition-transform ${open ? 'rotate-90' : ''}`}><Icon name="chevron" size={20} /></span>
      </button>

      {open && (
        <ul className={`border-t ${RULE}`}>
          {months.map((m, i) => {
            const r = list[i];
            if (!r) return <li key={m} className={`h-[68px] animate-pulse border-t first:border-t-0 ${RULE}`} />;
            const none = idle(r);
            return (
              <li key={m} className={`border-t first:border-t-0 ${RULE}`}>
                <button type="button" disabled={none} onClick={() => onPick(m)}
                  className="flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-left transition enabled:active:bg-[#F6F3EA] dark:enabled:active:bg-[#1D2A22]">
                  <span className="min-w-0 flex-1">
                    <span className={`flex items-baseline justify-between gap-3 ${none ? MUTED : ''}`}>
                      <span className="font-bold">{monthName(year, m)}</span>
                      {none ? <span className="text-[13px]">No activity</span>
                        : <span className={`font-extrabold tabular-nums ${tone(r.netProfit)}`}>{signed(r.netProfit)}</span>}
                    </span>
                    {!none && (
                      <>
                        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#1D2A22]/[0.07] dark:bg-white/10">
                          <span className="block h-full rounded-full bg-[#14653A] dark:bg-[#8FD6AC]" style={{ width: `${Math.max(3, (r.sales / best) * 100)}%` }} />
                        </span>
                        <span className={`mt-1.5 block text-[12.5px] ${MUTED}`}>Sold {formatNaira(r.sales)}</span>
                      </>
                    )}
                  </span>
                  {!none && <span className={MUTED}><Icon name="chevron" size={18} /></span>}
                </button>
              </li>
            );
          })}
          <li className={`border-t ${RULE} p-3`}>
            <button type="button" disabled={state === 'busy'} onClick={() => void exportYear()}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[14px] border border-[#E4DFCF] bg-[#FFFDF8] font-bold text-[#14653A] transition active:scale-[0.98] disabled:opacity-60 dark:border-[#2A3A30] dark:bg-[#18221C] dark:text-[#8FD6AC]">
              <Icon name="download" size={18} />
              {state === 'busy' ? 'Preparing…' : state === 'done' ? `${year} summary ready ✓` : `Download ${year} summary (PDF)`}
            </button>
            {state === 'error' && <p role="alert" className="mt-2 text-center text-[13px] font-semibold text-[#A12A1D] dark:text-[#FFB4A8]">Could not make the summary. Please try again.</p>}
          </li>
        </ul>
      )}
    </section>
  );
}

function Line({ label, value, minus = false, bold = false }: { label: string; value: number; minus?: boolean; bold?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1.5 ${bold ? 'font-extrabold' : ''}`}>
      <span className={bold ? '' : MUTED}>{label}</span>
      <span className="font-semibold tabular-nums">{minus && value > 0 ? '−' : ''}{formatNaira(value)}</span>
    </div>
  );
}

function MonthDetail({ businessId, businessName, year, month, onBack }: {
  businessId: string; businessName: string; year: number; month: number; onBack: () => void;
}) {
  const [exporting, setExporting] = useState(false);
  const a = monthRange(year, month);
  const data = useLive<{ r: ProfitReport; before: ProfitReport; cancelled: CancelledSummary; happened: Occurrence[] } | null>(async () => {
    const py = month === 1 ? year - 1 : year, pm = month === 1 ? 12 : month - 1;
    const b = monthRange(py, pm);
    const [r, before, cancelled, happened] = await Promise.all([profitAndLoss(businessId, a.from, a.to), profitAndLoss(businessId, b.from, b.to), cancelledBetween(businessId, a.from, a.to), occurrencesBetween(businessId, a.from, a.to)]);
    return { r, before, cancelled, happened };
  }, null, [businessId, year, month]);

  const prevLabel = month === 1 ? `December ${year - 1}` : monthName(year, month - 1);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title={`${monthName(year, month)} ${year}`} onBack={onBack} action={<ExportButton onClick={() => setExporting(true)} />} />
      {!data ? <div className={`${CARD} h-56 animate-pulse`} /> : (() => {
        const { r, before, cancelled, happened } = data;
        const diff = r.netProfit - before.netProfit;
        const compare = idle(before) ? null : diff === 0 ? `The same as ${prevLabel}.`
          : `${formatNaira(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${prevLabel}.`;
        return (
          <>
            <section className={`${CARD} p-5 shadow-[0_1px_2px_rgba(29,42,34,0.06),0_16px_32px_-16px_rgba(29,42,34,0.3)]`}>
              <p className={EYEBROW}>{r.netProfit < 0 ? 'Loss' : 'Profit'} in {monthName(year, month)}</p>
              <p className={`mt-1.5 text-[42px] font-extrabold leading-none tracking-tight tabular-nums ${tone(r.netProfit)}`}>{signed(r.netProfit)}</p>
              {compare && <p className={`mt-3 text-[14px] font-semibold ${diff > 0 ? GOOD : diff < 0 ? BAD : MUTED}`}>{diff > 0 ? '▲' : diff < 0 ? '▼' : ''} {compare}</p>}
              {r.isEstimate && <p className="mt-3 text-[13px] text-[#8A5A00] dark:text-[#FFD27A]">Estimate. Some items have no cost price.</p>}
            </section>

            <section className={`${CARD} p-4`}>
              <h2 className={`mb-2 ${EYEBROW}`}>The statement</h2>
              <Line label="You sold" value={r.sales} />
              <Line label="Cost of goods" value={r.costOfGoods} minus />
              <div className={`my-1 border-t ${RULE}`} />
              <Line label="Profit on goods" value={r.grossProfit} bold />
              {r.expensesByCategory.map(([c, a]) => <Line key={c} label={c} value={a} minus />)}
              {r.commission > 0 && <Line label="Staff commission" value={r.commission} minus />}
              {r.stockLoss > 0 && <Line label="Lost or expired stock" value={r.stockLoss} minus />}
              {r.badDebt > 0 && <Line label="Debts you gave up on" value={r.badDebt} minus />}
              <div className={`mb-2 mt-2 h-[5px] border-y ${RULE}`} />
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-extrabold">{r.netProfit >= 0 ? 'Profit' : 'Loss'}</span>
                <span className={`text-[22px] font-extrabold tabular-nums ${tone(r.netProfit)}`}>{signed(r.netProfit)}</span>
              </div>
            </section>

            <section className={`${CARD} p-4`}>
              <h2 className={`mb-3 ${EYEBROW}`}>Money in your hand</h2>
              <div className="grid grid-cols-2 gap-2.5">
                {([['Received', r.cashIn], ['Old debts paid', r.debtsCollected]] as const).map(([k, v]) => (
                  <div key={k} className="rounded-[14px] bg-[#F6F3EA] p-3 dark:bg-[#141D17]">
                    <p className={`text-[12px] font-semibold ${MUTED}`}>{k}</p>
                    <p className="mt-1 truncate text-[19px] font-extrabold tabular-nums">{formatNaira(v)}</p>
                  </div>
                ))}
              </div>
              {r.drawings > 0 && <p className={`mt-3 text-[13px] ${MUTED}`}>You took {formatNaira(r.drawings)} for yourself. It is not counted against profit.</p>}
            </section>

            {r.topItems.length > 0 && (
              <section className={`${CARD} p-4`}>
                <h2 className={`mb-3 ${EYEBROW}`}>Best earners</h2>
                <ol className="flex flex-col gap-3.5">
                  {r.topItems.slice(0, 5).map((i) => (
                    <li key={i.itemId} className="flex items-center gap-3">
                      <Tile name={i.name} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{i.name}</span>
                        <span className={`text-[13px] ${MUTED}`}>{i.quantity} sold</span>
                      </span>
                      <span className="font-extrabold tabular-nums">{formatNaira(i.profit ?? i.revenue)}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <CancelledSales data={cancelled} today={todayLagos()} />
            <OccurrencesSummary rows={happened} title="Occurrences" month={{ from: a.from, to: a.to }} />

            <a href={whatsappShareLink(monthText(businessName, year, month, r, cancelled, happened, a))} target="_blank" rel="noopener noreferrer" className={PRIMARY}>
              <WhatsAppIcon size={20} />Send on WhatsApp
            </a>
          </>
        );
      })()}
      {exporting && <ExportSheet businessId={businessId} initial={monthRange(year, month)} onClose={() => setExporting(false)} />}
    </main>
  );
}

export default function SummaryHistoryScreen({ businessId, businessName, onBack }: { businessId: string; businessName: string; onBack: () => void }) {
  const today = todayLagos();
  const thisYear = Number(today.slice(0, 4)), thisMonth = Number(today.slice(5, 7));
  const first = useLive<string | null>(() => firstDay(businessId, today), null, [businessId, today]);
  const [sel, setSel] = useState<{ y: number; m: number } | null>(null);

  if (sel) return <MonthDetail businessId={businessId} businessName={businessName} year={sel.y} month={sel.m} onBack={() => setSel(null)} />;

  const firstYear = first ? Number(first.slice(0, 4)) : thisYear;
  const firstMonth = first ? Number(first.slice(5, 7)) : 1;
  const years = Array.from({ length: thisYear - firstYear + 1 }, (_, i) => thisYear - i);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Summary history" onBack={onBack} />
      <p className={MUTED}>Every month you have used BizBook, kept in a folder for each year.</p>
      {!first ? <div className={`${CARD} h-24 animate-pulse`} /> : years.map((y) => {
        const last = y === thisYear ? thisMonth : 12;
        const start = y === firstYear ? firstMonth : 1;
        const months = Array.from({ length: last - start + 1 }, (_, i) => last - i);
        return <YearFolder key={y} businessId={businessId} year={y} months={months} defaultOpen={y === thisYear} onPick={(m) => setSel({ y, m })} />;
      })}
    </main>
  );
}
