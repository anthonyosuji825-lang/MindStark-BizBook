import Icon, { type IconName } from '../components/Icon';
import type { View } from '../components/Nav';
import type { Perm } from '../lib/permissions';
import { takesJobs } from '../lib/jobs';
import PageHeader from '../components/PageHeader';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import Logo from '../components/Logo';
import { db, saveRow } from '../db/db';
import type { Business, Member } from '../db/types';

/** Shrinks the picked picture so it is quick to save and sync. */
async function toSmallImage(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 256 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.8);
}

export default function ProfileScreen({ business, member, email, can, go, onSettings, onBusinesses }: {
  business: Business; member: Member; email: string; can: (p: Perm) => boolean; go: (v: View) => void;
  onSettings: () => void; onBusinesses: () => void;
}) {
  const [name, setName] = useState(business.name);
  const [owner, setOwner] = useState(member.display_name ?? '');
  const [phone, setPhone] = useState(business.phone ?? '');
  const [address, setAddress] = useState(business.address ?? '');
  const [logo, setLogo] = useState(business.logo ?? null);
  const [note, setNote] = useState('');
  const isOwner = member.role === 'owner';

  async function pickLogo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setLogo(await toSmallImage(file));
      setNote('Tap Save to keep this logo.');
    } catch {
      setNote('That picture could not be opened. Try another one.');
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setNote('Enter your business name.');
    await db.transaction('rw', [db.businesses, db.members, db.outbox], async () => {
      await saveRow('businesses', {
        ...business, name: name.trim(), phone: phone.trim() || null, address: address.trim() || null,
        ...(logo ? { logo } : {}),
      });
      await saveRow('members', { ...member, display_name: owner.trim() });
    });
    setNote('Saved.');
  }

  return (
    <main className="mx-auto flex w-full flex-1 max-w-sm flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Profile" action={
        <span className="flex gap-2">
          <button type="button" onClick={onBusinesses} className="min-h-11 rounded-[14px] border border-[#E3EAE1] bg-white px-3.5 font-semibold">Businesses</button>
          <button type="button" onClick={onSettings} className="min-h-11 rounded-[14px] border border-[#E3EAE1] bg-white px-3.5 font-semibold">Settings</button>
        </span>
      } />

      <section aria-label="Menu" className="overflow-hidden rounded-[20px] border border-[#E3EAE1] bg-white shadow-[0_1px_2px_rgba(14,26,19,0.06),0_12px_24px_-16px_rgba(14,26,19,0.28)] lg:hidden">
        <h2 className="px-4 pb-1 pt-4 text-[17px] font-extrabold">Menu</h2>
        {([
          ['customers', 'Customers', 'Names, phone numbers and credit limits', 'debt', true],
          ['team', 'Team', 'Staff, managers and invites', 'team', can('team')],
          ['jobs', 'Jobs', 'Drop-offs and pickup dates', 'job', takesJobs(business.business_type)],
          ['items', 'Items and stock', 'Prices, restock and lost stock', 'stock', true],
          ['debts', 'Who owes me', 'Debts and reminders', 'debt', true],
          ['expenses', 'Expenses', 'Record spending', 'expense', can('expenses')],
          ['profit', 'Profit and loss', 'Today, week or month', 'chart', can('reports')],
          ['summary', "Today's summary", 'The day at a glance', 'summary', can('reports')],
        ] as [View, string, string, IconName, boolean][]).filter((r) => r[4]).map(([key, title, sub, icon]) => (
          <button key={key} type="button" onClick={() => go(key)}
            className="flex min-h-14 w-full items-center gap-3 border-t border-[#E3EAE1] px-4 py-2.5 text-left first:border-t-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#E6F2E9] text-[#14653A]"><Icon name={icon} /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{title}</span>
              <span className="block truncate text-[13px] text-[#5B6B60]">{sub}</span>
            </span>
            <span className="text-[#5B6B60]"><Icon name="chevron" size={18} /></span>
          </button>
        ))}
      </section>


      <form onSubmit={save} className="flex flex-col gap-3 rounded-2xl border border-[#E3EAE1] bg-white p-4">
        <div className="flex items-center gap-4">
          <Logo business={{ ...business, name, logo }} size="size-20" />
          {isOwner && (
            <label className="flex flex-col gap-1 font-semibold">
              Business logo
              <input type="file" accept="image/*" onChange={pickLogo} className="w-full text-sm font-normal" />
            </label>
          )}
        </div>
        {([
          ['Business name', name, setName, !isOwner], ['Your name', owner, setOwner, !isOwner],
          ['Phone', phone, setPhone, !isOwner], ['Address', address, setAddress, !isOwner],
        ] as const).map(([label, value, set, locked]) => (
          <label key={label} className="flex flex-col gap-1">
            {label}
            <input value={value} disabled={locked} onChange={(e) => set(e.target.value)} className="rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg" />
          </label>
        ))}
        <p className="text-sm text-[#55645A]">Signed in as {email}</p>
        {note && <p role="status" className="rounded-2xl bg-green-100 p-3 text-green-900">{note}</p>}
        {isOwner && <button type="submit" className="rounded-2xl bg-[#14653A] p-4 text-lg font-semibold text-white">Save changes</button>}
      </form>
    </main>
  );
}
