import { useEffect, useState } from 'react';
import type { Sale } from '../db/types';
import { loadReceipt, receiptImage, receiptLink, type Receipt } from '../lib/receipt';

export default function ReceiptButtons({ sale }: { sale: Sale }) {
  // Made in advance: phones only allow sharing straight from a tap.
  const [ready, setReady] = useState<{ receipt: Receipt; file: File | null }>();

  useEffect(() => {
    let live = true;
    void loadReceipt(sale).then(async (receipt) => {
      const file = await receiptImage(receipt).catch(() => null);
      if (live) setReady({ receipt, file });
    });
    return () => { live = false; };
  }, [sale]);

  if (!ready) return <p>Preparing receipt…</p>;
  const { receipt, file } = ready;

  function shareImage() {
    if (!file) return;
    if (navigator.canShare?.({ files: [file] })) {
      // Closing the share panel rejects the promise; nothing to do then.
      navigator.share({ files: [file] }).catch(() => {});
      return;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <>
      <a href={receiptLink(receipt)} target="_blank" rel="noreferrer"
        className="rounded-2xl bg-[#14653A] p-3 text-center font-semibold text-white">
        Send receipt on WhatsApp
      </a>
      {file && (
        <button type="button" onClick={shareImage}
          className="rounded-2xl border border-[#14653A] bg-white p-3 font-semibold text-green-800">
          Share or save receipt picture
        </button>
      )}
    </>
  );
}
