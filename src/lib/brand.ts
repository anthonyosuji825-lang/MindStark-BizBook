/** A business's colours. Anyone who has not picked one keeps the BizBook green. */
export const DEFAULT_BRAND = '#0F4A2C';

export const SWATCHES: { name: string; hex: string }[] = [
  { name: 'Forest green', hex: '#0F4A2C' }, { name: 'Emerald', hex: '#047857' }, { name: 'Teal', hex: '#0F766E' },
  { name: 'Blue', hex: '#1D4ED8' }, { name: 'Navy', hex: '#1E3A8A' }, { name: 'Purple', hex: '#7E22CE' },
  { name: 'Plum', hex: '#86198F' }, { name: 'Rose', hex: '#BE185D' }, { name: 'Red', hex: '#B91C1C' },
  { name: 'Orange', hex: '#C2410C' }, { name: 'Gold', hex: '#A16207' }, { name: 'Slate', hex: '#334155' },
];

type Rgb = [number, number, number];
const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const toHex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as Rgb;
const luminance = ([r, g, b]: Rgb) => {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

export interface Brand {
  primary: string;      // headers and big accents. Always dark enough for white text.
  accent: string;       // lines, bars and links on white paper
  tint: string;         // a pale wash of the colour
  soft: string;         // light text that sits on the primary colour
  primaryRgb: Rgb; accentRgb: Rgb; tintRgb: Rgb; softRgb: Rgb;
  adjusted: boolean;    // true when the chosen colour was too light and was darkened
}

export function brandOf(business: { brand_color?: string | null }): Brand {
  const chosen = isHex(business.brand_color) ? business.brand_color.toUpperCase() : DEFAULT_BRAND;
  let p = toRgb(chosen);
  let adjusted = false;
  // White text must stay readable, so a very light colour is darkened.
  while (luminance(p) > 0.3) { p = mix(p, [0, 0, 0], 0.15); adjusted = true; }
  const isDefault = chosen === DEFAULT_BRAND;
  const accent: Rgb = isDefault ? [20, 101, 58] : mix(p, [255, 255, 255], 0.08);
  const tint: Rgb = isDefault ? [230, 242, 233] : mix(p, [255, 255, 255], 0.9);
  const soft: Rgb = isDefault ? [207, 231, 215] : mix(p, [255, 255, 255], 0.78);
  return { primary: toHex(p), accent: toHex(accent), tint: toHex(tint), soft: toHex(soft),
    primaryRgb: p, accentRgb: accent, tintRgb: tint, softRgb: soft, adjusted };
}
