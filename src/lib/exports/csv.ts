import type { ReportData } from './collect';

const naira = (kobo: number) => (kobo / 100).toFixed(2);

/** Quotes every text cell. Text that starts like a formula is defused so Excel cannot run it. */
function cell(v: string | number): string {
  if (typeof v === 'number') return String(v);
  const safe = /^[=+@\t\r-]/.test(v) ? `'${v}` : v;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** UTF-8 with a byte-order mark, so Excel shows names and the Naira sign correctly. */
function file(name: string, header: string[], rows: (string | number)[][]): File {
  const body = [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  return new File(['\ufeff' + body + '\r\n'], name, { type: 'text/csv;charset=utf-8' });
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'business';
export const fileBase = (d: ReportData) => `bizbook-${slug(d.business.name)}`;

export function salesCsv(d: ReportData): File {
  return file(`${fileBase(d)}-sales-${d.from}-to-${d.to}.csv`,
    ['Date', 'Time', 'Customer', 'Items', 'Status', 'Total (NGN)', 'Paid at sale (NGN)', 'Balance from sale (NGN)', 'Recorded by'],
    d.sales.map((s) => [s.date, s.time, s.customer, s.items, s.status, naira(s.total), naira(s.paid),
      naira(s.status === 'Cancelled' ? 0 : Math.max(0, s.total - s.paid)), s.by]));
}

export function expensesCsv(d: ReportData): File {
  return file(`${fileBase(d)}-expenses-${d.from}-to-${d.to}.csv`,
    ['Date', 'Category', 'Amount (NGN)', 'Paid by', 'Note', 'Recorded by'],
    d.expenses.map((e) => [e.date, e.category, naira(e.amount), e.method, e.note, e.by]));
}

export function stockCsv(d: ReportData): File {
  const today = d.generatedAt.toISOString().slice(0, 10);
  return file(`${fileBase(d)}-stock-${today}.csv`,
    ['Item', 'Unit', 'Selling price (NGN)', 'Cost price (NGN)', 'In stock', 'Stock value at cost (NGN)', 'Status'],
    d.stock.map((s) => [s.name, s.unit, naira(s.price), s.cost === null ? '' : naira(s.cost), s.status === 'Service' ? '' : s.onHand,
      s.value === null ? '' : naira(s.value), s.status]));
}
