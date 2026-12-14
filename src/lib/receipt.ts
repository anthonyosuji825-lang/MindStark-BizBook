import { whatsappLink } from '../db/debts';
import { db } from '../db/db';
import { formatNaira } from '../db/money';
import { whatsappShareLink } from '../db/summary';
import type { Sale } from '../db/types';

export interface Receipt {
  shop: string;
  logo: string | null;
  contact: string[];
  date: string;
  lines: [string, string][];
  totals: [string, string][];
  customerPhone: string | null;
}

export async function loadReceipt(sale: Sale): Promise<Receipt> {
  const business = await db.businesses.get(sale.business_id);
  const rows = await db.sale_lines.where('sale_id').equals(sale.id).toArray();
  const items = await db.items.bulkGet(rows.map((r) => r.item_id));
  const payments = await db.payments.where('business_id').equals(sale.business_id)
    .filter((p) => p.sale_id === sale.id && !p.deleted_at).toArray();
  const paid = payments.reduce((sum, p) => sum + p.amount_kobo, 0);
  const customer = sale.customer_id ? await db.customers.get(sale.customer_id) : undefined;
  const totals: [string, string][] = [['Total', formatNaira(sale.total_kobo)], ['Paid at sale', formatNaira(paid)]];
  if (paid < sale.total_kobo) totals.push(['Balance from this sale', formatNaira(sale.total_kobo - paid)]);
  return {
    shop: business?.name ?? 'Receipt',
    logo: business?.logo ?? null,
    contact: [business?.phone, business?.address].filter((v): v is string => !!v),
    date: new Date(sale.created_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }),
    lines: rows.map((r, i) => [`${r.quantity} × ${items[i]?.name ?? 'Item'}`, formatNaira(r.line_total_kobo)]),
    totals,
    customerPhone: customer?.phone ?? null,
  };
}

export function receiptLink(r: Receipt): string {
  const text = [
    `*${r.shop}*`, ...r.contact, r.date, '',
    ...r.lines.map(([a, b]) => `${a}: ${b}`), '',
    ...r.totals.map(([a, b]) => `${a}: ${b}`), '',
    'Thank you for your patronage.', 'Sent with BizBook',
  ].join('\n');
  return (r.customerPhone && whatsappLink(r.customerPhone, text)) || whatsappShareLink(text);
}

/** Draws the receipt, with the shop's logo, as a picture. */
export async function receiptImage(r: Receipt): Promise<File> {
  const logo = r.logo ? await createImageBitmap(await (await fetch(r.logo)).blob()) : null;
  const top = logo ? 190 : 60;
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = top + 260 + (r.contact.length + r.lines.length + r.totals.length) * 46;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  if (logo) c.drawImage(logo, 300, 40, 120, 120);
  c.fillStyle = '#132019';
  let y = top;
  const centre = (text: string, font: string) => {
    c.font = font;
    c.textAlign = 'center';
    c.fillText(text, 360, y, 640);
    y += 46;
  };
  const row = ([a, b]: [string, string], font: string) => {
    c.font = font;
    c.textAlign = 'left';
    c.fillText(a, 40, y, 420);
    c.textAlign = 'right';
    c.fillText(b, 680, y, 200);
    y += 46;
  };
  centre(r.shop, '800 36px sans-serif');
  for (const line of [...r.contact, r.date]) centre(line, '24px sans-serif');
  y += 20;
  for (const line of r.lines) row(line, '26px sans-serif');
  c.fillRect(40, y - 30, 640, 2);
  y += 20;
  for (const total of r.totals) row(total, '800 28px sans-serif');
  y += 20;
  centre('Thank you for your patronage.', '24px sans-serif');
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('The receipt picture could not be made.');
  return new File([blob], 'receipt.png', { type: 'image/png' });
}
