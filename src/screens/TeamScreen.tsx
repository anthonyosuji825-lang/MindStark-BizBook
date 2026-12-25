import { useVocab } from '../lib/vocabulary';
import Icon from '../components/Icon';
import WhatsAppIcon from '../components/WhatsAppIcon';
import { Tile } from '../components/ItemCards';
import PageHeader from '../components/PageHeader';
import { useEffect, useState } from 'react';
import NoteRulesCard from '../components/NoteRulesCard';
import PermissionsEditor from '../components/PermissionsEditor';
import { db, saveRow, todayLagos } from '../db/db';
import { formatNaira } from '../db/money';
import { whatsappShareLink } from '../db/summary';
import type { Business, DebtWriteOff, Member, Sale, StockMovement } from '../db/types';
import { accessSummary, allowed, defaultsFor } from '../lib/permissions';
import { requestSync } from '../db/sync';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { supabase } from '../lib/supabase';
import { useLive } from '../lib/useBusinessData';

const SEGMENT = 'grid grid-cols-2 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]';
const seg = (on: boolean) => `min-h-11 rounded-[11px] px-2 text-[14.5px] transition ${on
  ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
  : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`;
const ROLE: Record<string, string> = { owner: 'Owner', manager: 'Manager', staff: 'Staff' };
const ORDER: Record<string, number> = { owner: 0, manager: 1, staff: 2 };
const ROLE_CLS: Record<string, string> = {
  owner: 'bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]',
  manager: 'bg-[#FFF4DC] text-[#7A4B00] dark:bg-[#3A2C0B] dark:text-[#FFD27A]',
  staff: 'bg-[#1D2A22]/[0.07] text-[#4F5648] dark:bg-white/10 dark:text-[#B4C3B9]',
};
type Who = Member & { created_by?: string };

type Pending = { id: string; email: string; display_name: string | null; role: string };
async function fetchPending(businessId: string): Promise<Pending[]> {
  const { data: rows } = await supabase.from('pending_members').select('id,email,display_name,role')
    .eq('business_id', businessId).is('accepted_at', null).order('created_at', { ascending: false });
  return rows ?? [];
}

