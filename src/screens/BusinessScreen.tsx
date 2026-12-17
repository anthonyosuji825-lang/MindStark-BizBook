import PageHeader from '../components/PageHeader';
import Icon from '../components/Icon';
import { useState, type FormEvent } from 'react';
import Logo from '../components/Logo';
import { db, saveRow, stamp } from '../db/db';
import type { Business, Member } from '../db/types';
import JoinForm from '../components/JoinForm';
import TypeCards from '../components/TypeCards';
import TypeIcon from '../components/TypeIcon';
import { templateKey, typeLabel } from '../lib/businessTypes';


const PAPER_EDGE = 'border border-[#E4DFCF] bg-[#FFFDF8] dark:border-[#2A3A30] dark:bg-[#18221C]';
const SHADOW = 'shadow-[0_1px_2px_rgba(29,42,34,0.05),0_8px_18px_-12px_rgba(29,42,34,0.22)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_10px_20px_-12px_rgba(0,0,0,0.8)]';
const SHADOW_LG = 'shadow-[0_1px_2px_rgba(29,42,34,0.06),0_16px_32px_-16px_rgba(29,42,34,0.3)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_18px_34px_-14px_rgba(0,0,0,0.85)]';
const CARD = `${PAPER_EDGE} ${SHADOW} rounded-[20px]`;
const RULE = 'border-[#E4DFCF] dark:border-[#2A3A30]';
const MUTED = 'text-[#6A6F62] dark:text-[#9FAEA4]';
const ROLE = { owner: 'Owner', manager: 'Manager', staff: 'Staff' } as const;
const PRIMARY = 'flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#14653A] to-[#0F4A2C] text-lg font-extrabold text-white shadow-[0_14px_26px_-10px_rgba(15,74,44,0.75),0_2px_4px_rgba(15,74,44,0.3)] transition active:scale-[0.98]';
const GHOST = 'min-h-12 rounded-2xl border border-[#B9C6B8] bg-white px-5 font-semibold dark:border-[#33453A]';

export default function BusinessScreen({ businesses, current, member, onSwitch, onBack }: {
  businesses: Business[]; current: Business; member: Member; onSwitch: (id: string) => void; onBack?: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [error, setError] = useState('');

  const [newType, setNewType] = useState<string | null>(null);

  async function changeType(next: string) {
    await db.transaction('rw', [db.businesses, db.outbox], () =>
      saveRow('businesses', { ...current, business_type: next, template_keys: [templateKey(next)] }));
    setNewType(null);
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !type) return setError('Enter a name and pick a business type.');
    try {
      let id = '';
      // Business first, then the owner record, so the server finds the parent row.
      await db.transaction('rw', [db.businesses, db.members, db.outbox, db.meta], async () => {
        const business = await saveRow('businesses', await stamp<Business>(null, {
          name: name.trim(), business_type: type.trim(), template_keys: [templateKey(type)],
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


  const others = businesses.filter((b) => b.id !== current.id);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="My businesses" onBack={onBack} />

      <section className={`${PAPER_EDGE} ${SHADOW_LG} overflow-hidden rounded-[22px]`}>
        <div className="flex items-center gap-4 p-5">
          <Logo business={current} size="size-16" />
          <div className="min-w-0">
            <p className={`text-[11px] font-bold uppercase tracking-[0.16em] ${MUTED}`}>Active business</p>
            <p className="mt-1 line-clamp-2 text-[22px] font-extrabold leading-[1.15] tracking-tight">{current.name}</p>
          </div>
        </div>
        <dl className={`divide-y border-t text-[14px] ${RULE} divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
          <div className="flex items-center justify-between gap-3 px-5 py-3">
            <dt className={MUTED}>Type</dt>
            <dd className="flex min-w-0 items-center gap-2 font-semibold"><TypeIcon type={templateKey(current.business_type)} size={17} /><span className="truncate">{typeLabel(current.business_type)}</span></dd>
          </div>
          <div className="flex items-center justify-between gap-3 px-5 py-3">
            <dt className={MUTED}>Your role</dt>
            <dd className="font-semibold">{ROLE[member.role as keyof typeof ROLE] ?? member.role}</dd>
          </div>
        </dl>
        {member.role === 'owner' && newType === null && (
          <button type="button" onClick={() => setNewType(current.business_type)}
            className={`flex min-h-12 w-full items-center justify-between gap-3 border-t px-5 text-left text-[14px] font-bold text-[#14653A] dark:text-[#8FD6AC] ${RULE}`}>
            Change business type
            <Icon name="chevron" size={18} />
          </button>
        )}
      </section>

      {member.role === 'owner' && newType !== null && (
        <div className={`${CARD} flex flex-col gap-4 p-4`}>
          <TypeCards value={newType} onChange={setNewType} />
          <div className="flex gap-2">
            <button type="button" onClick={() => void changeType(newType.trim())} className={`${PRIMARY} !min-h-12 flex-1 !text-base`}>Save type</button>
            <button type="button" onClick={() => setNewType(null)} className={GHOST}>Cancel</button>
          </div>
        </div>
      )}

      {others.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className={`text-[11px] font-extrabold uppercase tracking-[0.14em] ${MUTED}`}>Switch to</h2>
            <span className={`text-[12px] font-semibold ${MUTED}`}>{others.length}</span>
          </div>
          <ul className="grid gap-2.5 lg:grid-cols-2">
            {others.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => onSwitch(b.id)}
                  className={`${CARD} flex min-h-[72px] w-full items-center gap-3 p-3 text-left transition active:scale-[0.99] active:bg-[#F6F3EA] dark:active:bg-[#1D2A22]`}>
                  <Logo business={b} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{b.name}</span>
                    <span className={`block truncate text-[13px] ${MUTED}`}>{typeLabel(b.business_type)}</span>
                  </span>
                  <span className={MUTED}><Icon name="chevron" size={20} /></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!adding ? (
        <button type="button" onClick={() => setAdding(true)} className={PRIMARY}>
          <Icon name="plus" size={22} />Add another business
        </button>
      ) : (
        <form onSubmit={add} className={`${CARD} flex flex-col gap-4 p-4`}>
          <h2 className="text-[17px] font-extrabold">New business</h2>
          <label className="flex flex-col gap-1.5">
            <span className={`text-[13px] font-semibold ${MUTED}`}>Business name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ngozi Fashion"
              className="h-14 rounded-[14px] border border-[#B9C6B8] bg-white px-3.5 text-lg font-semibold text-black outline-none placeholder:font-normal focus:border-[#14653A] focus:ring-4 focus:ring-[#14653A]/15" />
          </label>
          <TypeCards value={type} onChange={setType} />
          {error && (
            <p role="alert" className="flex items-start gap-2.5 rounded-[16px] bg-[#FFF4DC] p-3.5 text-[0.95rem] text-[#7A4B00]">
              <span className="mt-0.5 shrink-0"><Icon name="alert" size={20} /></span>{error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="submit" className={`${PRIMARY} !min-h-12 flex-1 !text-base`}>Save business</button>
            <button type="button" onClick={() => setAdding(false)} className={GHOST}>Cancel</button>
          </div>
        </form>
      )}

      <JoinForm />
    </main>
  );
}
