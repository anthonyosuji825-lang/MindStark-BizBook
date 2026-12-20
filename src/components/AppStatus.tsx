import { useState, useSyncExternalStore } from 'react';
import { applyUpdate, updateReady, watchUpdate } from '../lib/appUpdate';

/**
 * Floats at the top of every screen when a new version of the app is waiting.
 * (Offline and sync status stay in the dashboard header, where they have always been.)
 */
export default function AppStatus() {
  const update = useSyncExternalStore(watchUpdate, updateReady);
  const [later, setLater] = useState(false);
  const [updating, setUpdating] = useState(false);

  if (!update || later) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))] lg:bottom-0 lg:top-auto lg:justify-end lg:px-6 lg:pb-6 lg:pt-0">
      <div role="alertdialog" aria-label="A new version is ready"
        className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-[18px] border border-[#E4DFCF] bg-[#FFFDF8] p-3 pl-4 text-[#1D2A22] shadow-[0_18px_40px_-16px_rgba(0,0,0,0.5)] dark:border-[#2A3A30] dark:bg-[#18221C] dark:text-[#E6EFE9]">
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" /></svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-extrabold leading-tight">A new version is ready</span>
          <span className="block text-[12.5px] text-[#6A6F62] dark:text-[#9FAEA4]">Takes a second. Your records stay safe.</span>
        </span>
        <button type="button" onClick={() => setLater(true)} disabled={updating}
          className="min-h-10 rounded-full px-3 text-[13px] font-bold text-[#6A6F62] disabled:opacity-50 dark:text-[#9FAEA4]">Later</button>
        <button type="button" disabled={updating} onClick={() => { setUpdating(true); applyUpdate(); }}
          className="min-h-10 rounded-full bg-gradient-to-br from-[#14653A] to-[#0F4A2C] px-4 text-[13px] font-extrabold text-white disabled:opacity-70">
          {updating ? 'Updating…' : 'Update'}
        </button>
      </div>
    </div>
  );
}
