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
  lines: { qty: number; name: string; unit: string; amount: string }[];
  total: string;
  paid: string;
  balance: string | null;
  status: 'paid' | 'part' | 'owing';
  method: string;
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
  const methods = [...new Set(payments.map((p) => p.method))].map((m) => (m === 'pos' ? 'POS' : m.charAt(0).toUpperCase() + m.slice(1)));
  return {
    shop: business?.name ?? 'Receipt',
    logo: business?.logo ?? null,
    contact: [business?.phone, business?.address].filter((v): v is string => !!v),
    date: new Date(sale.created_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }),
    number: `#${sale.id.replaceAll('-', '').slice(0, 6).toUpperCase()}`,
    cashier: member?.display_name ?? '',
    customer: customer?.name ?? '',
    lines: rows.map((r, i) => ({ qty: r.quantity, name: items[i]?.name ?? 'Item', unit: formatNaira(r.unit_price_kobo), amount: formatNaira(r.line_total_kobo) })),
    total: formatNaira(sale.total_kobo),
    paid: formatNaira(paid),
    balance: paid < sale.total_kobo ? formatNaira(sale.total_kobo - paid) : null,
    status: paid >= sale.total_kobo ? 'paid' : paid > 0 ? 'part' : 'owing',
    method: methods.join(' + '),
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
    ...r.lines.map((l) => `${l.qty} × ${l.name}: ${l.amount}`), '',
    `Total: ${r.total}`, `Paid at sale: ${r.paid}`, ...(r.balance ? [`Balance from this sale: ${r.balance}`] : []), '',
    ...(o.footer.trim() ? [o.footer.trim()] : []), 'Sent with BizBook',
  ].join('\n');
  return (r.customerPhone && whatsappLink(r.customerPhone, text)) || whatsappShareLink(text);
}

const SANS = 'Figtree, "Segoe UI", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const MONO = '"Cascadia Mono", "Courier New", monospace';
const STATUS = {
  paid: { text: 'PAID', bg: '#DDF0E2', fg: '#14653A' },
  part: { text: 'PART PAID', bg: '#FFF1D6', fg: '#7A4B00' },
  owing: { text: 'OWING', bg: '#FFE7E3', fg: '#A12A1D' },
} as const;

