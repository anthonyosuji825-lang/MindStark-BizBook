import { useState } from 'react';
import { db } from '../db/db';
import { formatNaira } from '../db/money';
import type { Sale } from '../db/types';
import { voidSale } from '../db/voidSale';
import { restoredFrom } from '../db/archive';
import ReceiptButtons from './ReceiptButtons';
import { useLive } from '../lib/useBusinessData';

export default function SaleSheet({ sale, cancelled, canCancel, onClose }: {
  sale: Sale; cancelled: boolean; canCancel: boolean; onClose: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [reason, setReason] = useState('');
  const [goodsBack, setGoodsBack] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const why = useLive(async () => (await db.sales.where('business_id').equals(sale.business_id)
    .filter((s) => s.reverses_id === sale.id && !s.deleted_at).first())?.note ?? null, null as string | null, [sale.id, cancelled]);
  const restored = restoredFrom(sale);
  const lines = useLive(async () => {
    const rows = await db.sale_lines.where('sale_id').equals(sale.id).toArray();
    const items = await db.items.bulkGet(rows.map((r) => r.item_id));
    return rows.map((r, i) => ({ ...r, name: items[i]?.name ?? 'Item' }));
  }, [], [sale.id]);

  async function cancelSale() {
    setBusy(true);
    setError('');
    try {
      await voidSale(sale, { reason, returnStock: goodsBack });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Sale details" onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 lg:items-center">
      <div onClick={(e) => e.stopPropagation()}
        className="flex max-h-[75vh] w-full max-w-sm flex-col gap-3 overflow-y-auto rounded-t-3xl bg-white p-4 lg:rounded-3xl">
        <h2 className="text-lg font-semibold">{new Date(sale.created_at).toLocaleString('en-NG')}</h2>
        {lines.map((l) => (
          <p key={l.id} className="flex justify-between gap-3">
            <span>{l.quantity} × {l.name}</span><span>{formatNaira(l.line_total_kobo)}</span>
          </p>
        ))}
        <p className="flex justify-between border-t border-[#E3EAE1] pt-2 font-extrabold">
          <span>Total</span><span>{formatNaira(sale.total_kobo)}</span>
        </p>
        {error && <p role="alert" className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
        {restored && (
          <p className="rounded-2xl bg-[#E6F2E9] p-3 text-[14px] text-[#14653A]">
            <span className="font-bold">Restored from the Archive.</span>{restored.note ? ` ${restored.note}` : ''}
          </p>
        )}
        {cancelled ? (
          <div className="rounded-2xl bg-[#FFF4DC] p-3 text-[14px] text-[#7A4B00]">
            <p className="font-bold">This sale was cancelled and is in the Archive.</p>
            <p className="mt-1">{why ? `Why: ${why}` : 'No reason was recorded.'}</p>
          </div>
        ) : (
          <>
            <ReceiptButtons sale={sale} />
            {canCancel && confirm && (
              <div className="flex flex-col gap-3 rounded-2xl border border-[#E4DFCF] p-3">
                <p className="text-[14px]">It will stop counting in your sales, profit, stock and the customer's debt. It goes to the Archive, and you can restore it later.</p>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold">Why is it being cancelled?</span>
                  <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer returned the goods"
                    className="h-12 w-full rounded-[12px] border border-[#B9C6B8] bg-white px-3 text-[16px] outline-none focus:border-[#14653A] focus:ring-4 focus:ring-[#14653A]/15" />
                </label>
                <label className="flex min-h-11 items-center gap-3 text-[14px]">
                  <input type="checkbox" checked={goodsBack} onChange={(e) => setGoodsBack(e.target.checked)} className="size-5 accent-[#14653A]" />
                  The goods came back to stock
                </label>
              </div>
            )}
            {canCancel && (
              <div className="flex gap-2">
                <button type="button" disabled={busy || (confirm && reason.trim().length < 3)}
                  onClick={() => (confirm ? void cancelSale() : setConfirm(true))}
                  className="min-h-12 flex-1 rounded-2xl border border-red-700 bg-white p-3 font-semibold text-red-800 disabled:opacity-50">
                  {confirm ? (busy ? 'Cancelling…' : 'Cancel the sale') : 'Cancel this sale'}
                </button>
                {confirm && <button type="button" onClick={() => { setConfirm(false); setReason(''); }} className="min-h-12 rounded-2xl border border-[#B9C6B8] bg-white px-4 font-semibold">Keep it</button>}
              </div>
            )}
          </>
        )}
        <button type="button" onClick={onClose} className="min-h-11 underline">Close</button>
      </div>
    </div>
  );
}
