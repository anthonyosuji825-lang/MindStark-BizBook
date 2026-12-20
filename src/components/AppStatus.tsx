import { useEffect, useState, useSyncExternalStore } from 'react';
import { applyUpdate, updateReady, watchUpdate } from '../lib/appUpdate';

const PILL = 'pointer-events-none flex max-w-full items-center gap-2.5 rounded-full border px-4 py-2.5 text-[13px] font-bold shadow-[0_10px_24px_-12px_rgba(0,0,0,0.45)]';

/** Floats at the top of every screen: offline notice, "back online", and "a new version is ready". */
export default function AppStatus() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [back, setBack] = useState(false);
  const update = useSyncExternalStore(watchUpdate, updateReady);
  const [later, setLater] = useState(false);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    let timer: number | undefined;
    const on = () => {
      setOnline(true);
      setBack(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setBack(false), 3500);
    };
    const off = () => {
      window.clearTimeout(timer);
      setBack(false);
      setOnline(false);
    };
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      window.clearTimeout(timer);
    };
  }, []);

  const showUpdate = update && !later;
  if (online && !back && !showUpdate) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex flex-col items-center gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] lg:bottom-0 lg:top-auto lg:items-end lg:px-6 lg:pb-6 lg:pt-0">
      {!online && (
        <p role="status" aria-label="You are offline. Everything is saved on this phone." title="Everything is saved on this phone and sent when you are back online." className={`${PILL} border-[#E6C36A] bg-[#FFF6DC] text-[#6B4700] dark:border-[#6B5320] dark:bg-[#2E2610] dark:text-[#FFD27A]`}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
            <path d="M3 3l18 18M8.5 8.9A10 10 0 0 0 2.5 11.5M5.6 12.6A6.5 6.5 0 0 1 9.8 10.7M12 20h.01M16.4 12.7A6.5 6.5 0 0 1 18.4 13.6M10.7 6.1A10 10 0 0 1 21.5 11.5" />
          </svg>
          <span>Offline</span>
        </p>
      )}
      {online && back && (
        <p role="status" className={`${PILL} border-[#B7D9C4] bg-[#E6F4EB] text-[#0F4A2C] dark:border-[#2F5A42] dark:bg-[#15291D] dark:text-[#8FD6AC]`}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
          <span>Back online</span>
        </p>
      )}
      {showUpdate && (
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
      )}
    </div>
  );
}
