import { useState } from 'react';
import SettingsExtras from '../components/SettingsExtras';
import { clearPin, hasPin, isValidPin, setPin, verifyPin } from '../db/pin';
import type { Business } from '../db/types';
import { BUSINESS_TYPES } from '../lib/businessTypes';
import { signOutAndClearPin } from '../lib/session';
import { useLive } from '../lib/useBusinessData';

type Mode = 'menu' | 'set' | 'change' | 'remove';

const box = 'rounded-xl border border-[#B9C6B8] bg-white p-3 text-center text-2xl tracking-widest';

export default function SettingsScreen({
  business, email, onBack,
}: {
  business: Business;
  email: string;
  onBack: () => void;
}) {
  const pinSet = useLive<boolean | null>(() => hasPin(), null, []);
  const [mode, setMode] = useState<Mode>('menu');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const typeLabel = BUSINESS_TYPES.find((t) => t.key === business.business_type)?.label ?? business.business_type;
  const digits = (setter: (v: string) => void) => (e: { target: { value: string } }) =>
    setter(e.target.value.replace(/\D/g, ''));

  function reset(to: Mode) {
    setMode(to);
    setCurrent(''); setNext(''); setAgain('');
    setError(null);
  }

  async function save() {
    setError(null);
    setBusy(true);
    try {
      if (mode === 'change' || mode === 'remove') {
        const check = await verifyPin(current);
        if (!check.ok) {
          setError(check.lockedForMs > 0 ? 'Too many wrong tries. Please wait a moment.' : 'The current PIN is wrong.');
          return;
        }
      }
      if (mode === 'remove') {
        await clearPin();
        reset('menu');
        setNote('PIN removed. The app will no longer lock.');
        return;
      }
      if (!isValidPin(next)) {
        setError('The PIN must be 4 to 6 digits.');
        return;
      }
      if (next !== again) {
        setError('The two PINs are not the same.');
        return;
      }
      await setPin(next);
      reset('menu');
      setNote('PIN saved. The app locks when left unused.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm lg:max-w-3xl lg:p-8 flex-col gap-5 p-5 pb-10">
      <header className="-mx-5 -mt-5 flex items-center justify-between gap-3 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <h1 className="text-2xl font-bold">Settings</h1>
        <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-[#7FB595] px-3">
          Back
        </button>
      </header>

      <section className="rounded-2xl border border-[#D5DED3] bg-white p-4">
        <p className="font-semibold">{business.name}</p>
        <p className="text-gray-600">{typeLabel}</p>
        <p className="mt-2 text-sm text-gray-600">Signed in as {email}</p>
      </section>

      {note && <p className="rounded-2xl bg-green-100 p-3 text-green-900">{note}</p>}

      <section className="flex flex-col gap-3 rounded-2xl border border-[#D5DED3] bg-white p-4">
        <h2 className="text-lg font-semibold">PIN lock</h2>
        <p className="text-sm text-gray-600">
          Keeps staff and family from browsing your books on this phone. It locks when the app is left unused.
        </p>

        {mode === 'menu' && (
          pinSet === null ? null : pinSet ? (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => reset('change')}
                className="rounded-2xl border border-[#14653A] bg-white p-3 font-semibold text-green-800">
                Change PIN
              </button>
              <button type="button" onClick={() => reset('remove')}
                className="rounded-2xl border border-red-700 bg-white p-3 font-semibold text-red-800">
                Remove PIN
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => reset('set')}
              className="rounded-2xl bg-[#14653A] p-4 text-lg font-semibold text-white">
              Set a PIN
            </button>
          )
        )}

        {mode !== 'menu' && (
          <div className="flex flex-col gap-3">
            {(mode === 'change' || mode === 'remove') && (
              <label className="flex flex-col gap-1">
                Current PIN
                <input type="password" inputMode="numeric" maxLength={6} value={current}
                  onChange={digits(setCurrent)} className={box} />
              </label>
            )}
            {mode !== 'remove' && (
              <>
                <label className="flex flex-col gap-1">
                  New PIN (4 to 6 digits)
                  <input type="password" inputMode="numeric" maxLength={6} value={next}
                    onChange={digits(setNext)} className={box} />
                </label>
                <label className="flex flex-col gap-1">
                  Type it again
                  <input type="password" inputMode="numeric" maxLength={6} value={again}
                    onChange={digits(setAgain)} className={box} />
                </label>
              </>
            )}
            {error && <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => void save()}
                className="flex-1 rounded-2xl bg-[#14653A] p-3 text-lg font-semibold text-white disabled:opacity-60">
                {mode === 'remove' ? 'Remove PIN' : 'Save PIN'}
              </button>
              <button type="button" onClick={() => reset('menu')} className="rounded-xl border border-[#B9C6B8] bg-white px-4">
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      <SettingsExtras business={business} />

      <button type="button" onClick={() => void signOutAndClearPin()}
        className="rounded-2xl border border-red-700 bg-white p-4 text-lg font-semibold text-red-800">
        Sign out
      </button>
    </main>
  );
}