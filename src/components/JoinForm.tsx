import { useState, type FormEvent } from 'react';
import { db } from '../db/db';
import { requestSync } from '../db/sync';
import { supabase } from '../lib/supabase';
import Icon from './Icon';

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

  const field = 'h-14 w-full rounded-[14px] border border-[#B9C6B8] bg-white px-3.5 text-lg font-semibold text-black outline-none placeholder:font-normal focus:border-[#14653A] focus:ring-4 focus:ring-[#14653A]/15';
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="flex min-h-[68px] items-center gap-3.5 rounded-[18px] border border-[#E4DFCF] bg-[#FFFDF8] p-3.5 text-left shadow-[0_1px_2px_rgba(29,42,34,0.05),0_8px_18px_-12px_rgba(29,42,34,0.22)] transition active:scale-[0.99] dark:border-[#2A3A30] dark:bg-[#18221C]">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#1D2A22]/[0.06] text-[#1D2A22]/70 dark:bg-white/10 dark:text-white/70"><Icon name="user" size={22} /></span>
        <span>
          <span className="block font-bold">I have an invite code</span>
          <span className="block text-[13px] text-[#6A6F62] dark:text-[#9FAEA4]">Join a business someone else owns.</span>
        </span>
      </button>
    );
  }
  return (
    <form onSubmit={join} className="flex flex-col gap-4 rounded-[20px] border border-[#E4DFCF] bg-[#FFFDF8] p-4 shadow-[0_1px_2px_rgba(29,42,34,0.05),0_8px_18px_-12px_rgba(29,42,34,0.22)] dark:border-[#2A3A30] dark:bg-[#18221C]">
      <h2 className="text-[17px] font-extrabold">Join with a code</h2>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold text-[#6A6F62] dark:text-[#9FAEA4]">Invite code</span>
        <input value={code} autoCapitalize="characters" onChange={(e) => setCode(e.target.value)} className={`${field} uppercase tracking-widest`} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold text-[#6A6F62] dark:text-[#9FAEA4]">Your name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} className={field} />
      </label>
      {error && (
        <p role="alert" className="flex items-start gap-2.5 rounded-[16px] bg-[#FFF4DC] p-3.5 text-[0.95rem] text-[#7A4B00]">
          <span className="mt-0.5 shrink-0"><Icon name="alert" size={20} /></span>{error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy}
          className="flex min-h-12 flex-1 items-center justify-center rounded-2xl bg-gradient-to-br from-[#14653A] to-[#0F4A2C] font-extrabold text-white shadow-[0_12px_22px_-10px_rgba(15,74,44,0.75)] transition enabled:active:scale-[0.98] disabled:opacity-60">
          {busy ? 'Joining…' : 'Join'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="min-h-12 rounded-2xl border border-[#B9C6B8] bg-white px-5 font-semibold dark:border-[#33453A]">Cancel</button>
      </div>
    </form>
  );
}
