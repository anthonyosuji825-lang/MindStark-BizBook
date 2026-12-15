import { useState, type FormEvent } from 'react';
import { db } from '../db/db';
import { requestSync } from '../db/sync';
import { supabase } from '../lib/supabase';

export default function JoinForm() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function join(e: FormEvent) {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return setError('Enter the code and your name.');
    setBusy(true);
    setError('');
    const { error: failed } = await supabase.rpc('accept_invite', { p_code: code, p_name: name.trim() });
    if (failed) {
      setError(failed.message);
      setBusy(false);
      return;
    }
    // Start the download again so the new business comes down in full.
    await db.meta.filter((m) => String(m.key).startsWith('cursor:')).delete();
    requestSync(0);
    setBusy(false);
  }

  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="min-h-12 rounded-2xl border border-[#14653A] bg-white p-3 font-semibold text-green-800">I have an invite code</button>;
  }
  return (
    <form onSubmit={join} className="flex flex-col gap-3 rounded-2xl border border-[#D5DED3] bg-white p-4">
      <label className="flex flex-col gap-1">
        Invite code
        <input value={code} autoCapitalize="characters" onChange={(e) => setCode(e.target.value)} className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg uppercase" />
      </label>
      <label className="flex flex-col gap-1">
        Your name
        <input value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg" />
      </label>
      {error && <p role="alert" className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
      <button type="submit" disabled={busy} className="rounded-2xl bg-[#14653A] p-3 text-lg font-semibold text-white disabled:opacity-60">Join</button>
    </form>
  );
}
