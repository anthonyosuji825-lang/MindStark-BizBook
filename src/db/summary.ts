import { db, todayLagos } from './db';
import { stockOnHand } from './actions';
import { formatNaira } from './money';
import { periodRange, profitAndLoss, verdictFor, type ProfitReport, type Verdict } from './reports';
import { cancelledBetween, type CancelledSummary } from './archive';
import { clockTime, openingOn } from './attendance';
import { cashLine, countsOn, latestCount, type CountView } from './cashCount';
import { occurrenceLines, occurrencesBetween } from './occurrences';
import type { Kobo, Member, Occurrence, Uuid } from './types';

export interface LowStockItem {
  itemId: Uuid;
  name: string;
  unit: string;
  onHand: number;
  reorderLevel: number;
}

/** Items at or below the warning level the owner set. Lowest stock first. */
export async function lowStockItems(businessId: Uuid): Promise<LowStockItem[]> {
  const [items, stock] = await Promise.all([
    db.items.where('business_id').equals(businessId).toArray(),
    stockOnHand(businessId),
  ]);
  return items
    .filter((i) => !i.deleted_at && i.tracks_stock && i.reorder_level !== null)
    .map((i) => ({
      itemId: i.id,
      name: i.name,
      unit: i.base_unit,
      onHand: stock.get(i.id) ?? 0,
      reorderLevel: i.reorder_level as number,
    }))
    .filter((i) => i.onHand <= i.reorderLevel)
    .sort((a, b) => a.onHand - b.onHand);
}

export interface DailySummary {
  date: string;
  report: ProfitReport;
  verdict: Verdict;
  salesCount: number;        // sales made today that were not cancelled
  newDebts: Kobo;            // sold today and not yet paid
  lowStock: LowStockItem[];
  cancelled: CancelledSummary;
  opened: { at: string; name: string } | null;  // the first clock-in of the day
  cash: CountView | null;     // the last cash count of the day, if anyone counted
  occurrences: Occurrence[];  // power cuts, faults and the like that were going on today
}

export async function dailySummary(businessId: Uuid, me: Pick<Member, 'role' | 'user_id'> = { role: 'owner', user_id: '' }): Promise<DailySummary> {
  const date = todayLagos();
  const { from, to } = periodRange('today', date);
  const report = await profitAndLoss(businessId, from, to);

  const sales = (
    await db.sales.where('[business_id+occurred_on]').between([businessId, date], [businessId, date], true, true).toArray()
  ).filter((s) => !s.deleted_at);
  const paidOnThese = sales.length
    ? (await db.payments.where('sale_id').anyOf(sales.map((s) => s.id)).toArray())
        .filter((p) => !p.deleted_at)
        .reduce((sum, p) => sum + p.amount_kobo, 0)
    : 0;
  const undone = new Set(sales.filter((x) => x.reverses_id).map((x) => x.reverses_id));
  const salesCount = sales.filter((x) => !x.reverses_id && !undone.has(x.id)).length;
  const soldTotal = sales.reduce((sum, s) => sum + s.total_kobo, 0);

  return {
    date,
    report,
    verdict: verdictFor(report, 'today'),
    salesCount,
    newDebts: Math.max(0, soldTotal - paidOnThese),
    lowStock: await lowStockItems(businessId),
    cancelled: await cancelledBetween(businessId, date, date),
    opened: await openingOn(businessId, date),
    cash: latestCount(await countsOn(businessId, date, me)) ?? null,
    occurrences: await occurrencesBetween(businessId, date, date),
  };
}

/** Lines for the WhatsApp text: how many sales were cancelled, and why. */
export function cancelledLines(c: CancelledSummary): string[] {
  if (c.count === 0) return [];
  return [
    '',
    `Cancelled sales: ${c.count} (${formatNaira(c.amount)})`,
    ...c.rows.slice(0, 10).map((r) => `- ${r.what}${r.customer ? `, ${r.customer}` : ''}, ${formatNaira(r.sale.total_kobo)}: ${r.reason ?? 'No reason recorded'}${r.restoredAs ? ' (restored)' : ''}`),
    ...(c.rows.length > 10 ? [`...and ${c.rows.length - 10} more`] : []),
  ];
}

/** Plain text the owner can send to themselves or a partner on WhatsApp. */
export function summaryText(businessName: string, s: DailySummary, showProfit = true): string {
  const r = s.report;
  const profitLine =
    r.netProfit >= 0
      ? `Profit today: ${formatNaira(r.netProfit)}${r.isEstimate ? ' (estimated)' : ''}`
      : `Loss today: ${formatNaira(-r.netProfit)}${r.isEstimate ? ' (estimated)' : ''}`;
  const lines = [
    `Daily summary: ${businessName} (${s.date})`,
    `Sold: ${formatNaira(r.sales)}`,
    `Money received: ${formatNaira(r.cashIn)}`,
    `New debts: ${formatNaira(s.newDebts)}`,
    `Old debts collected: ${formatNaira(r.debtsCollected)}`,
    ...(showProfit ? [profitLine] : []),
  ];
  if (s.lowStock.length > 0) {
    lines.push(`Running low: ${s.lowStock.map((i) => i.name).join(', ')}`);
  }
  if (s.opened) lines.push(`Opened: ${clockTime(s.opened.at)} (${s.opened.name})`);
  if (s.cash) lines.push(cashLine(s.cash, formatNaira));
  lines.push(...cancelledLines(s.cancelled));
  lines.push(...occurrenceLines(s.occurrences));
  lines.push('', 'Sent with BizBook');
  return lines.join('\n');
}

export function whatsappShareLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}