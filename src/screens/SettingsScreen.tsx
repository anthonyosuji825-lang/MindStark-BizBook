import PageHeader from '../components/PageHeader';
import { useEffect, useState, type FormEvent } from 'react';
import BackupCard from '../components/BackupCard';
import ExportSheet from '../components/ExportSheet';
import Logo from '../components/Logo';
import { Block, ChevronRight, Glyph, Group, IconDisc, Pill, Row, Seg, Switch } from '../components/SettingsUI';
import { biometricSupported, disableBiometric, enableBiometric, hasBiometric } from '../db/biometric';
import { clearPin, hasPin, isValidPin, setPin, verifyPin } from '../db/pin';
import { requestSync, subscribeSyncStatus, type SyncStatus } from '../db/sync';
import type { Business } from '../db/types';
import { brandOf } from '../lib/brand';
import { typeLabel } from '../lib/businessTypes';
import { canInstall, install, isInstalled, isIphone, watchInstall } from '../lib/install';
import { CARD, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { applyLook, getPref, setPref } from '../lib/prefs';
import { signOutAndClearPin } from '../lib/session';
import { supabase } from '../lib/supabase';
import { useLive } from '../lib/useBusinessData';

type Mode = 'menu' | 'set' | 'change' | 'remove';

const box = 'h-14 w-full rounded-[14px] border border-[#B9C6B8] bg-white text-center text-2xl font-bold tracking-[0.5em] text-black outline-none focus:border-[#14653A] focus:ring-4 focus:ring-[#14653A]/15';
const lbl = `text-[13px] font-semibold ${MUTED}`;

export default function SettingsScreen({
  business, email, canExport = false, canCustomize = false, onCustomize, onAlerts, onBack,
}: {
  canExport?: boolean;
  canCustomize?: boolean;
  onCustomize?: () => void;
  onAlerts?: () => void;
  business: Business;
  email: string;
  onBack: () => void;
}) {
  // PIN and fingerprint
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

  // Look, lock time, password
  const [theme, setTheme] = useState(getPref('theme', 'system'));
  const [size, setSize] = useState(getPref('textSize', 'normal'));
  const [lock, setLock] = useState(getPref('lockMinutes', '2'));
  const [pwOpen, setPwOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Records and install
  const [exporting, setExporting] = useState(false);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  useEffect(() => subscribeSyncStatus(setSync), []);
  const [, redraw] = useState(0);
  useEffect(() => watchInstall(() => redraw((n) => n + 1)), []);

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

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    const { error: err } = await supabase.auth.updateUser({ password });
    if (err) {
      setPwMsg({ ok: false, text: err.message });
      return;
    }
    setPassword('');
    setPwOpen(false);
    setPwMsg({ ok: true, text: 'Password changed.' });
  }

  const waiting = sync?.pending ?? 0;
  const syncTitle = sync?.stuck ? `${sync.stuck} could not be saved` : waiting > 0 ? `${waiting} change${waiting === 1 ? '' : 's'} waiting to sync` : 'Everything is saved';
  const syncSub = sync?.lastSyncAt ? `Last synced ${new Date(sync.lastSyncAt).toLocaleString('en-NG')}` : 'Not synced yet on this device';
  const showInstall = !isInstalled() && (canInstall() || isIphone());

  return (
    <>
      {/* Same cream page colour as the dashboard. */}
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-gradient-to-b from-[#FDF8EA] to-[#F6EED8] dark:from-[#101712] dark:to-[#101712]" />

      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-5 p-4 pb-10 lg:max-w-2xl lg:p-8">
        <PageHeader title="Settings" onBack={onBack} />

        {/* Who is signed in */}
        <section className="relative overflow-hidden rounded-[24px] bg-[linear-gradient(135deg,#1D5E39_0%,#12452A_55%,#0A3220_100%)] p-5 text-white shadow-[0_22px_40px_-22px_rgba(10,50,32,0.9)] ring-1 ring-white/10">
          <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 size-48 rounded-full bg-[#F2C14E]/15 blur-3xl" />
          <div className="relative flex items-center gap-4">
            <span className="rounded-[18px] ring-4 ring-white/15"><Logo business={business} size="size-16" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#F6D77A]">Signed in</p>
              <p className="truncate text-[20px] font-extrabold leading-tight">{business.name}</p>
              <p className="truncate text-[13px] text-white/75">{typeLabel(business.business_type)} · {email}</p>
            </div>
          </div>
        </section>

        {note && <p role="status" className={NOTE_OK}>{note}</p>}

        {canCustomize && (
          <Group title="Your brand">
            <Row icon={<IconDisc tone="gold"><Glyph name="palette" /></IconDisc>} title="Customize your business"
              sub="Brand colour, logo and receipt style" onClick={onCustomize}
              trailing={<span className="flex items-center gap-2"><span aria-hidden="true" className="size-5 rounded-full ring-1 ring-black/10" style={{ background: brandOf(business).primary }} /><ChevronRight /></span>} />
          </Group>
        )}

        {onAlerts && (
          <Group title="Alerts">
            <Row icon={<IconDisc><Glyph name="bell" /></IconDisc>} title="Alerts" sub="Choose what reaches your phone" onClick={onAlerts} trailing={<ChevronRight />} />
          </Group>
        )}

        <Group title="Security">
          {/* PIN lock */}
          <div>
            <Row icon={<IconDisc tone={pinSet ? 'green' : 'gold'}><Glyph name="lock" /></IconDisc>}
              title="PIN lock"
              sub={pinSet ? 'Locks the app when it is left unused.' : 'Keep staff and family out of your books.'}
              trailing={pinSet === null ? null : <Pill tone={pinSet ? 'green' : 'gold'}>{pinSet ? 'On' : 'Off'}</Pill>} />

            {mode === 'menu' && pinSet !== null && (
              <div className="flex flex-col gap-3 px-4 pb-4">
                {pinSet ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => reset('change')} className={`${GHOST} !border-[#14653A] !text-[#14653A]`}>Change PIN</button>
                    <button type="button" onClick={() => reset('remove')} className={`${GHOST} !border-[#A12A1D] !text-[#A12A1D]`}>Remove PIN</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => reset('set')} className={PRIMARY}>Set a PIN</button>
                )}
                {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
              </div>
            )}

            {mode !== 'menu' && (
              <div className="flex flex-col gap-3.5 px-4 pb-4">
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
          </div>

          {/* These two only make sense once a PIN exists */}
          {pinSet && bioSupported && (
            <button type="button" role="switch" aria-checked={bioOn} disabled={bioBusy} onClick={() => void toggleFingerprint()}
              className="flex min-h-[68px] w-full items-center gap-3.5 p-4 text-left transition active:bg-[#F6EFDA] disabled:opacity-60 dark:active:bg-[#1D2A22]">
              <IconDisc><Glyph name="fingerprint" /></IconDisc>
              <span className="min-w-0 flex-1">
                <span className="block text-[15.5px] font-bold leading-snug">Unlock with fingerprint</span>
                <span className={`block text-[13px] leading-snug ${MUTED}`}>Your PIN stays as the backup.</span>
              </span>
              <Switch on={bioOn} />
            </button>
          )}
          {pinSet && (
            <div>
              <Row icon={<IconDisc><Glyph name="clock" /></IconDisc>} title="Auto-lock" sub="How long the app can sit unused before it locks." />
              <div className="px-4 pb-4">
                <Seg label="Lock after no activity" value={lock}
                  options={[['1', '1 min'], ['2', '2 min'], ['5', '5 min'], ['10', '10 min']]}
                  onPick={(v) => { setLock(v); setPref('lockMinutes', v); }} />
              </div>
            </div>
          )}

          {/* Account password */}
          <div>
            <Row icon={<IconDisc><Glyph name="key" /></IconDisc>} title="Account password" sub="The password you sign in with."
              onClick={() => { setPwOpen((o) => !o); setPwMsg(null); }}
              trailing={<span className={`transition-transform ${pwOpen ? 'rotate-90' : ''}`}><ChevronRight /></span>} />
            {pwOpen && (
              <form onSubmit={changePassword} className="flex flex-col gap-3 px-4 pb-4">
                <label className="flex flex-col gap-1.5">
                  <span className={lbl}>New password</span>
                  <input type="password" autoComplete="new-password" required value={password}
                    onChange={(e) => setPassword(e.target.value)} className={FIELD} />
                </label>
                {pwMsg && !pwMsg.ok && <p role="alert" className={NOTE_WARN}>{pwMsg.text}</p>}
                <button type="submit" className={PRIMARY}>Change password</button>
              </form>
            )}
            {pwMsg?.ok && !pwOpen && <p role="status" className={`${NOTE_OK} mx-4 mb-4`}>{pwMsg.text}</p>}
          </div>
        </Group>

        <Group title="Appearance">
          <Block>
            <Seg label="Theme" value={theme}
              options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]}
              onPick={(v) => { setTheme(v); setPref('theme', v); applyLook(v, size); }} />
            <Seg label="Text size" value={size} options={[['normal', 'Normal'], ['large', 'Large']]}
              onPick={(v) => { setSize(v); setPref('textSize', v); applyLook(theme, v); }} />
          </Block>
        </Group>

        <Group title="Data and sync">
          <Row icon={<IconDisc tone={sync?.stuck ? 'red' : waiting > 0 ? 'gold' : 'green'}><Glyph name="sync" /></IconDisc>}
            title={syncTitle} sub={syncSub}
            trailing={(
              <button type="button" onClick={() => requestSync(0)}
                className="h-10 shrink-0 rounded-xl border border-[#B9C6B8] bg-[#FFFDF8] px-3.5 text-sm font-bold text-[#14653A] transition active:scale-95 dark:border-[#33453A] dark:bg-[#18221C] dark:text-[#8FD6AC]">
                Sync now
              </button>
            )} />
          {canExport && (
            <Row icon={<IconDisc tone="gold"><Glyph name="doc" /></IconDisc>} title="Reports and exports"
              sub="Download your sales, costs and customer lists." onClick={() => setExporting(true)} trailing={<ChevronRight />} />
          )}
        </Group>

        {canExport && <BackupCard business={business} />}

        {showInstall && (
          <Group title="App">
            <Row icon={<IconDisc tone="gold"><Glyph name="download" /></IconDisc>} title="Install BizBook"
              sub={canInstall() ? 'Opens from your home screen and works without internet.' : 'On iPhone: tap the Share button, then Add to Home Screen.'}
              onClick={canInstall() ? () => void install() : undefined}
              trailing={canInstall() ? <ChevronRight /> : undefined} />
          </Group>
        )}

        <button type="button" onClick={() => void signOutAndClearPin()}
          className={`${CARD} flex min-h-14 items-center justify-center gap-2.5 !border-[#A12A1D]/40 text-lg font-bold text-[#A12A1D] transition active:scale-[0.98] dark:text-[#FFB4A8]`}>
          <Glyph name="logout" />
          Sign out
        </button>

        <p className={`pb-2 text-center text-[12px] ${MUTED}`}>BizBook by MindStark</p>
      </main>

      {exporting && <ExportSheet businessId={business.id} onClose={() => setExporting(false)} />}
    </>
  );
}