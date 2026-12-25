import { useVocab } from '../lib/vocabulary';
import { useState } from 'react';
import Icon from '../components/Icon';
import ExportSheet, { ExportButton } from '../components/ExportSheet';
import PageHeader from '../components/PageHeader';
import SaleSheet from '../components/SaleSheet';
import { Tile } from '../components/ItemCards';
import { db, todayLagos } from '../db/db';
import { formatNaira } from '../db/money';
import type { Sale } from '../db/types';
import { friendlyDate } from '../lib/friendlyDate';
import { CARD, EYEBROW, FIELD, MUTED } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

type Range = '7' | '30' | 'all' | 'custom';
const PAGE = 40;

const daysAgo = (today: string, n: number) => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

interface Row { sale: Sale; what: string; customer: string; cancelled: boolean; status: 'paid' | 'part' | 'owing' }

export default function SalesHistoryScreen({ businessId, canCancel, canExport = false, onBack }: { businessId: string; canCancel: boolean; canExport?: boolean; onBack: () => void }) {
  const vocab = useVocab();
  const [exporting, setExporting] = useState(false);
  const today = todayLagos();
  const [range, setRange] = useState<Range>('7');
  const [from, setFrom] = useState(daysAgo(today, 7));
  const [to, setTo] = useState(today);
  const [search, setSearch] = useState('');
  const [shownCount, setShownCount] = useState(PAGE);
  const [openSale, setOpenSale] = useState<Row | null>(null);

  const start = range === 'custom' ? from : range === 'all' ? '0000-01-01' : daysAgo(today, Number(range) - 1);
  const end = range === 'custom' ? to : today;

  const rows = useLive<Row[]>(async () => {
    const sales = await db.sales.where('[business_id+occurred_on]').between([businessId, start], [businessId, end], true, true).toArray();
    const live = sales.filter((s) => !s.deleted_at);
    const undone = new Set(live.filter((s) => s.reverses_id).map((s) => s.reverses_id));
    const real = live.filter((s) => !s.reverses_id).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const ids = new Set(real.map((s) => s.id));
    const lines = (await db.sale_lines.filter((l) => ids.has(l.sale_id)).toArray());
    const items = new Map((await db.items.where('business_id').equals(businessId).toArray()).map((i) => [i.id, i.name]));
    const customers = new Map((await db.customers.where('business_id').equals(businessId).toArray()).map((c) => [c.id, c.name]));
    const paid = new Map<string, number>();
    for (const p of await db.payments.filter((x) => !!x.sale_id && ids.has(x.sale_id) && !x.deleted_at).toArray()) {
      paid.set(p.sale_id as string, (paid.get(p.sale_id as string) ?? 0) + p.amount_kobo);
    }
    return real.map((sale) => {
      const own = lines.filter((l) => l.sale_id === sale.id);
      const first = own[0] ? items.get(own[0].item_id) ?? 'Item' : 'Sale';
      const got = paid.get(sale.id) ?? 0;
      return {
        sale,
        what: own[0] ? `${own[0].quantity} × ${first}${own.length > 1 ? ` +${own.length - 1} more` : ''}` : first,
        customer: sale.customer_id ? customers.get(sale.customer_id) ?? '' : '',
        cancelled: undone.has(sale.id),
        status: got >= sale.total_kobo ? 'paid' : got > 0 ? 'part' : 'owing',
      };
    });
  }, [], [businessId, start, end]);

  const q = search.trim().toLowerCase();
  const matches = rows.filter((r) => !q || `${r.what} ${r.customer} ${r.sale.total_kobo / 100}`.toLowerCase().includes(q));
  const visible = matches.slice(0, shownCount);
  const counted = matches.filter((r) => !r.cancelled);
  const total = counted.reduce((sum, r) => sum + r.sale.total_kobo, 0);

  const days: { day: string; rows: Row[] }[] = [];
  for (const r of visible) {
    const last = days[days.length - 1];
    if (last && last.day === r.sale.occurred_on) last.rows.push(r);
    else days.push({ day: r.sale.occurred_on, rows: [r] });
  }

  const tab = (key: Range, label: string) => (
    <button key={key} type="button" aria-pressed={range === key} onClick={() => { setRange(key); setShownCount(PAGE); }}
      className={`min-h-10 rounded-[11px] text-[14.5px] transition ${range === key
        ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
        : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`}>{label}</button>
  );

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title={vocab.history} onBack={onBack} action={canExport ? <ExportButton onClick={() => setExporting(true)} /> : undefined} />

      <label className={`${CARD} flex min-h-12 items-center gap-2.5 !rounded-[18px] px-3.5 ${MUTED}`}>
        <Icon name="search" size={18} />
        <input aria-label="Search sales" placeholder="Search item, customer or amount" value={search}
          onChange={(e) => { setSearch(e.target.value); setShownCount(PAGE); }}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-[#1D2A22] outline-none placeholder:text-[#6A6F62] dark:text-[#E6EFE9]" />
      </label>

      <div className="grid grid-cols-4 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
        {tab('7', '7 days')}{tab('30', '30 days')}{tab('all', 'All')}{tab('custom', 'Dates')}
      </div>

      {range === 'custom' && (
        <div className="grid grid-cols-2 gap-3">
          {([['From', from, setFrom], ['To', to, setTo]] as const).map(([label, value, set]) => (
            <label key={label} className={`flex flex-col gap-1.5 text-[13px] font-semibold ${MUTED}`}>{label}
              <input type="date" value={value} max={today} onChange={(e) => { set(e.target.value); setShownCount(PAGE); }} className={`${FIELD} !h-12 !text-base`} />
            </label>
          ))}
        </div>
      )}

      <section className={`${CARD} flex items-center justify-between p-4`}>
        <span>
          <span className={EYEBROW}>{counted.length} {counted.length === 1 ? 'sale' : 'sales'}</span>
          <span className="block text-[28px] font-extrabold leading-tight">{formatNaira(total)}</span>
        </span>
        {matches.length > counted.length && <span className={`text-[13px] ${MUTED}`}>{matches.length - counted.length} cancelled</span>}
      </section>

      {matches.length === 0 && <p className={`py-6 text-center ${MUTED}`}>{rows.length === 0 ? 'No sales in this period.' : 'No sales match your search.'}</p>}

      {days.map(({ day, rows: list }) => (
        <section key={day} className="flex flex-col gap-2">
          <h2 className={`flex items-baseline justify-between ${EYEBROW}`}>
            <span>{friendlyDate(day, today)}</span>
            <span>{formatNaira(list.filter((r) => !r.cancelled).reduce((s, r) => s + r.sale.total_kobo, 0))}</span>
          </h2>
          <ul className={`${CARD} overflow-hidden`}>
            {list.map((r) => (
              <li key={r.sale.id} className="border-t border-[#E4DFCF] first:border-t-0 dark:border-[#2A3A30]">
                <button type="button" onClick={() => setOpenSale(r)} className="flex min-h-[64px] w-full items-center gap-3 p-3 text-left transition active:bg-black/[0.03]">
                  <Tile name={r.what.replace(/^[\d.]+ × /, '') || 'S'} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{r.what}</span>
                    <span className={`flex items-center gap-1.5 text-[13px] ${MUTED}`}>
                      <span>{new Date(r.sale.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}</span>
                      {r.customer && <span className="truncate">· {r.customer}</span>}
                      {r.cancelled ? <span className="font-bold text-[#A12A1D] dark:text-[#FFB4A8]">· Cancelled</span>
                        : r.status !== 'paid' && <span className="shrink-0 whitespace-nowrap font-bold text-[#7A4B00] dark:text-[#FFD27A]">· {r.status === 'owing' ? 'Owing' : 'Part paid'}</span>}
                    </span>
                  </span>
                  <span className={`shrink-0 font-extrabold ${r.cancelled ? 'line-through opacity-60' : ''}`}>{formatNaira(r.sale.total_kobo)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {matches.length > shownCount && (
        <button type="button" onClick={() => setShownCount((n) => n + PAGE)}
          className="flex min-h-12 items-center justify-center rounded-2xl border border-[#B9C6B8] bg-[#FFFDF8] px-4 font-semibold text-[#1D2A22] dark:border-[#33453A] dark:bg-[#18221C] dark:text-[#E6EFE9]">
          Show {Math.min(PAGE, matches.length - shownCount)} more
        </button>
      )}

      {openSale && <SaleSheet canCancel={canCancel} sale={openSale.sale} cancelled={openSale.cancelled} onClose={() => setOpenSale(null)} />}
      {exporting && <ExportSheet businessId={businessId} onClose={() => setExporting(false)}
        initial={{ from: range === 'all' ? (rows[rows.length - 1]?.sale.occurred_on ?? today) : start, to: end }} />}
    </main>
  );
}