function MemberRow({ m, me }: { m: Member; me: Member }) {
  const [open, setOpen] = useState(false);
  const base = m.role === 'manager' ? 'manager' : 'staff';
  const [perms, setPerms] = useState<Record<string, boolean>>({ ...defaultsFor(base), ...m.permissions });
  const editable = me.role === 'owner' || m.role === 'staff';
  const mine = (key: string) => me.role === 'owner' || allowed(me, key as never);
  const change = (patch: Partial<Member>) => db.transaction('rw', [db.members, db.outbox], () => saveRow('members', { ...m, ...patch }));
  const who = m.display_name || 'Team member';
  const manageable = editable && m.role !== 'owner';
  const head = (
    <>
      <Tile name={who} size={46} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate font-bold">{who}</span>
          {m.id === me.id && <span className={`shrink-0 text-[12.5px] font-semibold ${MUTED}`}>You</span>}
        </span>
        <span className={`block truncate text-[13px] ${MUTED}`}>{accessSummary(m)}</span>
      </span>
      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-bold ${ROLE_CLS[m.role] ?? ROLE_CLS.staff}`}>{ROLE[m.role] ?? 'Staff'}</span>
      {manageable && <span className={`shrink-0 transition-transform ${MUTED} ${open ? 'rotate-90' : ''}`}><Icon name="chevron" size={18} /></span>}
    </>
  );

  return (
    <li className={`${CARD} overflow-hidden`}>
      {manageable ? (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
          className="flex min-h-[72px] w-full items-center gap-3 p-3.5 text-left transition active:bg-[#F6F3EA] dark:active:bg-[#1D2A22]">{head}</button>
      ) : (
        <div className="flex min-h-[72px] items-center gap-3 p-3.5">{head}</div>
      )}
      {manageable && open && (
        <div className="flex flex-col gap-5 border-t border-[#E4DFCF] p-4 dark:border-[#2A3A30]">
          <PermissionsEditor value={perms} onChange={setPerms} canGive={mine} role={base} />
          <div className="flex gap-2">
            <button type="button" className={`${PRIMARY} !min-h-12 flex-1 !text-base`} onClick={() => void change({ permissions: perms }).then(() => setOpen(false))}>Save changes</button>
            <button type="button" onClick={() => { setPerms({ ...defaultsFor(base), ...m.permissions }); setOpen(false); }} className={GHOST}>Cancel</button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4DFCF] pt-3 dark:border-[#2A3A30]">
            {me.role === 'owner' ? (
              <button type="button" className="min-h-11 font-semibold text-[#14653A] dark:text-[#8FD6AC]"
                onClick={() => {
                  const next = m.role === 'staff' ? 'manager' : 'staff';
                  if (confirm(`Make ${who} a ${next}? Their permissions will reset to the ${next} defaults.`)) {
                    void change({ role: next, permissions: defaultsFor(next) }).then(() => setOpen(false));
                  }
                }}>
                {m.role === 'staff' ? 'Make manager' : 'Make staff'}
              </button>
            ) : <span />}
            <button type="button" className="min-h-11 font-semibold text-[#A12A1D] dark:text-[#FFB4A8]"
              onClick={() => { if (confirm(`Remove ${who}? They will lose access.`)) void change({ deleted_at: new Date().toISOString() }); }}>
              Remove from team
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <span className="flex size-6 items-center justify-center rounded-full bg-[#14653A] text-[12px] font-extrabold text-white dark:bg-[#3F9B66]">{n}</span>
        <h3 className="text-[15px] font-extrabold">{title}</h3>
      </div>
      {children}
    </div>
  );
}

export default function TeamScreen({ business, me, onBack }: { business: Business; me: Member; onBack: () => void }) {
  const vocab = useVocab();
  const [role, setRole] = useState<'staff' | 'manager'>('staff');
  const [perms, setPerms] = useState(defaultsFor('staff'));
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<'email' | 'code'>('email');
  const [pName, setPName] = useState('');
  const [pEmail, setPEmail] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState<Pending[]>([]);
  const [error, setError] = useState('');
  const [prices, setPrices] = useState<{ id: string; item_id: string; old_kobo: number; new_kobo: number; changed_by: string | null; changed_at: string }[]>([]);
  const itemNames = useLive(async () => new Map((await db.items.where('business_id').equals(business.id).toArray()).map((i) => [i.id, i.name])),
    new Map<string, string>(), [business.id]);

  useEffect(() => {
    if (!allowed(me, 'reports')) return;
    // Held on the server only, so this needs a connection. The table appears once its database script has been run.
    void supabase.from('price_log').select('*').eq('business_id', business.id)
      .order('changed_at', { ascending: false }).limit(15).then(({ data: rows }) => setPrices(rows ?? []));
  }, [business.id, me]);

  const data = useLive(async () => {
    const today = todayLagos();
    const members = (await db.members.where('business_id').equals(business.id).toArray()).filter((m) => !m.deleted_at);
    const sales = await db.sales.where('[business_id+occurred_on]').between([business.id, today], [business.id, today], true, true).toArray();
    const cancels = sales.filter((s) => s.reverses_id && !s.deleted_at);
    const undone = new Set(cancels.map((s) => s.reverses_id));
    const real = sales.filter((s) => !s.reverses_id && !s.deleted_at && !undone.has(s.id));
    const lost = await db.stock_movements.filter((x) => x.business_id === business.id && x.reason === 'write_off'
      && x.change_qty < 0 && x.occurred_on === today && !x.deleted_at).toArray();
    const gaveUp = await db.debt_write_offs.filter((x) => x.business_id === business.id && x.occurred_on === today && !x.deleted_at).toArray();
    return { members, real, cancels, lost, gaveUp };
  }, { members: [] as Member[], real: [] as Sale[], cancels: [] as Sale[], lost: [] as StockMovement[], gaveUp: [] as DebtWriteOff[] }, [business.id]);

  const name = (uid?: string | null) => data.members.find((m) => m.user_id === uid)?.display_name || 'Someone';
  const by = (s: Sale) => (s as Sale & { created_by?: string }).created_by;
  const people = [...new Set(data.real.map(by))];
  const canSeeActivity = allowed(me, 'reports');

  const loadPending = () => (allowed(me, 'team') ? fetchPending(business.id).then(setPending) : Promise.resolve());
  useEffect(() => {
    if (!allowed(me, 'team')) return;
    void fetchPending(business.id).then(setPending);
  }, [business.id, me]);

  async function addByEmail() {
    setError('');
    setNotice('');
    const { data: result, error: failed } = await supabase.rpc('add_member_by_email', {
      p_business: business.id, p_email: pEmail, p_name: pName, p_role: role, p_permissions: perms,
    });
    if (failed) return setError(failed.message);
    const who = pName.trim() || pEmail.trim();
    setNotice(result === 'added'
      ? `${who} has been added and can open BizBook now.`
      : `${who} is on the waiting list. They sign up with ${pEmail.trim().toLowerCase()} and their own password, confirm the email, and they join automatically.`);
    setPName('');
    setPEmail('');
    void loadPending();
    requestSync(0);
  }

  async function cancelPending(id: string) {
    await supabase.rpc('cancel_pending', { p_id: id });
    void loadPending();
  }

  async function invite() {
    setError('');
    const { data: made, error: failed } = await supabase.rpc('create_invite', { p_business: business.id, p_role: role, p_permissions: perms });
    if (failed) return setError(failed.message);
    setCode(made as string);
  }

  const share = `Join ${business.name} on BizBook. Open BizBook, sign up or sign in, tap "I have an invite code" and enter: ${code}. The code works once and expires in 24 hours.`;

  const [adding, setAdding] = useState(false);
  const mineCan = (k: string) => me.role === 'owner' || allowed(me, k as never);
  const label = `text-[13px] font-semibold ${MUTED}`;

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-5xl lg:p-8">
      <PageHeader title="Team" onBack={onBack} />

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4">
          <section>
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className={EYEBROW}>People · {data.members.length}</h2>
              {pending.length > 0 && <span className={`text-[12.5px] font-semibold ${MUTED}`}>{pending.length} waiting to join</span>}
            </div>
            <ul className="flex flex-col gap-2.5">
              {[...data.members].sort((a, b) => ORDER[a.role] - ORDER[b.role]).map((m) => <MemberRow key={m.id} m={m as Who} me={me} />)}
            </ul>
          </section>

          {me.role === 'owner' && <NoteRulesCard business={business} />}

          {pending.length > 0 && (
            <section>
              <h2 className={`mb-2 ${EYEBROW}`}>Waiting to join</h2>
              <ul className={`${CARD} divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
                {pending.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 p-3.5">
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{p.display_name || p.email}</span>
                      <span className={`block truncate text-[13px] ${MUTED}`}>{p.email} · {ROLE[p.role] ?? 'Staff'}</span>
                    </span>
                    <button type="button" onClick={() => void cancelPending(p.id)} className="min-h-11 shrink-0 px-1 font-semibold text-[#A12A1D] dark:text-[#FFB4A8]">Cancel</button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {canSeeActivity && (
            <section>
              <h2 className={`mb-2 ${EYEBROW}`}>Today</h2>
              <div className={`${CARD} flex flex-col gap-3 p-4`}>
                {people.length === 0 && <p className={MUTED}>No {vocab.sales.toLowerCase()} yet today.</p>}
                {people.map((uid) => {
                  const own = data.real.filter((s) => by(s) === uid);
                  return (
                    <div key={uid ?? 'none'} className="flex items-center gap-3">
                      <Tile name={name(uid)} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{name(uid)}</span>
                        <span className={`text-[13px] ${MUTED}`}>{own.length} sale{own.length === 1 ? '' : 's'}</span>
                      </span>
                      <span className="font-extrabold tabular-nums">{formatNaira(own.reduce((a, s) => a + s.total_kobo, 0))}</span>
                    </div>
                  );
                })}
                {data.cancels.length > 0 && (
                  <div className={NOTE_WARN + ' flex-col !gap-1'}>
                    <p className="font-bold">Cancelled today</p>
                    {data.cancels.map((s) => <p key={s.id}>{name(by(s))} cancelled {formatNaira(-s.total_kobo)}</p>)}
                  </div>
                )}
                {(data.lost.length > 0 || data.gaveUp.length > 0) && (
                  <div className={NOTE_WARN + ' flex-col !gap-1'}>
                    <p className="font-bold">Written off today</p>
                    {data.lost.map((m) => <p key={m.id}>{name(by(m as unknown as Sale))} wrote off {Math.abs(m.change_qty)} × {itemNames.get(m.item_id) ?? 'item'}</p>)}
                    {data.gaveUp.map((w) => <p key={w.id}>{name(by(w as unknown as Sale))} gave up {formatNaira(w.amount_kobo)} of debt</p>)}
                  </div>
                )}
                <p className={`text-[12.5px] ${MUTED}`}>Shows what each person's phone has synced so far.</p>
              </div>
            </section>
          )}

          {prices.length > 0 && (
            <section>
              <h2 className={`mb-2 ${EYEBROW}`}>Recent price changes</h2>
              <ul className={`${CARD} divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
                {prices.map((p) => (
                  <li key={p.id} className="flex flex-col p-3.5">
                    <span className="font-semibold">{itemNames.get(p.item_id) ?? 'Item'}: {formatNaira(p.old_kobo)} → {formatNaira(p.new_kobo)}</span>
                    <span className={`text-[13px] ${MUTED}`}>{name(p.changed_by)} · {new Date(p.changed_at).toLocaleString('en-NG')}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {allowed(me, 'team') && (adding ? (
          <section className={`${CARD} flex flex-col gap-6 p-4 lg:sticky lg:top-6`}>
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-extrabold">Add someone</h2>
              <button type="button" onClick={() => { setAdding(false); setError(''); setNotice(''); setCode(''); }} className="min-h-11 px-1 font-semibold underline">Close</button>
            </div>

            <Step n={1} title="Who are they?">
              <div className={SEGMENT}>
                {([['email', 'By email'], ['code', 'With a code']] as const).map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={mode === k} onClick={() => { setMode(k); setError(''); setNotice(''); setCode(''); }}
                    className={seg(mode === k)}>{l}</button>
                ))}
              </div>
              {mode === 'email' ? (
                <>
                  <label className="flex flex-col gap-1.5"><span className={label}>Their name</span>
                    <input value={pName} onChange={(e) => setPName(e.target.value)} className={FIELD} />
                  </label>
                  <label className="flex flex-col gap-1.5"><span className={label}>Their email</span>
                    <input type="email" inputMode="email" autoCapitalize="none" value={pEmail} onChange={(e) => setPEmail(e.target.value)} className={FIELD} />
                  </label>
                </>
              ) : (
                <p className={`text-[13.5px] leading-snug ${MUTED}`}>You get a code to send on WhatsApp. It works once and expires in 24 hours.</p>
              )}
            </Step>

            {me.role === 'owner' && (
              <Step n={2} title="Their role">
                <div className={SEGMENT}>
                  {(['staff', 'manager'] as const).map((r) => (
                    <button key={r} type="button" aria-pressed={role === r} onClick={() => { setRole(r); setPerms(defaultsFor(r)); setCode(''); }} className={seg(role === r)}>
                      {r === 'staff' ? 'Staff' : 'Manager'}
                    </button>
                  ))}
                </div>
                <p className={`text-[13px] leading-snug ${MUTED}`}>{role === 'staff' ? 'Staff can sell and see customers. You choose the rest below.' : 'Managers start with everything switched on. You can turn things off below.'}</p>
              </Step>
            )}

            <Step n={me.role === 'owner' ? 3 : 2} title="What can they do?">
              <PermissionsEditor value={perms} onChange={(p) => { setPerms(p); setCode(''); }} canGive={mineCan} role={role} />
            </Step>

            {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
            {notice && <p role="status" className={NOTE_OK}>{notice}</p>}
            {mode === 'email' ? (
              <button type="button" onClick={() => void addByEmail()} className={PRIMARY}>Add person</button>
            ) : code ? (
              <>
                <p className="rounded-[16px] bg-[#1D2A22]/[0.06] py-4 text-center text-3xl font-extrabold tracking-[0.2em] dark:bg-white/[0.07]">{code}</p>
                <a href={whatsappShareLink(share)} target="_blank" rel="noreferrer" className={PRIMARY}><WhatsAppIcon size={20} />Send on WhatsApp</a>
                <p className={`text-center text-[13px] ${MUTED}`}>Works once and expires in 24 hours.</p>
              </>
            ) : (
              <button type="button" onClick={() => void invite()} className={PRIMARY}>Create invite code</button>
            )}
          </section>
        ) : (
          <button type="button" onClick={() => setAdding(true)}
            className={`${CARD} flex min-h-16 items-center gap-3 p-3.5 text-left font-bold transition active:scale-[0.98] lg:order-last`}>
            <span className="flex size-10 items-center justify-center rounded-full bg-[#14653A] text-white dark:bg-[#3F9B66]"><Icon name="plus" size={20} /></span>
            <span className="flex-1">Add someone to your team<span className={`block text-[13px] font-medium ${MUTED}`}>By email or with an invite code</span></span>
            <span className={MUTED}><Icon name="chevron" size={18} /></span>
          </button>
        ))}
      </div>
    </main>
  );
}
