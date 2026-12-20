import PageHeader from '../components/PageHeader';
import { useState } from 'react';
import SettingsExtras from '../components/SettingsExtras';
import { biometricSupported, disableBiometric, enableBiometric, hasBiometric } from '../db/biometric';
import { clearPin, hasPin, isValidPin, setPin, verifyPin } from '../db/pin';
import type { Business } from '../db/types';
import { BUSINESS_TYPES } from '../lib/businessTypes';
import { signOutAndClearPin } from '../lib/session';
import { useLive } from '../lib/useBusinessData';
import { CARD, EYEBROW, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';

type Mode = 'menu' | 'set' | 'change' | 'remove';

const box = 'h-14 w-full rounded-[14px] border border-[#B9C6B8] bg-white text-center text-2xl font-bold tracking-[0.5em] text-black outline-none focus:border-[#14653A] focus:ring-4 focus:ring-[#14653A]/15';
const lbl = `text-[13px] font-semibold ${MUTED}`;

export default function SettingsScreen({
  business, email, canExport = false, onBack,
}: {
  canExport?: boolean;
  business: Business;
  email: string;
  onBack: () => void;
}) {
  const pinSet = useLive<boolean | null>(() => hasPin(), null, []);
  const [bioTick, setBioTick] = useState(0);
  const bioSupported = useLive<boolean>(() => biometricSupported(), false, []);
  const bioOn = useLive<boolean>(() => hasBiometric(), false, [pinSet, bioTick]);
  const [bioBusy, setBioBusy] = useState(false);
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

  async function toggleFingerprint() {
    setNote(null);
    setError(null);
    setBioBusy(true);
    try {
      if (bioOn) {
        await disableBiometric();
        setBioTick((n) => n + 1);
        setNote('Fingerprint unlock is off. Your PIN still works.');
      } else {
        const result = await enableBiometric();
        setBioTick((n) => n + 1);
        if (result === 'ok') setNote('Fingerprint unlock is on. Your PIN is still the backup.');
        else if (result === 'failed') setError('Could not turn on fingerprint. Check that a fingerprint is set up in your phone settings.');
      }
    } finally {
      setBioBusy(false);
    }
  }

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
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Settings" onBack={onBack} />

      <section className={`${CARD} p-4`}>
        <p className={EYEBROW}>Signed in</p>
        <p className="mt-1.5 truncate text-[17px] font-extrabold">{business.name}</p>
        <p className={`truncate text-[14px] ${MUTED}`}>{typeLabel} · {email}</p>
      </section>

      {note && <p role="status" className={NOTE_OK}>{note}</p>}

      <section className={`${CARD} flex flex-col gap-3 p-4`}>
        <h2 className={EYEBROW}>PIN lock</h2>
        <p className={`text-sm ${MUTED}`}>
          Keeps staff and family from browsing your books on this phone. It locks when the app is left unused.
        </p>

        {mode === 'menu' && (
          pinSet === null ? null : pinSet ? (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => reset('change')} className={`${GHOST} !border-[#14653A] !text-[#14653A]`}>Change PIN</button>
              <button type="button" onClick={() => reset('remove')} className={`${GHOST} !border-[#A12A1D] !text-[#A12A1D]`}>Remove PIN</button>
            </div>
          ) : (
            <button type="button" onClick={() => reset('set')} className={PRIMARY}>Set a PIN</button>
          )
        )}

        {mode === 'menu' && pinSet && bioSupported && (
          <button type="button" role="switch" aria-checked={bioOn} disabled={bioBusy} onClick={() => void toggleFingerprint()}
            className="flex min-h-14 items-center justify-between gap-3 rounded-[14px] border border-[#E4DFCF] bg-[#FFFDF8] px-3.5 text-left disabled:opacity-60 dark:border-[#2A3A30] dark:bg-[#18221C]">
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold">Unlock with fingerprint</span>
              <span className={`block text-[13px] ${MUTED}`}>Your PIN stays as the backup.</span>
            </span>
            <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${bioOn ? 'bg-[#14653A] dark:bg-[#3F9B66]' : 'bg-[#1D2A22]/20 dark:bg-white/20'}`}>
              <span className={`absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.3)] transition-transform ${bioOn ? 'translate-x-5' : ''}`} />
            </span>
          </button>
        )}
        {mode === 'menu' && error && <p role="alert" className={NOTE_WARN}>{error}</p>}

        {mode !== 'menu' && (
          <div className="flex flex-col gap-3.5">
            {(mode === 'change' || mode === 'remove') && (
              <label className="flex flex-col gap-1.5">
                <span className={lbl}>Current PIN</span>
                <input type="password" inputMode="numeric" maxLength={6} value={current} onChange={digits(setCurrent)} className={box} />
              </label>
            )}
            {mode !== 'remove' && (
              <>
                <label className="flex flex-col gap-1.5">
                  <span className={lbl}>New PIN (4 to 6 digits)</span>
                  <input type="password" inputMode="numeric" maxLength={6} value={next} onChange={digits(setNext)} className={box} />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className={lbl}>Type it again</span>
                  <input type="password" inputMode="numeric" maxLength={6} value={again} onChange={digits(setAgain)} className={box} />
                </label>
              </>
            )}
            {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => void save()} className={`${PRIMARY} !min-h-12 flex-1 !text-base`}>
                {mode === 'remove' ? 'Remove PIN' : 'Save PIN'}
              </button>
              <button type="button" onClick={() => reset('menu')} className={GHOST}>Cancel</button>
            </div>
          </div>
        )}
      </section>

      <SettingsExtras business={business} canExport={canExport} />

      <button type="button" onClick={() => void signOutAndClearPin()}
        className="min-h-14 rounded-2xl border border-[#A12A1D]/50 bg-[#FFFDF8] text-lg font-bold text-[#A12A1D] shadow-[0_1px_2px_rgba(29,42,34,0.05)] transition active:scale-[0.98] dark:bg-[#18221C]">
        Sign out
      </button>
    </main>
  );
}
