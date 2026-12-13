import { db, todayLagos } from './db';
import { customerBalances } from './debts';
import { formatNaira } from './money';
import type { Kobo, Uuid } from './types';

// Profit and loss, worked out on the phone from the ledger, so it works with no network.
// The rules match the profit_and_loss() function in the database:
//   net = sales - cost of goods - expenses - staff commission - lost stock - bad debts
// Owner drawings are shown separately and never reduce profit.

export type Period = 'today' | 'week' | 'month';

export const PERIOD_LABEL: Record<Period, string> = {
  today: 'today',
  week: 'this week',
  month: 'this month',
};

/** Start and end dates (YYYY-MM-DD, Lagos time). The week starts on Monday. */
export function periodRange(period: Period, today: string = todayLagos()): { from: string; to: string } {
  if (period === 'today') return { from: today, to: today };
  if (period === 'month') return { from: today.slice(0, 8) + '01', to: today };
  const d = new Date(`${today}T00:00:00Z`);
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - sinceMonday);
  return { from: d.toISOString().slice(0, 10), to: today };
}

export interface ItemRow {
  itemId: Uuid;
  name: string;
  quantity: number;
  revenue: Kobo;
  profit: Kobo | null;      // null when the cost price is unknown
}

export interface ProfitReport {
  from: string;
  to: string;
  sales: Kobo;
  costOfGoods: Kobo;
  grossProfit: Kobo;
  expenses: Kobo;                           // regular expenses, without commission
  expensesByCategory: [string, Kobo][];
  commission: Kobo;
  stockLoss: Kobo;
  badDebt: Kobo;
  netProfit: Kobo;
  drawings: Kobo;
  cashIn: Kobo;
  debtsCollected: Kobo;
  stillOwed: Kobo;                          // everything customers owe right now
  isEstimate: boolean;                      // some sold items have no cost price
  topItems: ItemRow[];
  lossItems: ItemRow[];                     // sold for less than they cost
}

const live = <T extends { deleted_at: string | null }>(rows: T[]): T[] =>
  rows.filter((r) => !r.deleted_at);

