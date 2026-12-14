import { useState, type FormEvent } from 'react';
import Logo from '../components/Logo';
import { db, saveRow, stamp } from '../db/db';
import type { Business, Member } from '../db/types';
import { BUSINESS_TYPES } from '../lib/businessTypes';

const label = (key: string) => BUSINESS_TYPES.find((t) => t.key === key)?.label ?? key;

export default function BusinessScreen({ businesses, current, member, onSwitch }: {
  businesses: Business[]; current: Business; member: Member; onSwitch: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [error, setError] = useState('');

  async function changeType(next: string) {
    await db.transaction('rw', [db.businesses, db.outbox], () =>
      saveRow('businesses', { ...current, business_type: next, template_keys: [next] }));
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !type) return setError('Enter a name and pick a business type.');
    try {
      let id = '';
      // Business first, then the owner record, so the server finds the parent row.
      await db.transaction('rw', [db.businesses, db.members, db.outbox, db.meta], async () => {
        const business = await saveRow('businesses', await stamp<Business>(null, {
          name: name.trim(), business_type: type, template_keys: [type],
          phone: null, address: null, currency: 'NGN', language: 'en',
        }));
        await saveRow('members', await stamp<Member>(business.id, {
          user_id: member.user_id, role: 'owner', display_name: member.display_name,
        }));
        id = business.id;
      });
      onSwitch(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const options = BUSINESS_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col gap-4 p-5 pb-10 lg:max-w-3xl lg:p-8">
      <header className="-mx-5 -mt-5 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <h1 className="text-2xl font-bold">My businesses</h1>
      </header>

      <ul className="grid gap-3 lg:grid-cols-2">
        {businesses.map((b) => (
          <li key={b.id}>
            <button type="button" onClick={() => onSwitch(b.id)}
              className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left ${
                b.id === current.id ? 'border-[#14653A] bg-[#DDF0E2] ring-1 ring-[#14653A]' : 'border-[#D5DED3] bg-white'}`}>
              <Logo business={b} />
              <span className="flex-1">
                <span className="block font-semibold">{b.name}</span>
                <span className="block text-sm text-[#55645A]">{label(b.business_type)}</span>
              </span>
              {b.id === current.id && <span className="text-sm font-semibold">Current</span>}
            </button>
          </li>
        ))}
      </ul>

      {member.role === 'owner' && (
        <label className="flex flex-col gap-3 rounded-2xl border border-[#D5DED3] bg-white p-4">
          Business type for {current.name}
          <select value={current.business_type} onChange={(e) => void changeType(e.target.value)} className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg">
            {options}
          </select>
        </label>
      )}

      {!adding ? (
        <button type="button" onClick={() => setAdding(true)} className="rounded-2xl bg-[#14653A] p-4 text-lg font-semibold text-white">Add a business</button>
      ) : (
        <form onSubmit={add} className="flex flex-col gap-3 rounded-2xl border border-[#D5DED3] bg-white p-4">
          <label className="flex flex-col gap-1">
            Business name
            <input value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg" />
          </label>
          <label className="flex flex-col gap-1">
            Business type
            <select value={type} onChange={(e) => setType(e.target.value)} className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg">
              <option value="">Pick one</option>
              {options}
            </select>
          </label>
          {error && <p role="alert" className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
          <button type="submit" className="rounded-2xl bg-[#14653A] p-4 text-lg font-semibold text-white">Save business</button>
          <button type="button" onClick={() => setAdding(false)} className="min-h-11 underline">Cancel</button>
        </form>
      )}
    </main>
  );
}
