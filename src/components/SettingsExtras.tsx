import { useEffect, useState, type FormEvent } from 'react';
import { db } from '../db/db';
import { requestSync, subscribeSyncStatus, type SyncStatus } from '../db/sync';
import type { Business } from '../db/types';
import { canInstall, install, isInstalled, isIphone, watchInstall } from '../lib/install';
import { applyLook, getPref, setPref } from '../lib/prefs';
import { supabase } from '../lib/supabase';

const card = 'flex flex-col gap-3 rounded-2xl border border-[#E3EAE1] bg-white p-4';
const button = 'min-h-11 rounded-xl border border-[#B9C6B8] bg-white px-3 font-semibold';

function Choice({ label, value, options, onPick }: {
  label: string; value: string; options: [string, string][]; onPick: (v: string) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2">{label}</legend>
      <div className="grid grid-flow-col gap-2">
        {options.map(([key, text]) => (
          <button key={key} type="button" aria-pressed={value === key} onClick={() => onPick(key)}
            className={`min-h-11 rounded-xl border px-2 ${value === key
              ? 'border-[#14653A] bg-[#DDF0E2] font-semibold ring-1 ring-[#14653A]' : 'border-[#B9C6B8] bg-white'}`}>
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function download(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((v) => {
    // The leading quote stops spreadsheet apps from running typed text as a formula.
    const safe = typeof v === 'string' && /^[=+@-]/.test(v) ? `'${v}` : String(v);
    return `"${safe.replaceAll('"', '""')}"`;
  }).join(',')).join('\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

export default function SettingsExtras({ business }: { business: Business }) {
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

  async function exportSales() {
    const rows = await db.sales.where('business_id').equals(business.id).toArray();
    download('bizbook-sales.csv', [['Date', 'Total (NGN)'],
      ...rows.filter((s) => !s.deleted_at).map((s) => [s.occurred_on, s.total_kobo / 100])]);
  }

  async function exportExpenses() {
    const rows = await db.expenses.where('business_id').equals(business.id).toArray();
    download('bizbook-expenses.csv', [['Date', 'Category', 'Amount (NGN)'],
      ...rows.filter((x) => !x.deleted_at).map((x) => [x.occurred_on, x.category, x.amount_kobo / 100])]);
  }

  return (
    <>
      {!isInstalled() && (canInstall() || isIphone()) && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Install BizBook</h2>
          <p className="text-sm text-gray-600">Opens like any app from your home screen, and works without internet.</p>
          {canInstall() ? (
            <button type="button" className={button} onClick={() => void install()}>Install on this device</button>
          ) : (
            <p>On iPhone: tap the Share button, then <b>Add to Home Screen</b>.</p>
          )}
        </section>
      )}

      <section className={card}>
        <h2 className="text-lg font-semibold">Appearance</h2>
        <Choice label="Theme" value={theme}
          options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]}
          onPick={(v) => { setTheme(v); setPref('theme', v); applyLook(v, size); }} />
        <Choice label="Text size" value={size} options={[['normal', 'Normal'], ['large', 'Large']]}
          onPick={(v) => { setSize(v); setPref('textSize', v); applyLook(theme, v); }} />
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">Security</h2>
        <Choice label="Lock after no activity (when a PIN is set)" value={lock}
          options={[['1', '1 min'], ['2', '2 min'], ['5', '5 min'], ['10', '10 min']]}
          onPick={(v) => { setLock(v); setPref('lockMinutes', v); }} />
        <form onSubmit={changePassword} className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            New account password
            <input type="password" autoComplete="new-password" required value={password}
              onChange={(e) => setPassword(e.target.value)} className="rounded-xl border border-[#B9C6B8] bg-white p-3" />
          </label>
          <button type="submit" className={button}>Change password</button>
          {note && <p role="status" className="rounded-2xl bg-gray-100 p-3">{note}</p>}
        </form>
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">Your records</h2>
        <p className="text-sm text-gray-600">
          {sync?.pending ? `${sync.pending} change(s) waiting to sync.` : 'No changes waiting to sync.'}
          {sync?.lastSyncAt ? ` Last synced ${new Date(sync.lastSyncAt).toLocaleString('en-NG')}.` : ''}
        </p>
        <button type="button" onClick={() => requestSync(0)} className={button}>Sync now</button>
        <button type="button" className={button} onClick={() => void exportSales()}>Download sales (CSV)</button>
        <button type="button" className={button} onClick={() => void exportExpenses()}>Download expenses (CSV)</button>
      </section>
    </>
  );
}
