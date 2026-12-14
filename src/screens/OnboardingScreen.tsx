import { useState, type FormEvent } from 'react';
import { db, saveRow, stamp } from '../db/db';
import type { Business, Member } from '../db/types';
import { BUSINESS_TYPES, type BusinessTypeKey } from '../lib/businessTypes';

export default function OnboardingScreen({ userId }: { userId: string }) {
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [type, setType] = useState<BusinessTypeKey | null>(null);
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
            business_type: type,
            template_keys: [type],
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
    <main className="mx-auto flex min-h-screen max-w-sm flex-col gap-6 p-6">
      <header className="rounded-3xl bg-[#0F4A2C] p-5 text-white">
        <h1 className="text-2xl font-bold">Let's set up your shop</h1>
        <p className="mt-1 text-[#C4E3CF]">This takes one minute. It all saves on your phone.</p>
      </header>

      <form onSubmit={submit} className="flex flex-col gap-5">
        <label className="flex flex-col gap-1 text-lg">
          Name of your business
          <input
            required
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg"
          />
        </label>
        <label className="flex flex-col gap-1 text-lg">
          Your name
          <input
            required
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg"
          />
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-lg">What do you sell?</legend>
          {BUSINESS_TYPES.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setType(t.key)}
              className={`rounded-xl border p-3 text-left text-lg ${
                type === t.key
                  ? 'border-[#14653A] bg-green-100 font-semibold'
                  : 'border-[#B9C6B8] bg-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </fieldset>

        {error && <p className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}

        <button
          type="submit"
          disabled={busy}
          className="rounded-2xl bg-[#14653A] p-4 text-xl font-semibold text-white disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Start'}
        </button>
      </form>
    </main>
  );
}