/** Draws the receipt as a picture, in the format and colours the business chose. */
export async function receiptImage(r: Receipt): Promise<File> {
  const o = r.options;
  const logo = o.showLogo && r.logo ? await createImageBitmap(await (await fetch(r.logo)).blob()).catch(() => null) : null;
  const fmt = o.format;
  const slip = fmt === 'thermal';
  const W = slip ? 480 : 720;
  const pad = slip ? 30 : 48;
  const sheet = document.createElement('canvas');
  sheet.width = W;
  sheet.height = 3200 + r.lines.length * 120;
  const c = sheet.getContext('2d')!;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, W, sheet.height);
  const ink = '#132019';
  const grey = '#5B6B60';
  const family = slip ? MONO : SANS;
  const B = r.brand;
  let y = 0;

  const font = (size: number, weight = 400, fam = family) => { c.font = `${weight} ${size}px ${fam}`; };
  const wrap = (text: string, width: number, size: number, weight: number, fam = family, maxLines = 2): string[] => {
    font(size, weight, fam);
    const lines: string[] = [];
    let cur = '';
    for (const w of text.split(' ')) {
      const next = cur ? `${cur} ${w}` : w;
      if (c.measureText(next).width <= width || !cur) cur = next;
      else { lines.push(cur); cur = w; }
    }
    lines.push(cur);
    if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] += '…'; }
    return lines;
  };
  const put = (text: string, x: number, size: number, color: string, weight = 400, align: CanvasTextAlign = 'left', fam = family) => {
    font(size, weight, fam);
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(text, x, y);
  };
  const rule = (color = '#E3EAE1', dashed = false, w = 2, x1 = pad, x2 = W - pad) => {
    c.strokeStyle = color; c.lineWidth = w; c.setLineDash(dashed ? [8, 7] : []);
    c.beginPath(); c.moveTo(x1, y); c.lineTo(x2, y); c.stroke(); c.setLineDash([]);
  };
  const chip = (text: string, anchor: number, top: number, bg: string, fg: string, size = 18, fromLeft = false) => {
    font(size, 800);
    const w = c.measureText(text).width + 34;
    const x = fromLeft ? anchor : anchor - w;
    c.fillStyle = bg;
    c.beginPath(); c.roundRect(x, top, w, 42, 21); c.fill();
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, x + w / 2, top + 22);
    c.textBaseline = 'alphabetic';
  };
  const logoAt = (x: number, top: number, size: number, gray = false) => {
    if (!logo) return;
    const k = Math.min(size / logo.width, size / logo.height);
    if (gray) c.filter = 'grayscale(1) contrast(1.4)';
    c.drawImage(logo, x + (size - logo.width * k) / 2, top + (size - logo.height * k) / 2, logo.width * k, logo.height * k);
    c.filter = 'none';
  };
  const contact = o.showContact ? r.contact : [];
  const statusLabel = r.status === 'part' ? 'PART PAID' : r.status === 'owing' ? 'OWING' : 'PAID';

  // Item table. Columns are item, quantity, price each and amount.
  const colAmount = W - pad;
  const colPrice = W - pad - 150;
  const colQty = W - pad - 300;
  /** Draws the item rows. On entry y is the top of the first row; on exit it is the bottom of the last. */
  const items = (rowH: number, size: number, zebra: boolean, line: string) => {
    r.lines.forEach((l, i) => {
      const names = wrap(l.name, colQty - pad - 70, size, 600);
      const h = rowH + (names.length - 1) * (size + 4);
      const top = y;
      if (zebra && i % 2 === 1) { c.fillStyle = '#F6F9F5'; c.beginPath(); c.roundRect(pad - 14, top, W - pad * 2 + 28, h, 12); c.fill(); }
      y = top + (rowH - size) / 2 + size * 0.82;
      put(names[0], pad, size, ink, 600);
      put(String(l.qty), colQty, size, grey, 400, 'right');
      put(l.unit, colPrice, size - 2, grey, 400, 'right');
      put(l.amount, colAmount, size, ink, 800, 'right');
      if (names[1]) { y += size + 4; put(names[1], pad, size, ink, 600); }
      y = top + h;
      if (i < r.lines.length - 1) { c.strokeStyle = line; c.lineWidth = 1.5; c.beginPath(); c.moveTo(pad, y); c.lineTo(W - pad, y); c.stroke(); }
    });
  };

  if (fmt === 'modern') {
    const x0 = logo ? pad + 124 : pad;
    const nameLines = wrap(r.shop, W - x0 - pad, 38, 800);
    const band = Math.max(logo ? 190 : 0, 70 + nameLines.length * 46 + contact.length * 30 + 34);
    // Header: the business colour, with soft circles for depth and rounded bottom corners.
    c.save();
    c.beginPath(); c.roundRect(0, -40, W, band + 40, [0, 0, 40, 40]); c.clip();
    c.fillStyle = B.primary; c.fillRect(0, 0, W, band);
    c.fillStyle = 'rgba(255,255,255,0.08)'; c.beginPath(); c.arc(W - 30, 10, 150, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.06)'; c.beginPath(); c.arc(W - 170, band + 20, 110, 0, Math.PI * 2); c.fill();
    c.restore();
    if (logo) { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(pad, 40, 104, 104, 24); c.fill(); logoAt(pad + 8, 48, 88); }
    y = logo ? 78 : 70;
    for (const l of nameLines) { put(l, x0, 38, '#ffffff', 800); y += 46; }
    y -= 8;
    for (const l of contact) { put(l, x0, 22, B.soft); y += 30; }
    y = band + 58;
    // Title row: what this is, and whether it has been paid.
    chip('RECEIPT', pad, y - 30, B.tint, B.accent, 18, true);
    chip(STATUS[r.status].text, W - pad, y - 30, STATUS[r.status].bg, STATUS[r.status].fg);
    y += 62;
    // Who, when and how.
    const cells: [string, string][] = [['DATE', r.date], ['CUSTOMER', r.customer || 'Walk-in']];
    if (o.showNumber) cells.push(['RECEIPT NO.', r.number]);
    if (r.method) cells.push(['PAID BY', r.method]);
    if (o.showCashier && r.cashier) cells.push(['SERVED BY', r.cashier]);
    cells.forEach(([k, v], i) => {
      const x = i % 2 === 0 ? pad : W / 2 + 10;
      const top = y + Math.floor(i / 2) * 78;
      c.textAlign = 'left'; font(15, 800); c.fillStyle = '#8A978E'; c.fillText(k, x, top);
      font(24, 700); c.fillStyle = ink; c.fillText(wrap(v, W / 2 - pad - 20, 24, 700, family, 1)[0], x, top + 32);
    });
    y += Math.ceil(cells.length / 2) * 78 + 14;
    // Table header.
    c.fillStyle = B.tint; c.beginPath(); c.roundRect(pad - 14, y - 26, W - pad * 2 + 28, 46, 14); c.fill();
    put('ITEM', pad, 16, B.accent, 800); put('QTY', colQty, 16, B.accent, 800, 'right');
    put('PRICE', colPrice, 16, B.accent, 800, 'right'); put('AMOUNT', colAmount, 16, B.accent, 800, 'right');
    y += 26;
    items(64, 26, true, '#E8EEE6');
    y += 22;
    // Total.
    c.fillStyle = B.primary; c.beginPath(); c.roundRect(pad - 14, y, W - pad * 2 + 28, 96, 24); c.fill();
    y += 63;
    put('TOTAL', pad + 14, 22, B.soft, 800);
    put(r.total, colAmount - 14, 46, '#ffffff', 800, 'right');
    y += 74;
    put('Paid at sale', pad, 26, grey); put(r.paid, colAmount, 26, ink, 700, 'right'); y += 22;
    if (r.balance) {
      y += 14;
      c.fillStyle = '#FFF1D6'; c.beginPath(); c.roundRect(pad - 14, y - 8, W - pad * 2 + 28, 58, 16); c.fill();
      y += 31;
      put('Balance still owed', pad, 26, '#7A4B00', 700); put(r.balance, colAmount - 8, 28, '#7A4B00', 800, 'right'); y += 28;
    } else { y += 8; }
    y += 18;
    c.fillStyle = B.accent; c.fillRect(W / 2 - 28, y - 14, 56, 5); y += 30;
    if (o.footer.trim()) { for (const l of wrap(o.footer.trim(), W - pad * 2, 25, 700, family, 2)) { put(l, W / 2, 25, ink, 700, 'center'); y += 34; } }
    put('Sent with BizBook', W / 2, 17, '#9AA79E', 400, 'center'); y += 40;
  } else if (fmt === 'simple') {
    // Classic: a formal, ink-saving layout with a serif name and a stamp.
    y = 58;
    if (logo) { logoAt((W - 96) / 2, 36, 96); y = 36 + 96 + 52; }
    for (const l of wrap(r.shop, W - pad * 2, 44, 700, SERIF)) { put(l, W / 2, 44, ink, 700, 'center', SERIF); y += 52; }
    y -= 8;
    for (const l of contact) { put(l, W / 2, 22, grey, 400, 'center'); y += 30; }
    y += 10;
    rule(B.accent, false, 3); y += 7; rule(B.accent, false, 1); y += 44;
    put('RECEIPT', pad, 20, B.accent, 800);
    if (o.showNumber) put(r.number, W - pad, 20, grey, 700, 'right');
    y += 38;
    put(r.date, pad, 24, ink, 600);
    if (r.customer) put(`For: ${r.customer}`, W - pad, 24, ink, 700, 'right');
    y += 34;
    if (r.method || (o.showCashier && r.cashier)) {
      put(r.method ? `Paid by ${r.method}` : '', pad, 21, grey);
      if (o.showCashier && r.cashier) put(`Served by ${r.cashier}`, W - pad, 21, grey, 400, 'right');
      y += 34;
    }
    y += 10;
    put('ITEM', pad, 16, grey, 800); put('QTY', colQty, 16, grey, 800, 'right'); put('PRICE', colPrice, 16, grey, 800, 'right'); put('AMOUNT', colAmount, 16, grey, 800, 'right');
    y += 14; rule('#000000', false, 2); y += 4;
    items(62, 26, false, '#DDDDDD');
    rule('#000000', false, 2); y += 56;
    c.strokeStyle = B.accent; c.lineWidth = 3; c.beginPath(); c.roundRect(pad - 6, y - 40, W - pad * 2 + 12, 74, 10); c.stroke();
    put('TOTAL', pad + 14, 24, ink, 800); put(r.total, colAmount - 14, 40, ink, 800, 'right'); y += 66;
    put('Paid at sale', pad, 24, grey); put(r.paid, colAmount, 24, ink, 700, 'right'); y += 38;
    if (r.balance) { put('Balance still owed', pad, 24, '#000000', 800); put(r.balance, colAmount, 26, '#000000', 800, 'right'); y += 38; }
    y += 14;
    // A stamp, tilted a little like an ink stamp.
    c.save(); c.translate(W - pad - 100, y + 30); c.rotate(-0.16);
    c.strokeStyle = r.status === 'paid' ? B.accent : '#A12A1D'; c.fillStyle = c.strokeStyle; c.lineWidth = 5;
    font(34, 800); const sw = c.measureText(statusLabel).width + 34;
    c.beginPath(); c.roundRect(-sw / 2, -32, sw, 62, 8); c.stroke(); c.textAlign = 'center'; c.fillText(statusLabel, 0, 12); c.restore();
    if (o.footer.trim()) { for (const l of wrap(o.footer.trim(), W - pad * 2 - 220, 22, 600, SERIF, 2)) { put(l, pad, 22, ink, 600, 'left', SERIF); y += 30; } }
    y = Math.max(y, y); y += 56;
    put('Sent with BizBook', W / 2, 16, '#888888', 400, 'center'); y += 40;
  } else {
    // Receipt slip: narrow, like a till roll.
    y = 56;
    if (logo) { logoAt((W - 88) / 2, 30, 88, true); y = 30 + 88 + 38; }
    for (const l of wrap(r.shop.toUpperCase(), W - pad * 2, 29, 700)) { put(l, W / 2, 29, '#000', 700, 'center'); y += 36; }
    for (const l of contact) { put(l, W / 2, 19, '#333', 400, 'center'); y += 26; }
    y += 8; put('* * * * * * * * * * * * *', W / 2, 18, '#000', 400, 'center'); y += 34;
    put(r.date, pad, 20, '#000'); y += 28;
    if (o.showNumber) { put(`Receipt ${r.number}`, pad, 20, '#000'); y += 28; }
    if (r.customer) { put(`Customer: ${r.customer}`, pad, 20, '#000', 700); y += 28; }
    if (o.showCashier && r.cashier) { put(`Served by: ${r.cashier}`, pad, 20, '#000'); y += 28; }
    y += 2; rule('#000', true); y += 32;
    put('QTY  ITEM', pad, 17, '#000', 700); put('AMOUNT', W - pad, 17, '#000', 700, 'right'); y += 14; rule('#000', true); y += 32;
    for (const l of r.lines) {
      const names = wrap(l.name, W - pad * 2 - 150, 21, 400, MONO);
      put(`${String(l.qty).padEnd(3)} ${names[0]}`, pad, 21, '#000'); put(l.amount, W - pad, 21, '#000', 700, 'right'); y += 28;
      if (names[1]) { put(`    ${names[1]}`, pad, 21, '#000'); y += 28; }
      put(`    @ ${l.unit}`, pad, 17, '#555'); y += 34;
    }
    y -= 4; rule('#000', true); y += 40;
    put('TOTAL', pad, 28, '#000', 700); put(r.total, W - pad, 32, '#000', 700, 'right'); y += 36;
    put('Paid', pad, 20, '#000'); put(r.paid, W - pad, 20, '#000', 700, 'right'); y += 28;
    if (r.balance) { put('BALANCE DUE', pad, 21, '#000', 700); put(r.balance, W - pad, 22, '#000', 700, 'right'); y += 30; }
    if (r.method) { put(`Paid by ${r.method}`, pad, 18, '#333'); y += 26; }
    y += 6; rule('#000', true); y += 38;
    put(`*** ${statusLabel} ***`, W / 2, 24, '#000', 700, 'center'); y += 38;
    if (o.footer.trim()) { for (const l of wrap(o.footer.trim(), W - pad * 2, 19, 400, MONO, 2)) { put(l, W / 2, 19, '#000', 400, 'center'); y += 26; } }
    put('Sent with BizBook', W / 2, 15, '#666', 400, 'center'); y += 44;
  }

  // Lay the paper on a soft background with a shadow; a slip gets torn edges.
  const contentH = Math.ceil(y);
  const m = 30;
  const out = document.createElement('canvas');
  out.width = W + m * 2;
  out.height = contentH + m * 2;
  const g = out.getContext('2d')!;
  g.fillStyle = '#ECE9E0';
  g.fillRect(0, 0, out.width, out.height);
  const paper = () => {
    g.beginPath();
    if (slip) {
      const t = 12;
      g.moveTo(m, m);
      for (let x = m; x < m + W; x += t * 2) { g.lineTo(x + t, m + t * 0.7); g.lineTo(x + t * 2, m); }
      g.lineTo(m + W, m + contentH);
      for (let x = m + W; x > m; x -= t * 2) { g.lineTo(x - t, m + contentH - t * 0.7); g.lineTo(x - t * 2, m + contentH); }
      g.closePath();
    } else {
      g.roundRect(m, m, W, contentH, fmt === 'modern' ? 36 : 10);
    }
  };
  g.save();
  g.shadowColor = 'rgba(29,42,34,0.28)'; g.shadowBlur = 26; g.shadowOffsetY = 10;
  g.fillStyle = '#ffffff'; paper(); g.fill();
  g.restore();
  g.save(); paper(); g.clip(); g.drawImage(sheet, m, m); g.restore();
  const blob = await new Promise<Blob | null>((done) => out.toBlob(done, 'image/png'));
  if (!blob) throw new Error('The receipt picture could not be made.');
  return new File([blob], 'receipt.png', { type: 'image/png' });
}
