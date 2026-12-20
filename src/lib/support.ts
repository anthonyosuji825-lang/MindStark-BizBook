/** Fill in SUPPORT_WHATSAPP (digits only, with country code, e.g. '2348012345678') and the Help screen shows a Chat button. */
export const SUPPORT_WHATSAPP = '';
export const COMPANY = 'BizBook';
export const LEGAL_UPDATED = '20 December 2026';

export function supportLink(message: string): string | null {
  const n = SUPPORT_WHATSAPP.replace(/\D/g, '');
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(message)}` : null;
}
