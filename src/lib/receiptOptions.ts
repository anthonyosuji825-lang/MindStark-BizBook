export type ReceiptFormat = 'modern' | 'simple' | 'thermal';

export interface ReceiptOptions {
  format: ReceiptFormat;
  showLogo: boolean;
  showContact: boolean;
  showNumber: boolean;
  showCashier: boolean;
  footer: string;
}

export const DEFAULT_RECEIPT: ReceiptOptions = {
  format: 'modern', showLogo: true, showContact: true, showNumber: true, showCashier: false,
  footer: 'Thank you for your patronage.',
};

export const FOOTER_MAX = 80;

export const FORMATS: { key: ReceiptFormat; name: string; note: string }[] = [
  { key: 'modern', name: 'Modern', note: 'Coloured header with your logo, a paid or owing tag and an itemised table. Best for WhatsApp.' },
  { key: 'simple', name: 'Classic', note: 'Formal and plain, with a stamp. Prints well and saves ink.' },
  { key: 'thermal', name: 'Receipt slip', note: 'Narrow with torn edges, like a till roll. Black and white.' },
];

/** The saved choices, with anything missing or odd filled in from the defaults. */
export function receiptOptionsOf(business: { receipt_options?: unknown }): ReceiptOptions {
  const o = (business.receipt_options ?? {}) as Partial<ReceiptOptions>;
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  return {
    format: o.format === 'simple' || o.format === 'thermal' || o.format === 'modern' ? o.format : DEFAULT_RECEIPT.format,
    showLogo: bool(o.showLogo, DEFAULT_RECEIPT.showLogo),
    showContact: bool(o.showContact, DEFAULT_RECEIPT.showContact),
    showNumber: bool(o.showNumber, DEFAULT_RECEIPT.showNumber),
    showCashier: bool(o.showCashier, DEFAULT_RECEIPT.showCashier),
    footer: typeof o.footer === 'string' ? o.footer.slice(0, FOOTER_MAX) : DEFAULT_RECEIPT.footer,
  };
}
