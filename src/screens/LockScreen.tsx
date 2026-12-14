import { useEffect, useState, type FormEvent } from 'react';
import { verifyPin } from '../db/pin';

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

  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [lockedUntil]);

  const waitSeconds = Math.max(0, Math.ceil((lockedUntil - now) / 1000));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (waitSeconds > 0 || busy) return;
    setBusy(true);
    const result = await verifyPin(pin);
    setBusy(false);
    setPin('');
    if (result.ok) {
      onUnlock();
      return;
    }
    if (result.lockedForMs > 0) {
      setLockedUntil(Date.now() + result.lockedForMs);
      setNow(Date.now());
      setError('Too many wrong tries. Please wait.');
    } else {
      setError('Wrong PIN. Try again.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-white p-6">
      <h1 className="text-3xl font-bold">BizBook is locked</h1>
      <p className="text-gray-600">Enter your PIN to continue.</p>

      <form onSubmit={submit} className="flex w-full max-w-xs flex-col gap-4">
        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          className="rounded-xl border border-[#B9C6B8] bg-white p-4 text-center text-3xl tracking-widest"
        />
        {error && (
          <p className="rounded-2xl bg-amber-100 p-3 text-center text-amber-900">
            {error}{waitSeconds > 0 ? ` (${waitSeconds}s)` : ''}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || waitSeconds > 0 || pin.length < 4}
          className="rounded-2xl bg-[#14653A] p-4 text-xl font-semibold text-white disabled:opacity-50"
        >
          Unlock
        </button>
      </form>

      {!confirmSignOut ? (
        <button type="button" onClick={() => setConfirmSignOut(true)} className="text-green-800 underline">
          Forgot your PIN?
        </button>
      ) : (
        <div className="flex max-w-xs flex-col gap-3 rounded-2xl border border-[#D5DED3] bg-white p-4 text-center">
          <p>
            Signing out removes the PIN. You will need your email and password to get back in. Your
            records are safe.
          </p>
          <button type="button" onClick={() => void onSignOut()}
            className="rounded-2xl border border-red-700 bg-white p-3 font-semibold text-red-800">
            Sign out
          </button>
          <button type="button" onClick={() => setConfirmSignOut(false)} className="text-gray-600 underline">
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}