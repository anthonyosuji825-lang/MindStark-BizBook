import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { verifyPin } from '../db/pin';
import BrandMark from '../components/BrandMark';
import { greeting } from '../lib/greeting';
import { hasBiometric, unlockWithBiometric } from '../db/biometric';

const MAX_PIN = 6;
const MIN_PIN = 4;
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

// Keys are round and scale with the phone: the smaller of a share of the width and a share of the height,
// so the keypad fits on a short phone and never grows huge on a tall one.
const KEY =
  'grid size-[clamp(3.5rem,min(19vw,10.5dvh),4.6rem)] place-items-center rounded-full text-[length:clamp(1.5rem,4.5dvh,1.9rem)] font-medium text-white outline-none transition select-none focus-visible:ring-2 focus-visible:ring-[#F6CB4F] disabled:opacity-40';
const GLASS = 'bg-white/[0.08] ring-1 ring-white/10 enabled:active:scale-90 enabled:active:bg-white/20';

function Key({ children, label, onClick, disabled, className = '' }: {
  children: ReactNode; label?: string; onClick: () => void; disabled?: boolean; className?: string;
}) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={`${KEY} ${className}`}>
      {children}
    </button>
  );
}

export default function LockScreen({
  onUnlock, onSignOut, name,
}: {
  onUnlock: () => void;
  onSignOut: () => Promise<void>;
  /** First name, shown in the greeting. Optional. */
  name?: string;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [shake, setShake] = useState(0);
  const [bio, setBio] = useState(false);
  const asked = useRef(false);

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

  const tryFingerprint = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    const result = await unlockWithBiometric();
    setBusy(false);
    if (result === 'ok') onUnlock();
    else if (result === 'failed') setError('Fingerprint did not work. Use your PIN.');
  }, [busy, onUnlock]);

  // If fingerprint is on, offer it straight away. Closing the prompt leaves the PIN keypad ready.
  useEffect(() => {
    void hasBiometric().then((on) => {
      setBio(on);
      if (on && !asked.current) {
        asked.current = true;
        void tryFingerprint();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
  const ready = pin.length >= MIN_PIN;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-gradient-to-b from-[#0F4A2C] to-[#0A3822] text-white"
    >
      <div className="relative mx-auto flex min-h-dvh w-full max-w-sm flex-col items-center px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.75rem,env(safe-area-inset-top))]">
        <div aria-hidden="true" className="pointer-events-none absolute -top-28 left-1/2 size-[26rem] -translate-x-1/2 rounded-full bg-[#2FA866]/15 blur-3xl" />

        <header className="relative flex flex-1 flex-col items-center justify-center py-3 text-center">
          <div className="relative grid size-[4.5rem] place-items-center rounded-[1.4rem] bg-white/[0.07] shadow-[0_24px_48px_-24px_rgba(0,0,0,0.6)] ring-1 ring-white/10">
            <BrandMark className="size-10" />
            <span aria-hidden="true" className="absolute -bottom-1.5 -right-1.5 grid size-7 place-items-center rounded-full bg-[#0F4A2C] ring-2 ring-white/20">
              <svg viewBox="0 0 24 24" fill="none" stroke="#F6CB4F" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="size-3.5">
                <rect x="5" y="11" width="14" height="9" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </svg>
            </span>
          </div>

          <h1 id="lock-title" className="mt-5 text-[1.6rem] font-extrabold leading-tight tracking-tight">
            {greeting()}{name ? `, ${name}` : ''}
          </h1>
          <p className="mt-1 text-[0.95rem] text-[#C4E3CF]/75">{bio ? 'Use your fingerprint or enter your PIN.' : 'Enter your PIN to open BizBook.'}</p>

          <div
            key={shake}
            role="img"
            aria-label={`${pin.length} digits entered`}
            className={`mt-7 flex h-6 items-center gap-4 ${shake ? 'bb-shake' : ''}`}
          >
            {Array.from({ length: dots }, (_, i) => (
              <span
                key={i}
                className={`size-3.5 rounded-full border-2 transition duration-150 ${
                  i < pin.length
                    ? 'scale-110 border-[#F6CB4F] bg-[#F6CB4F] shadow-[0_0_14px_rgba(246,203,79,0.55)]'
                    : 'border-white/35'
                }`}
              />
            ))}
          </div>

          <p role="alert" className="mt-4 min-h-11 w-full text-center">
            {error && (
              <span className="inline-flex items-center gap-2 rounded-full bg-[#FFB4A8]/[0.12] px-4 py-2 text-[0.92rem] text-[#FFB4A8] ring-1 ring-[#FFB4A8]/25">
                {error}
                {waitSeconds > 0 ? ` (${waitSeconds}s)` : ''}
              </span>
            )}
          </p>
        </header>

        <div className="relative grid w-full max-w-[19rem] grid-cols-3 justify-items-center gap-x-[clamp(0.9rem,5vw,1.4rem)] gap-y-[clamp(0.6rem,2dvh,1rem)]">
          {DIGITS.map((k) => (
            <Key key={k} disabled={blocked} onClick={() => press(k)} className={GLASS}>{k}</Key>
          ))}
          {bio && pin.length === 0 ? (
            <Key label="Unlock with fingerprint" disabled={blocked} onClick={() => void tryFingerprint()} className="!text-[#F6CB4F] enabled:active:scale-90">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-8">
                <path d="M12 11v3.5c0 2-.5 3.6-1.5 5M8.5 14.5c0 2-.4 3.3-1.2 4.5M15.5 12.8c0 3.2-.5 5.4-1.6 7.2" />
                <path d="M6 9.5A6.5 6.5 0 0 1 12 6c3.6 0 6.5 2.7 6.5 6.1 0 1.2-.1 2.3-.3 3.4" />
                <path d="M4 7.5A9.5 9.5 0 0 1 12 3c4.9 0 9 3.6 9 8.4 0 1.3-.1 2.4-.3 3.4M9 11.8c0-1.8 1.3-3 3-3s3 1.2 3 3" />
              </svg>
            </Key>
          ) : (
            <Key label="Delete last digit" disabled={blocked || pin.length === 0} onClick={erase} className="text-white/70 enabled:active:scale-90">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-7">
                <path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7 6-7Z" />
                <path d="m13 9.5 4 4m0-4-4 4" />
              </svg>
            </Key>
          )}
          <Key disabled={blocked} onClick={() => press('0')} className={GLASS}>0</Key>
          <Key
            label="Unlock"
            disabled={blocked || !ready}
            onClick={() => void submit()}
            className={`!text-[#3A2600] bg-gradient-to-b from-[#F8D56A] to-[#DE9A1E] shadow-[0_10px_24px_-8px_rgba(222,154,30,0.65)] enabled:active:scale-90 ${busy ? 'animate-pulse' : ''}`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-7">
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </Key>
        </div>

        <div className="relative mt-5 w-full">
          {!confirmSignOut ? (
            <button
              type="button"
              onClick={() => setConfirmSignOut(true)}
              className="mx-auto block h-11 rounded-xl px-4 text-[0.95rem] font-semibold text-[#C4E3CF]/80 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-[#F6CB4F]"
            >
              Forgot your PIN?
            </button>
          ) : (
            <div className="bb-rise flex flex-col gap-3 rounded-2xl bg-white/[0.07] p-4 text-center ring-1 ring-white/10">
              <p className="text-[0.95rem] text-white/90">
                Signing out removes the PIN. You will need your email and password to get back in. Your
                records are safe.
              </p>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="h-12 rounded-2xl border border-[#FFB4A8]/60 font-semibold text-[#FFB4A8] active:bg-[#FFB4A8]/10"
              >
                Sign out
              </button>
              <button
                type="button"
                onClick={() => setConfirmSignOut(false)}
                className="h-11 text-[#C4E3CF]/80 underline underline-offset-4"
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