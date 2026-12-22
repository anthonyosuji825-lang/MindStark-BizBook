import { db } from '../../db/db';
import { customerBalances } from '../../db/debts';
import { profitAndLoss, type ProfitReport } from '../../db/reports';
import { cancelledBetween } from '../../db/archive';
import type { Business, Kobo } from '../../db/types';

export interface SaleRow {
  date: string; time: string; customer: string; items: string;
  status: 'Paid' | 'Part paid' | 'Owing' | 'Cancelled';
  total: Kobo; paid: Kobo; by: string;
}
export interface CancelledRow { soldOn: string; cancelledOn: string; customer: string; items: string; total: Kobo; reason: string; by: string; restored: boolean }
export interface ExpenseRow { date: string; category: string; amount: Kobo; method: string; note: string; by: string }
export interface StockRow { name: string; unit: string; price: Kobo; cost: Kobo | null; onHand: number; value: Kobo | null; status: string }

export interface ReportData {
  business: Business; from: string; to: string; generatedAt: Date;
  profit: ProfitReport;
  sales: SaleRow[]; salesCount: number; cancelledCount: number; averageSale: Kobo;
  expenses: ExpenseRow[];
  cancelled: CancelledRow[]; cancelledAmount: Kobo;
  byMethod: { cash: Kobo; transfer: Kobo; pos: Kobo };
  series: { label: string; value: Kobo }[]; seriesUnit: 'day' | 'week' | 'month';
  owing: { name: string; amount: Kobo }[];
  stock: StockRow[]; stockValue: Kobo | null;
  logoPng: string | null;
  /** Set for the yearly summary: monthly chart, a month-by-month table, and no list of every sale. */
  summary: boolean;
  months: { label: string; sales: Kobo; netProfit: Kobo }[];
}

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** The shop logo as a PNG, which the PDF can always draw. */
async function logoAsPng(logo: string | null | undefined): Promise<string | null> {
  if (!logo) return null;
  try {
    const bitmap = await createImageBitmap(await (await fetch(logo)).blob());
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export async function collectReport(business: Business, from: string, to: string, opts: { summary?: boolean } = {}): Promise<ReportData> {
  const id = business.id;
  const inRange = (r: { occurred_on: string; deleted_at: string | null }) => r.occurred_on >= from && r.occurred_on <= to && !r.deleted_at;
  const [profit, allSales, allLines, items, customers, members, expenseRows, payments, moves, balances] = await Promise.all([
    profitAndLoss(id, from, to),
    db.sales.where('business_id').equals(id).toArray(),
    db.sale_lines.filter((l) => l.business_id === id).toArray(),
    db.items.where('business_id').equals(id).toArray(),
    db.customers.where('business_id').equals(id).toArray(),
    db.members.where('business_id').equals(id).toArray(),
    db.expenses.where('business_id').equals(id).toArray(),
    db.payments.where('business_id').equals(id).toArray(),
    db.stock_movements.where('business_id').equals(id).toArray(),
    customerBalances(id),
  ]);
  const who = new Map(members.map((m) => [m.user_id, m.display_name || 'Team member']));
  const by = (row: object) => who.get((row as { created_by?: string }).created_by ?? '') ?? '';
  const itemName = new Map(items.map((i) => [i.id, i.name]));
  const customerName = new Map(customers.map((c) => [c.id, c.name]));

  // Sales: cancelled ones stay in the list, marked, and are left out of the totals.
  const periodSales = allSales.filter(inRange);
  const undone = new Set(periodSales.filter((s) => s.reverses_id).map((s) => s.reverses_id));
  const real = periodSales.filter((s) => !s.reverses_id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const paidBySale = new Map<string, Kobo>();
  for (const p of payments) if (p.sale_id && !p.deleted_at) paidBySale.set(p.sale_id, (paidBySale.get(p.sale_id) ?? 0) + p.amount_kobo);
  const sales: SaleRow[] = real.map((s) => {
    const own = allLines.filter((l) => l.sale_id === s.id);
    const paid = paidBySale.get(s.id) ?? 0;
    return {
      date: s.occurred_on,
      time: new Date(s.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' }),
      customer: s.customer_id ? customerName.get(s.customer_id) ?? '' : '',
      items: own.map((l) => `${l.quantity} × ${itemName.get(l.item_id) ?? 'Item'}`).join('; '),
      status: undone.has(s.id) ? 'Cancelled' : paid >= s.total_kobo ? 'Paid' : paid > 0 ? 'Part paid' : 'Owing',
      total: s.total_kobo, paid, by: by(s),
    };
  });
  const counted = sales.filter((s) => s.status !== 'Cancelled');

  // Sales over time: by day for short periods, then by week, then by month.
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const seriesUnit = opts.summary ? 'month' : days <= 45 ? 'day' : days <= 400 ? 'week' : 'month';
  const bucket = (day: string) => {
    if (seriesUnit === 'day') return day;
    if (seriesUnit === 'month') return day.slice(0, 7);
    const d = new Date(`${day}T00:00:00Z`);
    return addDays(day, -((d.getUTCDay() + 6) % 7));
  };
  const totals = new Map<string, Kobo>();
  if (seriesUnit === 'day') for (let i = 0; i < days; i++) totals.set(addDays(from, i), 0);
  if (opts.summary) {
    for (let t = new Date(`${from.slice(0, 7)}-01T00:00:00Z`); t.toISOString().slice(0, 10) <= to; t.setUTCMonth(t.getUTCMonth() + 1)) totals.set(t.toISOString().slice(0, 7), 0);
  }
  for (const s of periodSales) totals.set(bucket(s.occurred_on), (totals.get(bucket(s.occurred_on)) ?? 0) + s.total_kobo);
  const series = [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([label, value]) => ({ label, value }));

  const expenseUndone = new Set(expenseRows.filter(inRange).filter((e) => e.reverses_id).map((e) => e.reverses_id));
  const expenses: ExpenseRow[] = expenseRows.filter(inRange).filter((e) => !e.reverses_id && !expenseUndone.has(e.id))
    .sort((a, b) => a.occurred_on.localeCompare(b.occurred_on))
    .map((e) => ({ date: e.occurred_on, category: e.category, amount: e.amount_kobo, method: e.method ?? '', note: e.note ?? '', by: by(e) }));

  const byMethod = { cash: 0, transfer: 0, pos: 0 };
  for (const p of payments.filter(inRange)) byMethod[p.method] += p.amount_kobo;

  const owing = [...balances.entries()].filter(([, v]) => v > 0).sort(([, a], [, b]) => b - a).slice(0, 10)
    .map(([cid, amount]) => ({ name: customerName.get(cid) ?? 'Customer', amount }));

  const onHand = new Map<string, number>();
  for (const m of moves) if (!m.deleted_at) onHand.set(m.item_id, (onHand.get(m.item_id) ?? 0) + m.change_qty);
  const stock: StockRow[] = items.filter((i) => !i.deleted_at).sort((a, b) => a.name.localeCompare(b.name)).map((i) => {
    const qty = i.tracks_stock ? Math.round((onHand.get(i.id) ?? 0) * 1000) / 1000 : 0;
    const status = !i.tracks_stock ? 'Service' : qty <= 0 ? 'Out of stock' : i.reorder_level !== null && qty <= i.reorder_level ? 'Low' : 'In stock';
    return { name: i.name, unit: i.base_unit, price: i.sell_price_kobo, cost: i.cost_price_kobo, onHand: qty,
      value: i.tracks_stock && i.cost_price_kobo !== null ? Math.round(Math.max(0, qty) * i.cost_price_kobo) : null, status };
  });
  const months: ReportData['months'] = [];
  if (opts.summary) {
    for (const [label] of [...totals.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const [y, m] = label.split('-').map(Number);
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const r = await profitAndLoss(id, `${label}-01`, `${label}-${String(last).padStart(2, '0')}`);
      months.push({ label, sales: r.sales, netProfit: r.netProfit });
    }
  }

  const archive = await cancelledBetween(id, from, to);
  const cancelled: CancelledRow[] = archive.rows.map((r) => ({
    soldOn: r.soldOn, cancelledOn: r.cancelledOn, customer: r.customer, items: r.what, total: r.sale.total_kobo,
    reason: r.reason ?? 'No reason recorded', by: r.cancelledBy, restored: !!r.restoredAs,
  })).sort((a, b) => a.cancelledOn.localeCompare(b.cancelledOn));

  const valued = stock.filter((s) => s.value !== null);

  return {
    business, from, to, generatedAt: new Date(), profit, sales, salesCount: counted.length,
    cancelledCount: sales.length - counted.length,
    averageSale: counted.length ? Math.round(counted.reduce((a, s) => a + s.total, 0) / counted.length) : 0,
    expenses, cancelled, cancelledAmount: archive.amount, byMethod, series, seriesUnit, owing, stock,
    stockValue: valued.length ? valued.reduce((a, s) => a + (s.value ?? 0), 0) : null,
    logoPng: await logoAsPng(business.logo),
    summary: !!opts.summary, months,
  };
}
