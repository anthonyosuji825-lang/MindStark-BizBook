import { useVocab } from '../lib/vocabulary';
import PageHeader from '../components/PageHeader';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import Icon, { type IconName } from '../components/Icon';
import Logo from '../components/Logo';
import { ChevronRight, Glyph, type GlyphName, Group, IconDisc, Row } from '../components/SettingsUI';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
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

const ROLE_LABEL = { owner: 'Owner', manager: 'Manager' } as const;

export default function ProfileScreen({ business, member, email, can, go, onSettings, onBack }: {
  business: Business; member: Member; email: string; can: (p: Perm) => boolean; go: (v: View) => void;
  onSettings: () => void; onBack: () => void;
}) {
  const vocab = useVocab();
  const isOwner = member.role === 'owner';
  const role = ROLE_LABEL[member.role as keyof typeof ROLE_LABEL] ?? 'Staff';

  // The details are read-only until the owner taps Edit.
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(business.name);
  const [owner, setOwner] = useState(member.display_name ?? '');
  const [phone, setPhone] = useState(business.phone ?? '');
  const [address, setAddress] = useState(business.address ?? '');
  const [logo, setLogo] = useState(business.logo ?? null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // The "saved" message goes away by itself.
  useEffect(() => {
    if (!note?.ok) return;
    const t = setTimeout(() => setNote(null), 3500);
    return () => clearTimeout(t);
  }, [note]);

  function startEdit() {
    setName(business.name);
    setOwner(member.display_name ?? '');
    setPhone(business.phone ?? '');
    setAddress(business.address ?? '');
    setLogo(business.logo ?? null);
    setNote(null);
    setEditing(true);
  }
  function cancelEdit() {
    setEditing(false);
    setNote(null);
  }

  async function pickLogo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setLogo(await toSmallImage(file));
      setNote({ ok: true, text: 'Tap Save changes to keep this logo.' });
    } catch {
      setNote({ ok: false, text: 'That picture could not be opened. Try another one.' });
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setNote({ ok: false, text: 'Enter your business name.' });
    setSaving(true);
    try {
      await db.transaction('rw', [db.businesses, db.members, db.outbox], async () => {
        await saveRow('businesses', {
          ...business, name: name.trim(), phone: phone.trim() || null, address: address.trim() || null,
          ...(logo ? { logo } : {}),
        });
        await saveRow('members', { ...member, display_name: owner.trim() });
      });
      setEditing(false);
      setNote({ ok: true, text: 'Details saved.' });
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : 'Could not save. Try again.' });
    } finally {
      setSaving(false);
    }
  }

  const shown = editing ? { ...business, name: name || business.name, logo } : business;

  const details: { label: string; icon: GlyphName; value: string; set: (v: string) => void; auto: string; empty: string }[] = [
    { label: 'Business name', icon: 'building', value: editing ? name : business.name, set: setName, auto: 'organization', empty: 'Not added' },
    { label: 'Your name', icon: 'user', value: editing ? owner : member.display_name ?? '', set: setOwner, auto: 'name', empty: 'Not added' },
    { label: 'Phone', icon: 'phone', value: editing ? phone : business.phone ?? '', set: setPhone, auto: 'tel', empty: 'Not added' },
    { label: 'Address', icon: 'pin', value: editing ? address : business.address ?? '', set: setAddress, auto: 'street-address', empty: 'Not added' },
  ];

  const shortcuts = ([
    ['history', vocab.history, `Every ${vocab.sales.toLowerCase().replace(/s$/, '')}, with search and dates`, 'chart', true],
    ['customers', vocab.customers, 'Names, phone numbers and credit limits', 'debt', true],
    ['team', 'Team', 'Staff, managers and invites', 'user', can('team')],
    ['help', 'Help and support', 'Quick answers, terms and privacy', 'help', true],
  ] as [View, string, string, IconName, boolean][]).filter((r) => r[4]);

  return (
    <>
      {/* Same cream page colour as the dashboard. */}
      <div aria-hidden="true" className="fixed inset-0 -z-10 bg-gradient-to-b from-[#FDF8EA] to-[#F6EED8] dark:from-[#101712] dark:to-[#101712]" />

      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-5 p-4 pb-10 lg:max-w-3xl lg:p-8">
        <PageHeader title="Profile" onBack={onBack} />

        {/* Who you are */}
        <section className="relative overflow-hidden rounded-[28px] bg-[linear-gradient(135deg,#1D5E39_0%,#12452A_55%,#0A3220_100%)] px-5 pb-6 pt-7 text-center text-white shadow-[0_24px_44px_-22px_rgba(10,50,32,0.9)] ring-1 ring-white/10">
          <div aria-hidden="true" className="pointer-events-none absolute -right-14 -top-20 size-64 rounded-full bg-[#F2C14E]/15 blur-3xl" />
          <div className="relative mx-auto w-fit">
            <span className="block rounded-[26px] ring-4 ring-white/15 [&>img]:rounded-[22px] [&>span]:rounded-[22px]"><Logo business={shown} size="size-24" /></span>
            {isOwner && editing && (
              <label className="absolute -bottom-1.5 -right-1.5 flex size-10 cursor-pointer items-center justify-center rounded-full bg-gradient-to-b from-[#F8D56A] to-[#DE9A1E] text-[#3A2600] shadow-[0_6px_14px_-4px_rgba(0,0,0,0.5)] ring-4 ring-[#12452A]">
                <span className="sr-only">Change business logo</span>
                <Glyph name="camera" className="size-[19px]" />
                <input type="file" accept="image/*" onChange={pickLogo} className="sr-only" />
              </label>
            )}
          </div>
          <h2 className="relative mt-4 line-clamp-2 text-[24px] font-extrabold leading-tight tracking-tight">{shown.name}</h2>
          <div className="relative mt-2 flex flex-wrap items-center justify-center gap-2 text-[14px]">
            <span className="text-white/80">{typeLabel(business.business_type)}</span>
            <span aria-hidden="true" className="size-1 rounded-full bg-white/40" />
            <span className="rounded-full bg-gradient-to-b from-[#FBE8B0] to-[#F2C96B] px-3 py-0.5 text-[12px] font-extrabold text-[#4A2E00]">{role}</span>
          </div>
          <p className="relative mt-2 max-w-full truncate text-[13px] text-white/70">{email}</p>
        </section>

        {note && <p role={note.ok ? 'status' : 'alert'} className={note.ok ? NOTE_OK : NOTE_WARN}>{note.text}</p>}

        {/* Details: shown plainly, edited only after tapping Edit */}
        <form onSubmit={save} className={`${CARD} flex flex-col gap-4 p-4 transition ${editing ? 'ring-2 ring-[#F6CB4F]/60' : ''}`}>
          <div className="flex min-h-10 items-center justify-between gap-3">
            <h2 className={`flex items-center gap-2 ${EYEBROW}`}>
              {editing && <span aria-hidden="true" className="size-2 rounded-full bg-[#E9A81C]" />}
              {editing ? 'Editing details' : 'Business details'}
            </h2>
            {isOwner && !editing && (
              <button type="button" onClick={startEdit}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#14653A]/30 bg-[#14653A]/[0.06] px-4 text-sm font-bold text-[#14653A] transition active:scale-95 dark:border-[#8FD6AC]/30 dark:bg-[#8FD6AC]/10 dark:text-[#8FD6AC]">
                <Glyph name="pencil" className="size-4" />
                Edit
              </button>
            )}
          </div>

          {!editing ? (
            <dl className="flex flex-col">
              {details.map((d) => (
                <div key={d.label} className="flex items-center gap-3.5 border-t border-[#E4DFCF] py-3.5 first:border-t-0 first:pt-1 dark:border-[#2A3A30]">
                  <IconDisc><Glyph name={d.icon} /></IconDisc>
                  <div className="min-w-0 flex-1">
                    <dt className={`text-[12px] font-semibold ${MUTED}`}>{d.label}</dt>
                    <dd className={`break-words text-[16px] font-bold leading-snug ${d.value ? '' : `!font-normal italic ${MUTED}`}`}>{d.value || d.empty}</dd>
                  </div>
                </div>
              ))}
              {!isOwner && <p className={`pt-1 text-[13px] ${MUTED}`}>Only the owner can change these details.</p>}
            </dl>
          ) : (
            <>
              {details.map((d, i) => (
                <label key={d.label} className="flex flex-col gap-1.5">
                  <span className={`text-[13px] font-semibold ${MUTED}`}>{d.label}</span>
                  <input value={d.value} autoFocus={i === 0} autoComplete={d.auto} onChange={(e) => d.set(e.target.value)} className={FIELD} />
                </label>
              ))}
              <div className="flex gap-2 pt-1">
                <button type="submit" disabled={saving} className={`${PRIMARY} !min-h-12 flex-1 !text-base`}>{saving ? 'Saving…' : 'Save changes'}</button>
                <button type="button" onClick={cancelEdit} className={GHOST}>Cancel</button>
              </div>
            </>
          )}
        </form>

        <Group title="More">
          {shortcuts.map(([key, title, sub, icon]) => (
            <Row key={key} className="lg:hidden" onClick={() => go(key)} title={title} sub={sub}
              icon={<IconDisc><Icon name={icon} /></IconDisc>} trailing={<ChevronRight />} />
          ))}
          <Row onClick={onSettings} title="Settings" sub="Appearance, PIN lock, password, data"
            icon={<IconDisc tone="gold"><svg aria-hidden="true" viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6" /></svg></IconDisc>}
            trailing={<ChevronRight />} />
        </Group>
      </main>
    </>
  );
}