import { formatNaira } from '../../db/money';
import type { ReportData } from './collect';
import { brandOf } from '../brand';
import { fileBase } from './csv';

// Colours, as RGB.
const PAPER: [number, number, number] = [244, 247, 243];
const LINE: [number, number, number] = [227, 234, 225];
const INK: [number, number, number] = [19, 32, 25];
const MUTED: [number, number, number] = [91, 107, 96];
const AMBER: [number, number, number] = [255, 210, 122];
const RED: [number, number, number] = [161, 42, 29];

const W = 210;
const H = 297;
const M = 15;
const CW = W - M * 2;

const day = (d: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
const short = (d: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
const monthName = (d: string) => new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${d}-01T00:00:00Z`));
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '0%');

export async function buildReportPdf(d: ReportData): Promise<File> {
  const [{ jsPDF }, { default: autoTable }, fonts] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./fonts')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.addFileToVFS('Inter-Regular.ttf', fonts.INTER_REGULAR);
  doc.addFileToVFS('Inter-Bold.ttf', fonts.INTER_BOLD);
  doc.addFont('Inter-Regular.ttf', 'Inter', 'normal');
  doc.addFont('Inter-Bold.ttf', 'Inter', 'bold');

  const brand = brandOf(d.business);
  const GREEN = brand.primaryRgb;   // the business's own colour
  const MID = brand.accentRgb;
  const LIGHT = brand.tintRgb;
  const SOFT = brand.softRgb;
  const p = d.profit;
  const finalY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const font = (weight: 'normal' | 'bold', size: number, color = INK) => {
    doc.setFont('Inter', weight);
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const fit = (text: string, width: number) => {
    const lines = doc.splitTextToSize(text, width) as string[];
    return lines.length > 1 ? `${lines[0].replace(/[\s;,]+$/, '')}…` : lines[0] ?? '';
  };
  let y = 0;

  /** Starts a new page when the next block will not fit. */
  const room = (need: number) => {
    if (y + need > H - 22) {
      doc.addPage();
      y = 20;
    }
  };
  const heading = (text: string, note?: string) => {
    room(16);
    font('bold', 11.5, GREEN);
    doc.text(text, M, y);
    if (note) {
      font('normal', 8, MUTED);
      doc.text(note, W - M, y, { align: 'right' });
    }
    doc.setDrawColor(...LINE);
    doc.line(M, y + 2.2, W - M, y + 2.2);
    y += 8;
  };
  const tableDefaults = {
    theme: 'plain' as const,
    margin: { left: M, right: M, bottom: 24 },
    styles: { font: 'Inter', fontSize: 9, textColor: INK, cellPadding: { top: 2.4, bottom: 2.4, left: 2, right: 2 }, lineColor: LINE, lineWidth: 0 },
    headStyles: { fontStyle: 'bold' as const, fontSize: 7.5, textColor: MUTED, fillColor: PAPER },
    alternateRowStyles: { fillColor: [250, 252, 249] as [number, number, number] },
  };

  // ---- Header band
  doc.setFillColor(...GREEN);
  doc.rect(0, 0, W, 36, 'F');
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(M, 9, 18, 18, 3.5, 3.5, 'F');
  if (d.logoPng) {
    doc.addImage(d.logoPng, 'PNG', M + 1, 10, 16, 16);
  } else {
    font('bold', 15, GREEN);
    doc.text(d.business.name.charAt(0).toUpperCase(), M + 9, 21, { align: 'center' });
  }
  font('bold', 17, [255, 255, 255]);
  doc.text(fit(d.business.name, 100), M + 24, 16.5);
  font('normal', 8.5, SOFT);
  doc.text(fit([d.business.address, d.business.phone].filter(Boolean).join('  ·  ') || 'Business report', 100), M + 24, 22.5);
  font('bold', 7.5, SOFT);
  doc.text(d.summary ? 'ANNUAL SUMMARY' : 'BUSINESS REPORT', W - M, 13.5, { align: 'right', charSpace: 0.6 });
  font('bold', 11, [255, 255, 255]);
  doc.text(d.summary ? d.from.slice(0, 4) : `${day(d.from)} to ${day(d.to)}`, W - M, 20, { align: 'right' });
  font('normal', 8, SOFT);
  doc.text(`Prepared ${day(d.generatedAt.toISOString().slice(0, 10))}`, W - M, 26, { align: 'right' });
  y = 44;

  // ---- Key figures
  const cards: [string, string, [number, number, number]][] = [
    ['SALES', formatNaira(p.sales), INK],
    ['GROSS PROFIT', formatNaira(p.grossProfit), INK],
    ['EXPENSES', formatNaira(p.expenses + p.commission), INK],
    [p.netProfit < 0 ? 'NET LOSS' : 'NET PROFIT', formatNaira(Math.abs(p.netProfit)), p.netProfit < 0 ? RED : MID],
  ];
  const cw = (CW - 9) / 4;
  cards.forEach(([label, value, color], i) => {
    const x = M + i * (cw + 3);
    doc.setFillColor(...PAPER);
    doc.setDrawColor(...LINE);
    doc.roundedRect(x, y, cw, 22, 3, 3, 'FD');
    font('bold', 6.8, MUTED);
    doc.text(label, x + 4, y + 7, { charSpace: 0.4 });
    let size = 13;
    font('bold', size, color);
    while (doc.getTextWidth(value) > cw - 8 && size > 8) font('bold', (size -= 0.5), color);
    doc.text(value, x + 4, y + 16);
  });
  y += 30;

  // ---- Profit and loss
  heading('Profit and loss');
  const rows: [string, string, 'plain' | 'sub' | 'total'][] = [['Sales', formatNaira(p.sales), 'plain'], ['Cost of goods sold', `- ${formatNaira(p.costOfGoods)}`, 'plain'],
    ['Gross profit', formatNaira(p.grossProfit), 'sub'], ['Expenses', `- ${formatNaira(p.expenses)}`, 'plain']];
  if (p.commission) rows.push(['Staff commission', `- ${formatNaira(p.commission)}`, 'plain']);
  if (p.stockLoss) rows.push(['Stock lost, expired or damaged', `- ${formatNaira(p.stockLoss)}`, 'plain']);
  if (p.badDebt) rows.push(['Debts written off', `- ${formatNaira(p.badDebt)}`, 'plain']);
  rows.push([p.netProfit < 0 ? 'Net loss' : 'Net profit', (p.netProfit < 0 ? '- ' : '') + formatNaira(Math.abs(p.netProfit)), 'total']);
  autoTable(doc, {
    ...tableDefaults, startY: y, body: rows.map(([a, b]) => [a, b]), alternateRowStyles: {},
    columnStyles: { 0: { cellWidth: CW - 50 }, 1: { halign: 'right', cellWidth: 50 } },
    didParseCell: (h) => {
      const kind = rows[h.row.index]?.[2];
      if (kind === 'sub') h.cell.styles.fontStyle = 'bold';
      if (kind === 'total') { h.cell.styles.fontStyle = 'bold'; h.cell.styles.fontSize = 11; h.cell.styles.fillColor = LIGHT; h.cell.styles.textColor = p.netProfit < 0 ? RED : GREEN; }
    },
    didDrawCell: (h) => {
      if (h.section === 'body' && rows[h.row.index]?.[2] !== 'total') {
        doc.setDrawColor(...LINE);
        doc.line(h.cell.x, h.cell.y + h.cell.height, h.cell.x + h.cell.width, h.cell.y + h.cell.height);
      }
    },
  });
  y = finalY() + 4;
  font('normal', 8, MUTED);
  const margin = p.sales > 0 ? `Net margin: ${pct(p.netProfit, p.sales)} of sales.  ` : '';
  const extra = `${d.salesCount} ${d.salesCount === 1 ? 'sale' : 'sales'}, average ${formatNaira(d.averageSale)}.${d.cancelledCount ? `  ${d.cancelledCount} cancelled and not counted.` : ''}`;
  doc.text(doc.splitTextToSize(margin + extra, CW) as string[], M, y);
  y += 5;
  if (p.isEstimate) {
    font('normal', 8, [122, 75, 0]);
    doc.text('Some items sold have no cost price, so the profit figures are an estimate.', M, y + 1);
    y += 6;
  }
  y += 4;

  // ---- Sales over time
  const unit = { day: 'day', week: 'week', month: 'month' }[d.seriesUnit];
  heading(`Sales by ${unit}`);
  const chartH = 36;
  // Round the top of the chart up to a tidy amount (1, 2, 2.5, 5 or 10 times a power of ten).
  const peakNaira = Math.max(1, ...d.series.map((s) => s.value)) / 100;
  const power = 10 ** Math.floor(Math.log10(peakNaira));
  const top = [1, 2, 2.5, 5, 10].map((k) => k * power).find((v) => v >= peakNaira)! * 100;
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.2);
  for (let i = 0; i <= 2; i++) {
    const gy = y + chartH - (chartH * i) / 2;
    doc.line(M + 22, gy, W - M, gy);
    font('normal', 6.5, MUTED);
    doc.text(i === 0 ? '0' : formatNaira(Math.round((top * i) / 2)), M + 20, gy + 1, { align: 'right' });
  }
  const slot = (CW - 24) / Math.max(1, d.series.length);
  const barW = Math.min(slot * 0.7, 9);
  const peak = d.series.reduce((m, s, i) => (s.value > d.series[m].value ? i : m), 0);
  d.series.forEach((s, i) => {
    const bh = Math.max(0.4, (Math.max(0, s.value) / top) * chartH);
    const x = M + 24 + i * slot + (slot - barW) / 2;
    doc.setFillColor(...(i === peak && s.value > 0 ? AMBER : MID));
    doc.roundedRect(x, y + chartH - bh, barW, bh, Math.min(1, barW / 2), Math.min(1, barW / 2), 'F');
  });
  const step = Math.max(1, Math.ceil(d.series.length / 8));
  d.series.forEach((s, i) => {
    if (i % step !== 0 && i !== d.series.length - 1) return;
    font('normal', 6.8, MUTED);
    const label = d.seriesUnit === 'month' ? monthName(s.label) : short(s.label);
    doc.text(label, M + 24 + i * slot + slot / 2, y + chartH + 5, { align: 'center' });
  });
  y += chartH + 12;

  // ---- Month by month (yearly summary only)
  if (d.summary && d.months.length) {
    room(30 + d.months.length * 8);
    heading('Month by month');
    const active = d.months.filter((m) => m.sales > 0);
    autoTable(doc, {
      ...tableDefaults, startY: y, head: [['MONTH', 'SALES', 'PROFIT / LOSS']],
      body: d.months.map((m) => [monthName(m.label), formatNaira(m.sales), `${m.netProfit < 0 ? '-' : ''}${formatNaira(Math.abs(m.netProfit))}`]),
      columnStyles: { 0: { cellWidth: CW - 100 }, 1: { halign: 'right', cellWidth: 50 }, 2: { halign: 'right', cellWidth: 50 } },
      didParseCell: (h) => {
        if (h.section === 'head' && h.column.index > 0) h.cell.styles.halign = 'right';
        if (h.section === 'body' && h.column.index === 2 && d.months[h.row.index].netProfit < 0) h.cell.styles.textColor = RED;
      },
    });
    y = finalY() + 4;
    if (active.length > 1) {
      const best = active.reduce((a, b) => (b.netProfit > a.netProfit ? b : a));
      const worst = active.reduce((a, b) => (b.netProfit < a.netProfit ? b : a));
      font('normal', 9, INK);
      doc.text(`Best month: ${monthName(best.label)} (${formatNaira(best.netProfit)}).   Weakest month: ${monthName(worst.label)} (${formatNaira(worst.netProfit)}).`, M, y + 3);
      y += 6;
    }
    y += 6;
  }

  // ---- Where the money is
  room(34);
  heading('Money in and money owed');
  const flow: [string, string][] = [['Cash received', formatNaira(p.cashIn)], ['Collected from old debts', formatNaira(p.debtsCollected)], ['Owed to you now', formatNaira(p.stillOwed)]];
  flow.forEach(([label, value], i) => {
    const x = M + i * (cw * 4 / 3 + 1.5 - 0.5);
    const bw = (CW - 6) / 3;
    const bx = M + i * (bw + 3);
    doc.setFillColor(...(i === 2 ? [255, 244, 220] as [number, number, number] : PAPER));
    doc.setDrawColor(...LINE);
    doc.roundedRect(bx, y, bw, 18, 3, 3, 'FD');
    font('normal', 7.5, MUTED);
    doc.text(label, bx + 4, y + 6.5);
    font('bold', 12, i === 2 ? [122, 75, 0] : INK);
    doc.text(value, bx + 4, y + 13.5);
    void x;
  });
  y += 23;
  const m = d.byMethod;
  font('normal', 8, MUTED);
  doc.text(`Payments received by cash ${formatNaira(m.cash)}   ·   transfer ${formatNaira(m.transfer)}   ·   POS ${formatNaira(m.pos)}`, M, y);
  y += 5;
  if (p.drawings) { doc.text(`Withdrawn by the owner in this period: ${formatNaira(p.drawings)}`, M, y); y += 5; }
  y += 5;

  // ---- Best sellers
  if (p.topItems.length) {
    room(40);
    heading('Best-selling items', 'by sales value');
    autoTable(doc, {
      ...tableDefaults, startY: y, head: [['ITEM', 'SOLD', 'SALES', 'PROFIT']],
      body: p.topItems.slice(0, 10).map((i) => [i.name, String(i.quantity), formatNaira(i.revenue), i.profit === null ? 'n/a' : formatNaira(i.profit)]),
      columnStyles: { 0: { cellWidth: 84 }, 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
      headStyles: { ...tableDefaults.headStyles, halign: 'left' },
      didParseCell: (h) => { if (h.section === 'head' && h.column.index > 0) h.cell.styles.halign = 'right'; },
    });
    y = finalY() + 10;
  }
  if (p.lossItems.length) {
    room(34);
    heading('Sold for less than they cost');
    autoTable(doc, {
      ...tableDefaults, startY: y, head: [['ITEM', 'SOLD', 'SALES', 'LOSS']],
      body: p.lossItems.map((i) => [i.name, String(i.quantity), formatNaira(i.revenue), formatNaira(Math.abs(i.profit ?? 0))]),
      columnStyles: { 0: { cellWidth: 84 }, 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right', textColor: RED } },
      didParseCell: (h) => { if (h.section === 'head' && h.column.index > 0) h.cell.styles.halign = 'right'; },
    });
    y = finalY() + 10;
  }

  // ---- Expenses
  if (p.expensesByCategory.length) {
    room(40);
    heading('Where the expenses went', formatNaira(p.expenses));
    const spent = p.expensesByCategory.reduce((a, [, v]) => a + v, 0);
    autoTable(doc, {
      ...tableDefaults, startY: y, head: [['CATEGORY', 'AMOUNT', 'SHARE']],
      body: p.expensesByCategory.map(([c, v]) => [c, formatNaira(v), '']),   // the bar and its percentage are drawn below
      columnStyles: { 0: { cellWidth: 70 }, 1: { halign: 'right', cellWidth: 40 }, 2: { cellWidth: 70 } },
      didParseCell: (h) => { if (h.section === 'head' && h.column.index === 1) h.cell.styles.halign = 'right'; },
      didDrawCell: (h) => {
        if (h.section !== 'body' || h.column.index !== 2) return;
        const share = (p.expensesByCategory[h.row.index]?.[1] ?? 0) / Math.max(1, spent);
        doc.setFillColor(...LIGHT);
        doc.roundedRect(h.cell.x + 2, h.cell.y + h.cell.height / 2 - 1.3, 40, 2.6, 1.3, 1.3, 'F');
        doc.setFillColor(...MID);
        doc.roundedRect(h.cell.x + 2, h.cell.y + h.cell.height / 2 - 1.3, Math.max(1.5, 40 * share), 2.6, 1.3, 1.3, 'F');
        doc.setFont('Inter', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(...MUTED);
        doc.text(pct(p.expensesByCategory[h.row.index]?.[1] ?? 0, spent), h.cell.x + 46, h.cell.y + h.cell.height / 2 + 1.1);
      },
    });
    y = finalY() + 10;
  }

  // ---- Customers owing
  if (d.owing.length) {
    room(40);
    heading('Customers who owe you', 'as of today');
    autoTable(doc, {
      ...tableDefaults, startY: y, head: [['CUSTOMER', 'OWES']],
      body: d.owing.map((o) => [o.name, formatNaira(o.amount)]),
      columnStyles: { 0: { cellWidth: CW - 50 }, 1: { halign: 'right', cellWidth: 50 } },
      didParseCell: (h) => { if (h.section === 'head' && h.column.index === 1) h.cell.styles.halign = 'right'; },
    });
    y = finalY() + 10;
  }

  // ---- Stock
  if (d.stockValue !== null && !d.summary) {
    room(24);
    heading('Stock on hand', 'today');
    const counted = d.stock.filter((s) => s.status !== 'Service');
    font('normal', 9, INK);
    doc.text(`${counted.length} items in stock list, worth ${formatNaira(d.stockValue)} at cost.  ${counted.filter((s) => s.status === 'Low').length} running low, ${counted.filter((s) => s.status === 'Out of stock').length} out of stock.`, M, y);
    y += 10;
  }

  // ---- Cancelled sales, with the reason for each
  if (d.cancelled.length) {
    room(34);
    heading('Cancelled sales', `${d.cancelled.length} · ${formatNaira(d.cancelledAmount)} still cancelled`);
    font('normal', 8, MUTED);
    doc.text('Cancelled sales are not counted in sales, profit, stock or debts. Restored ones count again.', M, y);
    y += 4;
    autoTable(doc, {
      ...tableDefaults, startY: y, styles: { ...tableDefaults.styles, fontSize: 8, cellPadding: { top: 2, bottom: 2, left: 1.6, right: 1.6 } },
      head: [['SOLD', 'CANCELLED', 'ITEMS', 'REASON', 'BY', 'AMOUNT']],
      body: d.cancelled.map((c) => [short(c.soldOn), short(c.cancelledOn), fit(`${c.items}${c.customer ? ` (${c.customer})` : ''}`, 30), `${c.reason}${c.restored ? ' [restored]' : ''}`, fit(c.by, 14), formatNaira(c.total)]),
      columnStyles: { 0: { cellWidth: 16 }, 1: { cellWidth: 20 }, 2: { cellWidth: 40 }, 3: { cellWidth: 55 }, 4: { cellWidth: 20 }, 5: { halign: 'right', cellWidth: 29 } },
      didParseCell: (h) => {
        if (h.section === 'head' && h.column.index === 5) h.cell.styles.halign = 'right';
        if (h.section === 'body' && d.cancelled[h.row.index]?.restored) h.cell.styles.textColor = [150, 160, 153];
      },
    });
    y = finalY() + 10;
  }

  // ---- Every sale
  if (!d.summary && d.sales.length) {
    doc.addPage();
    y = 20;
    heading('Record of sales', `${d.salesCount} ${d.salesCount === 1 ? 'sale' : 'sales'}`);
    const counted = d.sales.filter((s) => s.status !== 'Cancelled');
    autoTable(doc, {
      ...tableDefaults, startY: y, showFoot: 'lastPage', styles: { ...tableDefaults.styles, fontSize: 8, cellPadding: { top: 2, bottom: 2, left: 1.6, right: 1.6 } },
      head: [['DATE', 'TIME', 'CUSTOMER', 'ITEMS', 'STATUS', 'TOTAL']],
      body: d.sales.map((s) => [short(s.date), s.time, s.customer || '-', fit(s.items, 51), s.status, formatNaira(s.total)]),
      foot: [['', '', '', `Total of ${counted.length} ${counted.length === 1 ? 'sale' : 'sales'} (cancelled left out)`, '', formatNaira(counted.reduce((a, s) => a + s.total, 0))]],
      footStyles: { fontStyle: 'bold', fillColor: LIGHT, textColor: GREEN },
      columnStyles: { 0: { cellWidth: 16 }, 1: { cellWidth: 22 }, 2: { cellWidth: 30 }, 3: { cellWidth: 55 }, 4: { cellWidth: 22 }, 5: { halign: 'right', cellWidth: 35 } },
      didParseCell: (h) => {
        if (h.section === 'head' && h.column.index === 5) h.cell.styles.halign = 'right';
        if (h.section === 'foot' && h.column.index === 5) h.cell.styles.halign = 'right';
        const s = d.sales[h.row.index];
        if (h.section === 'body' && s?.status === 'Cancelled') h.cell.styles.textColor = [150, 160, 153];
        if (h.section === 'body' && h.column.index === 4 && (s?.status === 'Owing' || s?.status === 'Part paid')) h.cell.styles.textColor = [122, 75, 0];
      },
    });
  }

  // ---- Footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINE);
    doc.line(M, H - 15, W - M, H - 15);
    font('bold', 7.5, GREEN);
    doc.text(`${fit(d.business.name, 80)}`, M, H - 10.5);
    font('normal', 7.5, MUTED);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 10.5, { align: 'right' });
    doc.text('Prepared from records entered in BizBook. The figures have not been audited.', M, H - 6.5);
  }

  const blob = doc.output('arraybuffer');
  return new File([blob], `${fileBase(d)}-${d.summary ? `annual-summary-${d.from.slice(0, 4)}` : `report-${d.from}-to-${d.to}`}.pdf`, { type: 'application/pdf' });
}
