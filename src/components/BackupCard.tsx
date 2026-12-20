import { useRef, useState, type ChangeEvent } from 'react';
import { ago, backupFile, isStale, countRows, createBackup, lastBackupAt, markBackedUp, readBackup, restoreBackup, type Backup } from '../db/backup';
import type { Business } from '../db/types';
import { deliver } from '../lib/exports/deliver';
import { CARD, EYEBROW, GHOST, MUTED, NOTE_OK, NOTE_WARN } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';
import { storageIsKept } from '../lib/storage';

/** Settings card: save a backup file of this business, or load one back. */
export default function BackupCard({ business }: { business: Business }) {
  const last = useLive<string | null>(() => lastBackupAt(business.id), null, [business.id]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState<Backup | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const stale = isStale(last);
  const kept = useLive<boolean | null>(() => storageIsKept(), null, []);

  async function save() {
    setBusy(true);
    setNote(null);
    try {
      const b = await createBackup(business);
      await deliver(backupFile(b));
      await markBackedUp(business.id);
      setNote({ ok: true, text: `Backup made with ${countRows(b).toLocaleString('en-NG')} records. Keep the file somewhere safe, like WhatsApp to yourself, email or Google Drive.` });
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : 'The backup could not be made.' });
    } finally {
      setBusy(false);
    }
  }

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNote(null);
    try {
      const b = await readBackup(file);
      if (b.business_id !== business.id) throw new Error(`This backup is for ${b.business_name || 'a different business'}. Open that business first, then load it.`);
      setPending(b);
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : 'That file could not be read.' });
    }
  }

  async function restore() {
    if (!pending) return;
    setBusy(true);
    try {
      const r = await restoreBackup(pending, business.id);
      setNote({ ok: true, text: r.added + r.updated === 0 ? 'Nothing to restore. Everything in this backup is already here.' : `Done. ${r.added} records added and ${r.updated} updated. Newer records were left as they are.` });
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : 'The backup could not be loaded.' });
    } finally {
      setPending(null);
      setBusy(false);
    }
  }

  return (
    <section className={`${CARD} flex flex-col gap-4 p-4`}>
      <h2 className={EYEBROW}>Backup</h2>
      <p className={`text-sm ${MUTED}`}>
        A backup is one file with all your records. Save it somewhere safe in case you lose your phone.
      </p>
      <p className={`flex items-center gap-2 text-[14px] font-semibold ${stale ? 'text-[#8A5A00] dark:text-[#FFD27A]' : ''}`}>
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${stale ? 'bg-[#D9A21B]' : 'bg-[#14653A] dark:bg-[#8FD6AC]'}`} />
        {last ? `Last backup: ${ago(last)}` : 'You have not made a backup yet'}
      </p>

      {kept === false && (
        <p className={`text-[13px] leading-snug ${MUTED}`}>
          This browser may clear stored data if the phone runs very low on space. Installing BizBook to your home screen and keeping a recent backup protects your records.
        </p>
      )}

      {pending ? (
        <div className={NOTE_WARN + ' flex-col !items-stretch'}>
          <p className="font-bold">Load this backup into {business.name}?</p>
          <p>
            Made {ago(pending.created_at)} with {countRows(pending).toLocaleString('en-NG')} records. Missing records will be added and older ones replaced. Anything newer than the backup stays as it is.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => setPending(null)} className={GHOST}>Cancel</button>
            <button type="button" disabled={busy} onClick={() => void restore()}
              className="flex min-h-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#14653A] to-[#0F4A2C] font-extrabold text-white disabled:opacity-60">
              {busy ? 'Loading…' : 'Load backup'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          <button type="button" disabled={busy} onClick={() => void save()}
            className="flex min-h-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#14653A] to-[#0F4A2C] px-4 font-extrabold text-white shadow-[0_10px_20px_-10px_rgba(15,74,44,0.7)] transition active:scale-[0.98] disabled:opacity-60">
            {busy ? 'Please wait…' : 'Save a backup'}
          </button>
          <button type="button" disabled={busy} onClick={() => input.current?.click()} className={GHOST}>Load a backup</button>
        </div>
      )}
      <input ref={input} type="file" accept="application/json,.json" onChange={(e) => void choose(e)} className="sr-only" tabIndex={-1} aria-hidden="true" />
      {note && <p role="status" className={note.ok ? NOTE_OK : NOTE_WARN}>{note.text}</p>}
    </section>
  );
}
