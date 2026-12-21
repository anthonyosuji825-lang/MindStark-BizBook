import { whatsappLink } from '../db/debts';
import { db } from '../db/db';
import { formatNaira } from '../db/money';
import { whatsappShareLink } from '../db/summary';
import type { Sale } from '../db/types';
import { brandOf, type Brand } from './brand';
import { receiptOptionsOf, type ReceiptOptions } from './receiptOptions';

export interface Receipt {
  shop: string;
  logo: string | null;
  contact: string[];
  date: string;
  number: string;
  cashier: string;
  customer: string;
  lines: [string, string][];
  totals: [string, string][];
  customerPhone: string | null;
  brand: Brand;
  options: ReceiptOptions;
}

export async function loadReceipt(sale: Sale): Promise<Receipt> {
  const business = await db.businesses.get(sale.business_id);
  const rows = await db.sale_lines.where('sale_id').equals(sale.id).toArray();
  const items = await db.items.bulkGet(rows.map((r) => r.item_id));
  const payments = await db.payments.where('business_id').equals(sale.business_id)
    .filter((p) => p.sale_id === sale.id && !p.deleted_at).toArray();
  const paid = payments.reduce((sum, p) => sum + p.amount_kobo, 0);
  const customer = sale.customer_id ? await db.customers.get(sale.customer_id) : undefined;
  const member = await db.members.where('business_id').equals(sale.business_id)
    .filter((m) => m.user_id === (sale as { created_by?: string }).created_by).first();
  const totals: [string, string][] = [['Total', formatNaira(sale.total_kobo)], ['Paid at sale', formatNaira(paid)]];
  if (paid < sale.total_kobo) totals.push(['Balance from this sale', formatNaira(sale.total_kobo - paid)]);
  return {
    shop: business?.name ?? 'Receipt',
    logo: business?.logo ?? null,
    contact: [business?.phone, business?.address].filter((v): v is string => !!v),
    date: new Date(sale.created_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }),
    number: `#${sale.id.replaceAll('-', '').slice(0, 6).toUpperCase()}`,
    cashier: member?.display_name ?? '',
    customer: customer?.name ?? '',
    lines: rows.map((r, i) => [`${r.quantity} × ${items[i]?.name ?? 'Item'}`, formatNaira(r.line_total_kobo)]),
    totals,
    customerPhone: customer?.phone ?? null,
    brand: brandOf(business ?? {}),
    options: receiptOptionsOf(business ?? {}),
  };
}

export function receiptLink(r: Receipt): string {
  const o = r.options;
  const text = [
    `*${r.shop}*`, ...(o.showContact ? r.contact : []),
    [r.date, o.showNumber ? `Receipt ${r.number}` : ''].filter(Boolean).join('  ·  '),
    ...(r.customer ? [`For: ${r.customer}`] : []), ...(o.showCashier && r.cashier ? [`Served by: ${r.cashier}`] : []), '',
    ...r.lines.map(([a, b]) => `${a}: ${b}`), '',
    ...r.totals.map(([a, b]) => `${a}: ${b}`), '',
    ...(o.footer.trim() ? [o.footer.trim()] : []), 'Sent with BizBook',
  ].join('\n');
  return (r.customerPhone && whatsappLink(r.customerPhone, text)) || whatsappShareLink(text);
}

const SANS = 'Figtree, "Segoe UI", Arial, sans-serif';
const MONO = '"Cascadia Mono", "Courier New", monospace';