export async function profitAndLoss(businessId: Uuid, from: string, to: string): Promise<ProfitReport> {
  const lo = [businessId, from];
  const hi = [businessId, to];
  const [sales, expenses, movements, writeOffs, drawings, payments, balances] = await Promise.all([
    db.sales.where('[business_id+occurred_on]').between(lo, hi, true, true).toArray(),
    db.expenses.where('[business_id+occurred_on]').between(lo, hi, true, true).toArray(),
    db.stock_movements.where('[business_id+occurred_on]').between(lo, hi, true, true).toArray(),
    db.debt_write_offs.where('[business_id+occurred_on]').between(lo, hi, true, true).toArray(),
    db.owner_drawings.where('[business_id+occurred_on]').between(lo, hi, true, true).toArray(),
    db.payments.where('[business_id+occurred_on]').between(lo, hi, true, true).toArray(),
    customerBalances(businessId),
  ]);

  const periodSales = live(sales);
  const lines = live(await db.sale_lines.where('sale_id').anyOf(periodSales.map((s) => s.id)).toArray());

  // Sales, cost of goods, commission, and a per-item view.
  const salesTotal = periodSales.reduce((sum, s) => sum + s.total_kobo, 0);
  let costOfGoods = 0;
  let commission = 0;
  let isEstimate = false;
  const perItem = new Map<Uuid, { qty: number; revenue: Kobo; cost: Kobo; costKnown: boolean }>();
  for (const l of lines) {
    commission += l.commission_kobo;
    const cost = l.unit_cost_kobo === null ? 0 : Math.round(l.quantity * l.unit_cost_kobo);
    if (l.unit_cost_kobo === null) isEstimate = true;
    costOfGoods += cost;
    const row = perItem.get(l.item_id) ?? { qty: 0, revenue: 0, cost: 0, costKnown: true };
    row.qty += l.quantity;
    row.revenue += l.line_total_kobo;
    row.cost += cost;
    if (l.unit_cost_kobo === null) row.costKnown = false;
    perItem.set(l.item_id, row);
  }

  // Regular expenses, grouped by what they were for.
  const byCategory = new Map<string, Kobo>();
  for (const e of live(expenses)) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount_kobo);
  const expensesByCategory = [...byCategory.entries()]
    .filter(([, amount]) => amount !== 0)
    .sort((a, b) => b[1] - a[1]);
  const expensesTotal = expensesByCategory.reduce((sum, [, amount]) => sum + amount, 0);

  // Lost stock (expired, damaged, stolen), valued at what it cost.
  const stockLoss = live(movements)
    .filter((m) => m.reason === 'write_off')
    .reduce((sum, m) => sum - Math.round(m.change_qty * (m.unit_cost_kobo ?? 0)), 0);

  const badDebt = live(writeOffs).reduce((sum, w) => sum + w.amount_kobo, 0);
  const drawingsTotal = live(drawings).reduce((sum, d) => sum + d.amount_kobo, 0);

  // Cash view: money received, and how much of it was old debts being paid.
  const periodPayments = live(payments);
  const saleIds = [...new Set(periodPayments.map((p) => p.sale_id).filter((id): id is string => !!id))];
  const linkedSales = new Map(
    (await db.sales.bulkGet(saleIds)).flatMap((s) => (s ? [[s.id, s] as const] : [])),
  );
  let cashIn = 0;
  let debtsCollected = 0;
  for (const p of periodPayments) {
    cashIn += p.amount_kobo;
    const sale = p.sale_id ? linkedSales.get(p.sale_id) : undefined;
    if (!p.sale_id || !sale || sale.occurred_on < p.occurred_on) debtsCollected += p.amount_kobo;
  }

  let stillOwed = 0;
  for (const b of balances.values()) if (b > 0) stillOwed += b;

  // Best sellers and items sold below cost.
  const items = await db.items.bulkGet([...perItem.keys()]);
  const names = new Map(items.flatMap((i) => (i ? [[i.id, i.name] as const] : [])));
  const rows: ItemRow[] = [...perItem.entries()].map(([itemId, r]) => ({
    itemId,
    name: names.get(itemId) ?? 'Item',
    quantity: Math.round(r.qty * 1000) / 1000,
    revenue: r.revenue,
    profit: r.costKnown ? r.revenue - r.cost : null,
  }));
  const topItems = rows
    .filter((r) => r.profit !== null && r.profit > 0)
    .sort((a, b) => (b.profit as number) - (a.profit as number))
    .slice(0, 5);
  const lossItems = rows.filter((r) => r.profit !== null && r.profit < 0);

  const grossProfit = salesTotal - costOfGoods;
  return {
    from, to,
    sales: salesTotal,
    costOfGoods,
    grossProfit,
    expenses: expensesTotal,
    expensesByCategory,
    commission,
    stockLoss,
    badDebt,
    netProfit: grossProfit - expensesTotal - commission - stockLoss - badDebt,
    drawings: drawingsTotal,
    cashIn,
    debtsCollected,
    stillOwed,
    isEstimate,
    topItems,
    lossItems,
  };
}

// ---------------------------------------------------------------------------
// The one-line verdict, in plain words
// ---------------------------------------------------------------------------

export interface Verdict {
  headline: string;
  reason: string;
  tone: 'good' | 'bad' | 'neutral';
}

export function verdictFor(r: ProfitReport, period: Period): Verdict {
  const when = PERIOD_LABEL[period];
  const nothing = r.sales === 0 && r.expenses === 0 && r.badDebt === 0 && r.stockLoss === 0;
  if (nothing) {
    return { headline: `No sales or expenses recorded ${when}`, reason: 'Record a sale or an expense and it will show here.', tone: 'neutral' };
  }

  const estimate = r.isEstimate ? ' Some items have no cost price, so this is only an estimate.' : '';
  const costs = r.expenses + r.commission;

  if (r.netProfit > 0) {
    return {
      headline: `You made ${formatNaira(r.netProfit)} profit ${when}${r.isEstimate ? ' (estimated)' : ''}`,
      reason: `You sold ${formatNaira(r.sales)}. After the cost of goods and your expenses, ${formatNaira(r.netProfit)} is left.${estimate}`,
      tone: 'good',
    };
  }
  if (r.netProfit < 0) {
    let why: string;
    if (costs > r.grossProfit && r.grossProfit >= 0) {
      why = 'Your expenses were more than what your sales earned over the cost of goods.';
    } else if (r.grossProfit < 0) {
      why = 'You sold some things for less than they cost you.';
    } else if (r.badDebt + r.stockLoss > 0) {
      why = 'Debts you gave up on and lost stock took your profit.';
    } else {
      why = 'Your sales did not cover your costs.';
    }
    return {
      headline: `You lost ${formatNaira(-r.netProfit)} ${when}${r.isEstimate ? ' (estimated)' : ''}`,
      reason: `${why}${estimate}`,
      tone: 'bad',
    };
  }
  return { headline: `You broke even ${when}`, reason: `Your sales covered your costs, with nothing left over.${estimate}`, tone: 'neutral' };
}