import PageHeader from '../components/PageHeader';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import Icon, { type IconName } from '../components/Icon';
import Logo from '../components/Logo';
import { CARD, EYEBROW, FIELD, MUTED, NOTE_OK, PRIMARY } from '../lib/ledgerStyle';
import { typeLabel } from '../lib/businessTypes';
import type { View } from '../components/Nav';
import type { Perm } from '../lib/permissions';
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

export default function ProfileScreen({ business, member, email, can, go, onSettings, onBack }: {
  business: Business; member: Member; email: string; can: (p: Perm) => boolean; go: (v: View) => void;
  onSettings: () => void; onBack: () => void;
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

  const fields = [
    ['Business name', name, setName, 'organization'],
    ['Your name', owner, setOwner, 'name'],
    ['Phone', phone, setPhone, 'tel'],
    ['Address', address, setAddress, 'street-address'],
  ] as const;

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Profile" onBack={onBack} />

      <section className={`${CARD} flex flex-col items-center gap-1 px-5 pb-5 pt-6 text-center`}>
        <div className="relative">
          <Logo business={{ ...business, name, logo }} size="size-24" />
          {isOwner && (
            <label className="absolute -bottom-1 -right-1 flex size-10 cursor-pointer items-center justify-center rounded-full bg-[#14653A] text-white shadow-[0_6px_14px_-4px_rgba(15,74,44,0.7)] ring-4 ring-[#FFFDF8] dark:ring-[#18221C]">
              <span className="sr-only">Change business logo</span>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l1.6-2.5h6.8L17 8h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" /></svg>
              <input type="file" accept="image/*" onChange={pickLogo} className="sr-only" />
            </label>
          )}
        </div>
        <p className="mt-3 line-clamp-2 text-[22px] font-extrabold leading-tight tracking-tight">{name || business.name}</p>
        <p className={`text-[14px] ${MUTED}`}>{typeLabel(business.business_type)} · {member.role === 'owner' ? 'Owner' : member.role === 'manager' ? 'Manager' : 'Staff'}</p>
        <p className={`max-w-full truncate text-[13px] ${MUTED}`}>{email}</p>
      </section>

      <section aria-label="Menu" className={`${CARD} overflow-hidden lg:hidden`}>
        {([
          ['history', 'Sales history', 'Every sale, with search and dates', 'chart', true],
          ['customers', 'Customers', 'Names, phone numbers and credit limits', 'debt', true],
          ['team', 'Team', 'Staff, managers and invites', 'user', can('team')],
          ['help', 'Help and support', 'Quick answers, terms and privacy', 'help', true],
        ] as [View, string, string, IconName, boolean][]).filter((r) => r[4]).map(([key, title, sub, icon]) => (
          <button key={key} type="button" onClick={() => go(key)}
            className="flex min-h-[68px] w-full items-center gap-3.5 border-t border-[#E4DFCF] p-3.5 text-left transition first:border-t-0 active:bg-[#F6F3EA] dark:border-[#2A3A30] dark:active:bg-[#1D2A22]">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#1D2A22]/[0.06] text-[#1D2A22]/70 dark:bg-white/10 dark:text-white/70"><Icon name={icon} /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{title}</span>
              <span className={`block truncate text-[13px] ${MUTED}`}>{sub}</span>
            </span>
            <span className={MUTED}><Icon name="chevron" size={20} /></span>
          </button>
        ))}
      </section>

      <form onSubmit={save} className={`${CARD} flex flex-col gap-4 p-4`}>
        <h2 className={EYEBROW}>Details</h2>
        {fields.map(([label, value, set, auto]) => (
          <label key={label} className="flex flex-col gap-1.5">
            <span className={`text-[13px] font-semibold ${MUTED}`}>{label}</span>
            <input value={value} disabled={!isOwner} autoComplete={auto} onChange={(e) => set(e.target.value)} className={FIELD} />
          </label>
        ))}
        {note && <p role="status" className={NOTE_OK}>{note}</p>}
        {isOwner && <button type="submit" className={PRIMARY}>Save changes</button>}
      </form>

      <button type="button" onClick={onSettings} className={`${CARD} flex min-h-[68px] items-center gap-3.5 p-3.5 text-left transition active:scale-[0.99]`}>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#1D2A22]/[0.06] text-[#1D2A22]/70 dark:bg-white/10 dark:text-white/70">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6" /></svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">Settings</span>
          <span className={`block text-[13px] ${MUTED}`}>Appearance, PIN lock, password, data</span>
        </span>
        <span className={MUTED}><Icon name="chevron" size={20} /></span>
      </button>
    </main>
  );
}
