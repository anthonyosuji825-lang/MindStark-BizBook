import { useCallback, useEffect, useState } from 'react';
import { verifyPin } from '../db/pin';
import BrandMark from '../components/BrandMark';

const MAX_PIN = 6;
const MIN_PIN = 4;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

const KEY =
  'grid h-16 place-items-center rounded-2xl bg-white text-2xl font-semibold text-[#132019] shadow-sm ring-1 ring-[#E3EAE1] outline-none transition select-none enabled:active:scale-95 enabled:active:bg-[#E6F2E9] focus-visible:ring-2 focus-visible:ring-[#14653A] disabled:opacity-40 dark:bg-[#18221C] dark:text-[#E7EFE8] dark:ring-[#33453A] dark:enabled:active:bg-[#1F4A33] dark:focus-visible:ring-[#8FD6AC] sm:h-[4.25rem]';

export default function LockScreen({
  onUnlock, onSignOut,
}: {
  onUnlock: () => void;
  onSignOut: () => Promise<void>;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [shake, setShake] = useState(0);

  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [lockedUntil]);

  const waitSeconds = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const blocked = busy || waitSeconds > 0;

  const submit = useCallback(async () => {
    if (blocked || pin.length < MIN_PIN) return;
    setBusy(true);
    const result = await verifyPin(pin);
    setBusy(false);
    setPin('');
    if (result.ok) {
      onUnlock();
      return;
    }
    setShake((n) => n + 1);
    if (result.lockedForMs > 0) {
      setLockedUntil(Date.now() + result.lockedForMs);
      setNow(Date.now());
      setError('Too many wrong tries. Please wait.');
    } else {
      setError('Wrong PIN. Try again.');
    }
  }, [blocked, pin, onUnlock]);

  const press = useCallback(
    (digit: string) => {
      if (blocked) return;
      setError(null);
      setPin((p) => (p.length < MAX_PIN ? p + digit : p));
    },
    [blocked],
  );
  const erase = useCallback(() => {
    if (blocked) return;
    setPin((p) => p.slice(0, -1));
  }, [blocked]);

  // A computer keyboard works too.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (confirmSignOut || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') erase();
      else if (e.key === 'Enter') void submit();
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press, erase, submit, confirmSignOut]);

  const dots = Math.max(MIN_PIN, pin.length);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-[#F4F7F3] dark:bg-[#101712]"
    >
      <div className="relative mx-auto flex min-h-dvh w-full max-w-sm flex-col items-center px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))]">
        <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/2 size-80 -translate-x-1/2 rounded-full bg-[#2FA866]/15 blur-3xl" />

        <div className="relative flex flex-1 flex-col items-center justify-center gap-2 py-4">
          <BrandMark className="size-14 drop-shadow-[0_10px_22px_rgba(15,74,44,0.35)]" />
          <h1 id="lock-title" className="mt-3 text-2xl font-extrabold tracking-tight text-[#0F4A2C] dark:text-[#E7EFE8]">
            BizBook is locked
          </h1>
          <p className="text-[#55645A] dark:text-[#A3B3A8]">Enter your PIN to continue.</p>

          <div
            key={shake}
            role="img"
            aria-label={`${pin.length} digits entered`}
            className={`mt-6 flex h-6 items-center gap-4 ${shake ? 'bb-shake' : ''}`}
          >
            {Array.from({ length: dots }, (_, i) => (
              <span
                key={i}
                className={`size-4 rounded-full border-2 transition ${
                  i < pin.length
                    ? 'scale-110 border-[#14653A] bg-[#14653A] dark:border-[#8FD6AC] dark:bg-[#8FD6AC]'
                    : 'border-[#B9C6B8] dark:border-[#4A5E51]'
                }`}
              />
            ))}
          </div>

          <p role="alert" className="mt-4 min-h-12 w-full text-center">
            {error && (
              <span className="inline-block rounded-2xl bg-[#FFE7E3] px-4 py-2.5 text-[0.95rem] text-[#A12A1D] dark:bg-[#42201C] dark:text-[#FFB4A8]">
                {error}
                {waitSeconds > 0 ? ` (${waitSeconds}s)` : ''}
              </span>
            )}
          </p>
        </div>

        <div className="relative grid w-full grid-cols-3 gap-3">
          {KEYS.map((k) => (
            <button key={k} type="button" disabled={blocked} onClick={() => press(k)} className={KEY}>
              {k}
            </button>
          ))}
          <button
            type="button"
            aria-label="Delete last digit"
            disabled={blocked || pin.length === 0}
            onClick={erase}
            className={`${KEY} !bg-transparent !shadow-none !ring-0 text-[#55645A] dark:text-[#A3B3A8]`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-7">
              <path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7 6-7Z" />
              <path d="m13 9.5 4 4m0-4-4 4" />
            </svg>
          </button>
          <button type="button" disabled={blocked} onClick={() => press('0')} className={KEY}>
            0
          </button>
          <button
            type="button"
            aria-label="Unlock"
            disabled={blocked || pin.length < MIN_PIN}
            onClick={() => void submit()}
            className="grid h-16 place-items-center rounded-2xl bg-gradient-to-b from-[#1A7A47] to-[#0F4A2C] text-white shadow-[0_10px_24px_-10px_rgba(15,74,44,0.7)] outline-none transition enabled:active:scale-95 focus-visible:ring-4 focus-visible:ring-[#14653A]/30 disabled:opacity-40 sm:h-[4.25rem]"
          >
            {busy ? (
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="bb-spin size-6">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
                <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-7">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            )}
          </button>
        </div>

        <div className="relative mt-5 w-full">
          {!confirmSignOut ? (
            <button
              type="button"
              onClick={() => setConfirmSignOut(true)}
              className="mx-auto block h-11 rounded-xl px-4 font-semibold text-[#14653A] underline-offset-4 hover:underline dark:text-[#8FD6AC]"
            >
              Forgot your PIN?
            </button>
          ) : (
            <div className="bb-rise flex flex-col gap-3 rounded-2xl border border-[#E3EAE1] bg-white p-4 text-center dark:border-[#33453A] dark:bg-[#18221C]">
              <p className="text-[0.95rem] text-[#132019] dark:text-[#E7EFE8]">
                Signing out removes the PIN. You will need your email and password to get back in. Your
                records are safe.
              </p>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="h-12 rounded-2xl border border-[#A12A1D] font-semibold text-[#A12A1D] dark:border-[#FFB4A8] dark:text-[#FFB4A8]"
              >
                Sign out
              </button>
              <button
                type="button"
                onClick={() => setConfirmSignOut(false)}
                className="h-11 text-[#55645A] underline dark:text-[#A3B3A8]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
