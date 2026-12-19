import { useState, type FormEvent } from 'react';
import { db, saveRow, stamp } from '../db/db';
import type { Business, Member } from '../db/types';
import BrandMark from '../components/BrandMark';
import JoinForm from '../components/JoinForm';
import TypeCards from '../components/TypeCards';
import { templateKey } from '../lib/businessTypes';
import { CARD, FIELD, MUTED, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';

export default function OnboardingScreen({ userId }: { userId: string }) {
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [type, setType] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!type) {
      setError('Please pick what you sell.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Business first, then the owner record, so the server finds the parent row.
      await db.transaction('rw', [db.businesses, db.members, db.outbox, db.meta], async () => {
        const business = await saveRow(
          'businesses',
          await stamp<Business>(null, {
            name: businessName.trim(),
            business_type: type.trim(),
            template_keys: [templateKey(type)],
            phone: null,
            address: null,
            currency: 'NGN',
            language: 'en',
          }),
        );
        await saveRow(
          'members',
          await stamp<Member>(business.id, {
            user_id: userId,
            role: 'owner',
            display_name: ownerName.trim(),
          }),
        );
      });
      // The app notices the new business by itself and moves to the home screen.
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#F6F3EA] text-[#1D2A22] dark:bg-[#101712] dark:text-[#E6EFE9]">
      <main className="mx-auto flex max-w-sm flex-col gap-5 px-4 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))] lg:max-w-xl lg:pt-12">
        <header className="flex flex-col gap-3 pt-2">
          <BrandMark className="size-12" />
          <div>
            <p className={`text-[11px] font-extrabold uppercase tracking-[0.14em] ${MUTED}`}>Welcome to BizBook</p>
            <h1 className="mt-1 text-[28px] font-extrabold leading-tight tracking-tight">Let's set up your business</h1>
            <p className={`mt-1.5 ${MUTED}`}>It takes one minute and saves on your phone.</p>
          </div>
        </header>

        <form onSubmit={submit} className="flex flex-col gap-5">
          <div className={`${CARD} flex flex-col gap-4 p-4`}>
            <label className="flex flex-col gap-1.5">
              <span className={`text-[13px] font-semibold ${MUTED}`}>Name of your business</span>
              <input required autoComplete="organization" value={businessName} onChange={(e) => setBusinessName(e.target.value)} className={FIELD} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={`text-[13px] font-semibold ${MUTED}`}>Your name</span>
              <input required autoComplete="name" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} className={FIELD} />
            </label>
          </div>

          <div className={`${CARD} p-4`}>
            <TypeCards value={type} onChange={setType} />
          </div>

          {error && <p role="alert" className={NOTE_WARN}>{error}</p>}

          <button type="submit" disabled={busy} className={PRIMARY}>{busy ? 'Saving…' : 'Start'}</button>
        </form>
        <JoinForm />
      </main>
    </div>
  );
}
