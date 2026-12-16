import { useState } from 'react';
import { db } from '../db/db';
import { formatNaira } from '../db/money';
import type { Sale } from '../db/types';
import { voidSale } from '../db/voidSale';
import ReceiptButtons from './ReceiptButtons';
import { useLive } from '../lib/useBusinessData';

export default function SaleSheet({ sale, cancelled, canCancel, onClose }: {
  sale: Sale; cancelled: boolean; canCancel: boolean; onClose: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const lines = useLive(async () => {
    const rows = await db.sale_lines.where('sale_id').equals(sale.id).toArray();
    const items = await db.items.bulkGet(rows.map((r) => r.item_id));
    return rows.map((r, i) => ({ ...r, name: items[i]?.name ?? 'Item' }));
  }, [], [sale.id]);

  async function cancelSale() {
    try {
      await voidSale(sale);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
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
        {cancelled ? <p>This sale was cancelled.</p> : (
          <>
            <ReceiptButtons sale={sale} />
            {canCancel && confirm && <p>Cancel this sale? Stock and payment taken at the sale will be reversed.</p>}
            {canCancel && <button type="button" onClick={() => (confirm ? void cancelSale() : setConfirm(true))}
              className="rounded-2xl border border-red-700 bg-white p-3 font-semibold text-red-800">
              {confirm ? 'Yes, cancel the sale' : 'Cancel this sale'}
            </button>}
          </>
        )}
        <button type="button" onClick={onClose} className="min-h-11 underline">Close</button>
      </div>
    </div>
  );
}
