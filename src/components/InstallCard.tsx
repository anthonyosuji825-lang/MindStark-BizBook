import { useEffect, useState } from 'react';
import Icon from './Icon';
import { canInstall, install, isInstalled, isIphone, watchInstall } from '../lib/install';
import { db } from '../db/db';
import { useLive } from '../lib/useBusinessData';
import { CARD, MUTED } from '../lib/ledgerStyle';
import type { Uuid } from '../db/types';

const KEY = 'bb_install_dismissed';
const quiet = (): boolean => {
  try {
    const t = Number(localStorage.getItem(KEY));
    return t > 0 && Date.now() - t < 30 * 86_400_000;
  } catch {
    return false;
  }
};

/** A one-time offer to put BizBook on the home screen. Shown after the first sale, and again after 30 days if dismissed. */
export default function InstallCard({ businessId, className = '' }: { businessId: Uuid; className?: string }) {
  const [, redraw] = useState(0);
  useEffect(() => watchInstall(() => redraw((n) => n + 1)), []);
  const [hidden, setHidden] = useState(quiet);
  const sales = useLive<number>(() => db.sales.where('business_id').equals(businessId).count(), 0, [businessId]);

  const phone = isIphone();
  if (hidden || sales < 1 || isInstalled() || (!canInstall() && !phone)) return null;

  const dismiss = () => {
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* storage blocked: it just shows again next time */ }
    setHidden(true);
  };

  return (
    <section aria-label="Install BizBook" className={`${CARD} flex flex-wrap items-center gap-x-3.5 gap-y-3 p-3.5 ${className}`}>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name="download" /></span>
      <span className="min-w-[11rem] flex-1">
        <span className="block font-bold">Install BizBook</span>
        <span className={`block text-[13px] leading-snug ${MUTED}`}>
          {canInstall() ? 'Open it from your home screen like any app, even with no internet.' : 'Tap the Share button, then Add to Home Screen.'}
        </span>
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1">
        <button type="button" onClick={dismiss} className={`min-h-10 rounded-full px-3 text-[13px] font-bold ${MUTED}`}>Not now</button>
        {canInstall() && (
          <button type="button" onClick={() => void install()} className="min-h-10 rounded-full bg-gradient-to-br from-[#14653A] to-[#0F4A2C] px-4 text-[13px] font-extrabold text-white">Install</button>
        )}
      </span>
    </section>
  );
}
