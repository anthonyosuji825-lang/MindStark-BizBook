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
  { key: 'modern', name: 'Modern', note: 'Coloured header with your logo. Best for sharing on WhatsApp.' },
  { key: 'simple', name: 'Simple', note: 'Plain black and white. Saves ink when printed.' },
  { key: 'thermal', name: 'Receipt slip', note: 'Narrow, like a till roll. Looks right on a small printer.' },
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