/** Draws the receipt as a picture, in the format and colours the business chose. */
export async function receiptImage(r: Receipt): Promise<File> {
  const o = r.options;
  const logo = o.showLogo && r.logo ? await createImageBitmap(await (await fetch(r.logo)).blob()).catch(() => null) : null;
  const thermal = o.format === 'thermal';
  const modern = o.format === 'modern';
  const W = thermal ? 480 : 720;
  const pad = thermal ? 28 : 44;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = 3000 + r.lines.length * 80;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, W, canvas.height);
  const ink = '#132019';
  const grey = '#5B6B60';
  const family = thermal ? MONO : SANS;
  let y = 0;

  const fit = (text: string, width: number) => {
    if (c.measureText(text).width <= width) return text;
    let t = text;
    while (t.length > 1 && c.measureText(`${t}…`).width > width) t = t.slice(0, -1);
    return `${t}…`;
  };
  /** Splits text into at most two lines that fit the width, adding an ellipsis if there is still more. */
  const wrap = (text: string, width: number, size: number, weight: number): string[] => {
    c.font = `${weight} ${size}px ${family}`;
    const words = text.split(' ');
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      const next = current ? `${current} ${w}` : w;
      if (c.measureText(next).width <= width || !current) current = next;
      else { lines.push(current); current = w; }
    }
    lines.push(current);
    if (lines.length > 2) { lines.length = 2; lines[1] = `${lines[1]}…`; }
    return lines;
  };
  const put = (text: string, x: number, size: number, color: string, weight = 400, align: CanvasTextAlign = 'left', maxW = W - pad * 2) => {
    c.font = `${weight} ${size}px ${family}`;
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(fit(text, maxW), x, y);
  };
  const rule = (dashed = false, color = '#E3EAE1') => {
    c.strokeStyle = color;
    c.lineWidth = 2;
    c.setLineDash(dashed ? [8, 8] : []);
    c.beginPath(); c.moveTo(pad, y); c.lineTo(W - pad, y); c.stroke();
    c.setLineDash([]);
  };
  const pair = (left: string, right: string, size: number, color: string, weight = 400) => {
    c.font = `${weight} ${size}px ${family}`;
    const rw = c.measureText(right).width;
    const names = wrap(left, W - pad * 2 - rw - 20, size, weight);
    put(names[0], pad, size, color, weight, 'left');
    put(right, W - pad, size, color, weight, 'right');
    // A long name continues on a second line below.
    if (names[1]) { y += size + 6; put(names[1], pad, size, color, weight, 'left'); }
  };
  const title = (text: string, x: number, size: number, color: string, weight: number, align: CanvasTextAlign, width: number, step: number) => {
    for (const line of wrap(text, width, size, weight)) { put(line, x, size, color, weight, align, width); y += step; }
  };
  const drawLogo = (x: number, top: number, size: number, gray = false) => {
    if (!logo) return;
    const s = Math.min(size / logo.width, size / logo.height);
    if (gray) c.filter = 'grayscale(1) contrast(1.4)';
    c.drawImage(logo, x + (size - logo.width * s) / 2, top + (size - logo.height * s) / 2, logo.width * s, logo.height * s);
    c.filter = 'none';
  };
  const contact = o.showContact ? r.contact : [];
  const meta = (center: boolean) => {
    const x = center ? W / 2 : pad;
    const align = center ? 'center' : 'left';
    put(r.date, x, thermal ? 20 : 24, grey, 400, align);
    y += thermal ? 30 : 36;
    if (o.showNumber) { put(`Receipt ${r.number}`, x, thermal ? 20 : 24, grey, 400, align); y += thermal ? 30 : 36; }
    if (r.customer) { put(`For: ${r.customer}`, x, thermal ? 20 : 24, ink, 600, align); y += thermal ? 30 : 36; }
    if (o.showCashier && r.cashier) { put(`Served by: ${r.cashier}`, x, thermal ? 20 : 24, grey, 400, align); y += thermal ? 30 : 36; }
  };

  if (modern) {
    const x = logo ? pad + 124 : pad;
    const nameLines = wrap(r.shop, W - x - pad, 36, 800).length;
    const band = Math.max(logo ? 168 : 0, 64 + nameLines * 42 + contact.length * 28 + 24);
    c.fillStyle = r.brand.primary;
    c.fillRect(0, 0, W, band);
    if (logo) {
      c.fillStyle = '#ffffff';
      c.beginPath(); c.roundRect(pad, 36, 96, 96, 20); c.fill();
      drawLogo(pad + 8, 44, 80);
    }
    y = logo ? 70 : 64;
    title(r.shop, x, 36, '#ffffff', 800, 'left', W - x - pad, 42);
    y -= 6;
    for (const line of contact) { put(line, x, 22, r.brand.soft, 400, 'left', W - x - pad); y += 28; }
    y = band + 52;
    put('RECEIPT', pad, 20, r.brand.accent, 800);
    y += 40;
    meta(false);
    y += 4;
    rule();
    y += 44;
    for (const [a, b] of r.lines) { pair(a, b, 27, ink, 600); y += 46; }
    y -= 14;
    rule();
    y += 18;
    const [totalLabel, totalValue] = r.totals[0];
    c.fillStyle = r.brand.tint;
    c.beginPath(); c.roundRect(pad, y, W - pad * 2, 84, 18); c.fill();
    y += 54;
    c.font = `600 26px ${family}`;
    put(totalLabel, pad + 22, 26, r.brand.accent, 700);
    put(totalValue, W - pad - 22, 40, r.brand.primary, 800, 'right');
    y += 62;
    for (const [a, b] of r.totals.slice(1)) { pair(a, b, 24, grey); y += 38; }
    y += 24;
    if (o.footer.trim()) { put(o.footer.trim(), W / 2, 25, ink, 600, 'center'); y += 40; }
    put('Sent with BizBook', W / 2, 18, '#9AA79E', 400, 'center');
    y += 44;
  } else if (o.format === 'simple') {
    y = 70;
    if (logo) { drawLogo((W - 90) / 2, 40, 90); y = 40 + 90 + 50; }
    title(r.shop, W / 2, 40, '#000000', 800, 'center', W - pad * 2, 46);
    y -= 8;
    for (const line of contact) { put(line, W / 2, 22, grey, 400, 'center'); y += 30; }
    y += 18;
    rule(false, '#000000');
    y += 40;
    meta(false);
    y += 4;
    rule(false, '#BBBBBB');
    y += 42;
    for (const [a, b] of r.lines) { pair(a, b, 27, '#000000'); y += 46; }
    y -= 14;
    rule(false, '#BBBBBB');
    y += 46;
    const [totalLabel, totalValue] = r.totals[0];
    pair(totalLabel, totalValue, 34, '#000000', 800);
    y += 46;
    for (const [a, b] of r.totals.slice(1)) { pair(a, b, 24, grey); y += 38; }
    y += 12;
    rule(false, '#000000');
    y += 44;
    if (o.footer.trim()) { put(o.footer.trim(), W / 2, 24, '#000000', 600, 'center'); y += 38; }
    put('Sent with BizBook', W / 2, 18, '#888888', 400, 'center');
    y += 40;
  } else {
    y = 44;
    if (logo) { drawLogo((W - 84) / 2, 24, 84, true); y = 24 + 84 + 34; }
    title(r.shop.toUpperCase(), W / 2, 28, '#000000', 700, 'center', W - pad * 2, 34);
    y -= 4;
    for (const line of contact) { put(line, W / 2, 20, '#333333', 400, 'center'); y += 26; }
    y += 6;
    rule(true, '#000000');
    y += 34;
    meta(true);
    y -= 6;
    rule(true, '#000000');
    y += 34;
    for (const [a, b] of r.lines) { pair(a, b, 22, '#000000'); y += 36; }
    y -= 12;
    rule(true, '#000000');
    y += 40;
    const [totalLabel, totalValue] = r.totals[0];
    pair(totalLabel.toUpperCase(), totalValue, 28, '#000000', 700);
    y += 38;
    for (const [a, b] of r.totals.slice(1)) { pair(a, b, 20, '#333333'); y += 30; }
    y += 6;
    rule(true, '#000000');
    y += 36;
    if (o.footer.trim()) { put(o.footer.trim(), W / 2, 20, '#000000', 400, 'center'); y += 30; }
    put('Sent with BizBook', W / 2, 16, '#666666', 400, 'center');
    y += 34;
  }

  // Cut the page to the height that was used.
  const out = document.createElement('canvas');
  out.width = W;
  out.height = Math.ceil(y);
  out.getContext('2d')!.drawImage(canvas, 0, 0);
  const blob = await new Promise<Blob | null>((done) => out.toBlob(done, 'image/png'));
  if (!blob) throw new Error('The receipt picture could not be made.');
  return new File([blob], 'receipt.png', { type: 'image/png' });
}
