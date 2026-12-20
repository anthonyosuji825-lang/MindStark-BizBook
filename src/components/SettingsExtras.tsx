import { useEffect, useState, type FormEvent } from 'react';
import { requestSync, subscribeSyncStatus, type SyncStatus } from '../db/sync';
import type { Business } from '../db/types';
import ExportSheet from './ExportSheet';
import BackupCard from './BackupCard';
import { canInstall, install, isInstalled, isIphone, watchInstall } from '../lib/install';
import { applyLook, getPref, setPref } from '../lib/prefs';
import { supabase } from '../lib/supabase';
import { CARD as PAPER, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK } from '../lib/ledgerStyle';

const card = `${PAPER} flex flex-col gap-4 p-4`;
const button = `${GHOST} w-full`;

function Choice({ label, value, options, onPick }: {
  label: string; value: string; options: [string, string][]; onPick: (v: string) => void;
}) {
  return (
    <fieldset>
      <legend className={`mb-2 text-[13px] font-semibold ${MUTED}`}>{label}</legend>
      <div className="grid grid-flow-col auto-cols-fr gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
        {options.map(([key, text]) => (
          <button key={key} type="button" aria-pressed={value === key} onClick={() => onPick(key)}
            className={`min-h-11 rounded-[11px] px-2 text-[14.5px] transition ${value === key
              ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
              : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`}>
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export default function SettingsExtras({ business, canExport = false }: { business: Business; canExport?: boolean }) {
  const [exporting, setExporting] = useState(false);
  const [theme, setTheme] = useState(getPref('theme', 'system'));
  const [size, setSize] = useState(getPref('textSize', 'normal'));
  const [lock, setLock] = useState(getPref('lockMinutes', '2'));
  const [password, setPassword] = useState('');
  const [note, setNote] = useState('');
  const [sync, setSync] = useState<SyncStatus | null>(null);
  useEffect(() => subscribeSyncStatus(setSync), []);
  const [, redraw] = useState(0);
  useEffect(() => watchInstall(() => redraw((n) => n + 1)), []);

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.auth.updateUser({ password });
    setNote(error ? error.message : 'Password changed.');
    if (!error) setPassword('');
  }

  return (
    <>
      {!isInstalled() && (canInstall() || isIphone()) && (
        <section className={card}>
          <h2 className={EYEBROW}>Install BizBook</h2>
          <p className={`text-sm ${MUTED}`}>Opens like any app from your home screen, and works without internet.</p>
          {canInstall() ? (
            <button type="button" className={button} onClick={() => void install()}>Install on this device</button>
          ) : (
            <p>On iPhone: tap the Share button, then <b>Add to Home Screen</b>.</p>
          )}
        </section>
      )}

      <section className={card}>
        <h2 className={EYEBROW}>Appearance</h2>
        <Choice label="Theme" value={theme}
          options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]}
          onPick={(v) => { setTheme(v); setPref('theme', v); applyLook(v, size); }} />
        <Choice label="Text size" value={size} options={[['normal', 'Normal'], ['large', 'Large']]}
          onPick={(v) => { setSize(v); setPref('textSize', v); applyLook(theme, v); }} />
      </section>

      <section className={card}>
        <h2 className={EYEBROW}>Security</h2>
        <Choice label="Lock after no activity (when a PIN is set)" value={lock}
          options={[['1', '1 min'], ['2', '2 min'], ['5', '5 min'], ['10', '10 min']]}
          onPick={(v) => { setLock(v); setPref('lockMinutes', v); }} />
        <form onSubmit={changePassword} className="flex flex-col gap-3 border-t border-[#E4DFCF] pt-4 dark:border-[#2A3A30]">
          <label className="flex flex-col gap-1.5">
            <span className={`text-[13px] font-semibold ${MUTED}`}>New account password</span>
            <input type="password" autoComplete="new-password" required value={password}
              onChange={(e) => setPassword(e.target.value)} className={FIELD} />
          </label>
          <button type="submit" className={button}>Change password</button>
          {note && <p role="status" className={NOTE_OK}>{note}</p>}
        </form>
      </section>

      <section className={card}>
        <h2 className={EYEBROW}>Your records</h2>
        <p className={`text-sm ${MUTED}`}>
          {sync?.pending ? `${sync.pending} change(s) waiting to sync.` : 'No changes waiting to sync.'}
          {sync?.lastSyncAt ? ` Last synced ${new Date(sync.lastSyncAt).toLocaleString('en-NG')}.` : ''}
        </p>
        <button type="button" onClick={() => requestSync(0)} className={button}>Sync now</button>
        {canExport && <button type="button" className={button} onClick={() => setExporting(true)}>Reports and exports</button>}
      </section>
      {canExport && <BackupCard business={business} />}
      {exporting && <ExportSheet businessId={business.id} onClose={() => setExporting(false)} />}
    </>
  );
}
