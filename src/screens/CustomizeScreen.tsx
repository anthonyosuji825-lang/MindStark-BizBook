import { useEffect, useMemo, useState } from 'react';
import Logo from '../components/Logo';
import PageHeader from '../components/PageHeader';
import { Block, Glyph, Group, IconDisc, Row, Switch, type GlyphName } from '../components/SettingsUI';
import { db, saveRow } from '../db/db';
import type { Business } from '../db/types';
import { brandOf, DEFAULT_BRAND, isHex, SWATCHES } from '../lib/brand';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, PRIMARY } from '../lib/ledgerStyle';
import { toSmallImage } from '../lib/logo';
import { receiptImage, type Receipt } from '../lib/receipt';
import { FOOTER_MAX, FORMATS, receiptOptionsOf, type ReceiptOptions } from '../lib/receiptOptions';

export default function CustomizeScreen({ business, onBack }: { business: Business; onBack: () => void }) {
  const [color, setColor] = useState((isHex(business.brand_color) ? business.brand_color : DEFAULT_BRAND).toUpperCase());
  const [logo, setLogo] = useState<string | null>(business.logo ?? null);
  const [options, setOptions] = useState<ReceiptOptions>(() => receiptOptionsOf(business));
  const [preview, setPreview] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const brand = useMemo(() => brandOf({ brand_color: color }), [color]);

  const saved = JSON.stringify([(isHex(business.brand_color) ? business.brand_color : DEFAULT_BRAND).toUpperCase(), business.logo ?? null, receiptOptionsOf(business)]);
  const changed = JSON.stringify([color, logo, options]) !== saved;
  const set = <K extends keyof ReceiptOptions>(k: K, v: ReceiptOptions[K]) => { setOptions((o) => ({ ...o, [k]: v })); setNote(''); };

  // The preview is drawn from a made-up sale, using the choices as they are right now.
  useEffect(() => {
    let live = true;
    let url = '';
    const timer = setTimeout(() => {
      const sample: Receipt = {
        shop: business.name, logo, contact: [business.phone, business.address].filter((v): v is string => !!v),
        date: new Date().toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }), number: '#A3F9C1',
        cashier: 'Cashier', customer: 'Ngozi',
        lines: [{ qty: 2, name: 'Peak milk', unit: '₦900', amount: '₦1,800' }, { qty: 1, name: 'Sugar 1kg', unit: '₦1,800', amount: '₦1,800' }],
        total: '₦3,600', paid: '₦2,000', balance: '₦1,600', status: 'part', method: 'Cash',
        customerPhone: null, brand, options,
      };
      void receiptImage(sample).then((file) => {
        if (!live) return;
        url = URL.createObjectURL(file);
        setPreview((old) => { if (old) URL.revokeObjectURL(old); return url; });
      }).catch(() => {});
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [business.name, business.phone, business.address, logo, brand, options]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function pickLogo(file: File | undefined) {
    if (!file) return;
    try { setLogo(await toSmallImage(file)); setNote(''); } catch { setNote('That picture could not be opened. Try another one.'); }
  }

  async function save() {
    setBusy(true);
    try {
      await db.transaction('rw', [db.businesses, db.outbox], () => saveRow('businesses', {
        ...business, logo, brand_color: color === DEFAULT_BRAND ? null : color,
        receipt_options: options as unknown as Record<string, unknown>,
      }));
      setNote('Saved. Your receipts and reports now use these choices.');
    } finally {
      setBusy(false);
    }
  }

  const toggles: [keyof ReceiptOptions, GlyphName, string, string][] = [
    ['showLogo', 'camera', 'Show my logo', 'At the top of each receipt'],
    ['showContact', 'phone', 'Show phone and address', 'So customers can reach you'],
    ['showNumber', 'doc', 'Show a receipt number', 'Easy to find the sale again'],
    ['showCashier', 'user', 'Show who served the customer', 'The name of the person who made the sale'],
  ];

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-32 lg:max-w-5xl lg:p-8 lg:pb-10">
      <PageHeader title="Customize" onBack={onBack} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px] lg:items-start [&>*]:min-w-0">
        <div className="order-2 flex flex-col gap-5 lg:order-1">
          <Group title="Brand">
            <Block>
              <p className="font-extrabold">Brand colour</p>
              <p className={`-mt-2 text-[13px] ${MUTED}`}>Used on receipts and on the header and charts of your PDF reports.</p>
              <div className="grid grid-cols-6 gap-2.5" role="radiogroup" aria-label="Brand colour">
                {SWATCHES.map((s) => (
                  <button key={s.hex} type="button" role="radio" aria-checked={color === s.hex} aria-label={s.name} title={s.name}
                    onClick={() => { setColor(s.hex); setNote(''); }}
                    className={`flex aspect-square items-center justify-center rounded-full text-white transition active:scale-95 ${color === s.hex ? 'ring-[3px] ring-offset-2 ring-[#1D2A22] ring-offset-[#FFFDF8] dark:ring-white dark:ring-offset-[#18221C]' : ''}`}
                    style={{ background: s.hex }}>
                    {color === s.hex && <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                  </button>
                ))}
              </div>
              <label className="flex min-h-12 items-center gap-3 rounded-2xl border border-[#E4DFCF] px-3 dark:border-[#2A3A30]">
                <input type="color" value={color} onChange={(e) => { setColor(e.target.value.toUpperCase()); setNote(''); }}
                  aria-label="Pick any colour" className="size-8 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0" />
                <span className="flex-1 font-semibold">Pick any colour</span>
                <span className={`font-mono text-[13px] ${MUTED}`}>{color}</span>
              </label>
              {brand.adjusted && <p className="text-[13px] text-[#7A4B00] dark:text-[#F6CB4F]">That colour is very light, so it was made a little darker to keep white text easy to read.</p>}
            </Block>
            <Row icon={<IconDisc><Glyph name="camera" /></IconDisc>} title="Business logo" sub="Shown on receipts and reports"
              trailing={<Logo business={{ ...business, logo }} size="size-11" />} />
            <Block>
              <div className="grid grid-cols-2 gap-2">
                <label className={`${GHOST} flex cursor-pointer items-center justify-center`}>
                  {logo ? 'Change logo' : 'Choose a logo'}
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => void pickLogo(e.target.files?.[0])} />
                </label>
                <button type="button" disabled={!logo} onClick={() => { setLogo(null); setNote(''); }} className={`${GHOST} disabled:opacity-50`}>Remove logo</button>
              </div>
            </Block>
          </Group>

          <Group title="Receipt style">
            <Block>
              <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Receipt style">
                {FORMATS.map((f) => (
                  <button key={f.key} type="button" role="radio" aria-checked={options.format === f.key} onClick={() => set('format', f.key)}
                    className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition active:scale-[0.99] ${options.format === f.key
                      ? 'border-[#14653A] bg-[#14653A]/[0.07] ring-1 ring-[#14653A] dark:border-[#8FD6AC] dark:ring-[#8FD6AC]'
                      : 'border-[#E4DFCF] dark:border-[#2A3A30]'}`}>
                    <span aria-hidden="true" className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${options.format === f.key ? 'border-[#14653A] dark:border-[#8FD6AC]' : 'border-[#B9C6B8]'}`}>
                      {options.format === f.key && <span className="size-2.5 rounded-full bg-[#14653A] dark:bg-[#8FD6AC]" />}
                    </span>
                    <span>
                      <span className="block font-extrabold">{f.name}</span>
                      <span className={`block text-[13px] leading-snug ${MUTED}`}>{f.note}</span>
                    </span>
                  </button>
                ))}
              </div>
            </Block>
          </Group>

          <Group title="Receipt details">
            {toggles.map(([key, glyph, title, sub]) => (
              <Row key={key} icon={<IconDisc><Glyph name={glyph} /></IconDisc>} title={title} sub={sub} onClick={() => set(key, !options[key] as never)}
                trailing={<Switch on={Boolean(options[key])} />} />
            ))}
            <Block>
              <label className="flex flex-col gap-1.5 font-semibold">Message at the bottom
                <input value={options.footer} maxLength={FOOTER_MAX} onChange={(e) => set('footer', e.target.value)}
                  placeholder="Thank you for your patronage." className={FIELD} />
                <span className={`text-[12px] font-normal ${MUTED}`}>{options.footer.length} of {FOOTER_MAX} letters. Leave it empty to show nothing.</span>
              </label>
            </Block>
          </Group>

          {note && <p role="status" className={NOTE_OK}>{note}</p>}
        </div>

        <aside className="order-1 flex flex-col gap-3 lg:sticky lg:top-6 lg:order-2">
          <p className={`px-1 ${EYEBROW}`}>Preview</p>
          <div className={`${CARD} overflow-hidden`}>
            <div className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: brand.primary }}>
              <Logo business={{ ...business, logo }} size="size-9" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-extrabold leading-tight">{business.name}</span>
                <span className="block text-[11px] font-bold tracking-[0.14em]" style={{ color: brand.soft }}>BUSINESS REPORT</span>
              </span>
            </div>
            <div className="max-h-[360px] overflow-y-auto bg-[#EFEDE6] p-3 dark:bg-[#0F1511] lg:max-h-[520px]">
              {preview ? <img src={preview} alt="Preview of a receipt" className="mx-auto w-full max-w-[300px] rounded-md bg-white shadow-[0_6px_18px_-8px_rgba(0,0,0,0.35)]" />
                : <p className={`py-10 text-center ${MUTED}`}>Preparing preview…</p>}
            </div>
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E4DFCF] bg-[#FFFDF8]/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur dark:border-[#2A3A30] dark:bg-[#18221C]/95 lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        <div className="mx-auto flex max-w-sm gap-2 lg:max-w-none">
          <button type="button" disabled={busy || !changed} onClick={() => void save()} className={`${PRIMARY} flex-1 disabled:opacity-50`}>Save changes</button>
          <button type="button" onClick={() => { setColor(DEFAULT_BRAND); setOptions(receiptOptionsOf({})); setNote(''); }} className={`${GHOST} px-4`}>Reset</button>
        </div>
      </div>
    </main>
  );
}
