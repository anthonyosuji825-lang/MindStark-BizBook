import type { Kobo } from './types';

/** "1,250.50" or "1250.5" -> 125050 kobo. Returns null if the text is not a valid amount. */
export function nairaToKobo(input: string | number): Kobo | null {
  const text = String(input).replace(/[₦,\s]/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(text)) return null;
  const [whole, frac = ''] = text.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

/** 125050 -> "₦1,250.50". Whole-naira amounts drop the decimals: 125000 -> "₦1,250". */
export function formatNaira(kobo: Kobo): string {
  const negative = kobo < 0;
  const abs = Math.abs(kobo);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const wholeText = whole.toLocaleString('en-NG');
  const body = frac === 0 ? wholeText : `${wholeText}.${String(frac).padStart(2, '0')}`;
  return `${negative ? '-' : ''}₦${body}`;
}

/** Line total = quantity x unit price, rounded to the nearest kobo. */
export function lineTotal(quantity: number, unitPriceKobo: Kobo): Kobo {
  return Math.round(quantity * unitPriceKobo);
}

/**
 * Weighted-average cost per BASE unit after a purchase.
 * Example: 10 on hand at 100 kobo, buy 10 at 120 kobo -> 110 kobo each.
 */
export function weightedAverageCost(
  onHandQty: number,
  currentCostKobo: Kobo | null,
  boughtQty: number,
  boughtUnitCostKobo: Kobo,
): Kobo {
  const have = Math.max(onHandQty, 0);
  if (have === 0 || currentCostKobo === null) return boughtUnitCostKobo;
  return Math.round(
    (have * currentCostKobo + boughtQty * boughtUnitCostKobo) / (have + boughtQty),
  );
}