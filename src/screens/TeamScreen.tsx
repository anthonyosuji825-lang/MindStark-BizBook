import Icon from '../components/Icon';
import { Tile } from '../components/ItemCards';
import PageHeader from '../components/PageHeader';
import { useEffect, useState } from 'react';
import Switches from '../components/Switches';
import { db, saveRow, todayLagos } from '../db/db';
import { formatNaira } from '../db/money';
import { whatsappShareLink } from '../db/summary';
import type { Business, DebtWriteOff, Member, Sale, StockMovement } from '../db/types';
import { allowed, defaultsFor } from '../lib/permissions';
import { requestSync } from '../db/sync';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { supabase } from '../lib/supabase';
import { useLive } from '../lib/useBusinessData';

const card = `${CARD} flex flex-col gap-3 p-4`;
const SEGMENT = 'grid grid-cols-2 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]';
const seg = (on: boolean) => `min-h-11 rounded-[11px] px-2 text-[14.5px] transition ${on
  ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
  : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`;
const ROLE: Record<string, string> = { owner: 'Owner', manager: 'Manager', staff: 'Staff' };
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
  const [perms, setPerms] = useState<Record<string, boolean>>({ ...defaultsFor(m.role === 'manager' ? 'manager' : 'staff'), ...m.permissions });
  const editable = me.role === 'owner' || m.role === 'staff';
  const mine = (key: string) => me.role === 'owner' || allowed(me, key as never);
  const change = (patch: Partial<Member>) => db.transaction('rw', [db.members, db.outbox], () => saveRow('members', { ...m, ...patch }));
  const who = m.display_name || 'Team member';
  const manageable = editable && m.role !== 'owner';

  return (
    <li className={card}>
      <div className="flex items-center gap-3">
        <Tile name={who} size={44} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{who}</span>
          {m.id === me.id && <span className={`text-[13px] ${MUTED}`}>You</span>}
        </span>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12.5px] font-bold ${ROLE_CLS[m.role] ?? ROLE_CLS.staff}`}>{ROLE[m.role] ?? 'Staff'}</span>
      </div>
      {manageable && !open && (
        <div className="grid grid-cols-2 gap-2 border-t border-[#E4DFCF] pt-3 dark:border-[#2A3A30]">
          <button type="button" onClick={() => setOpen(true)} className={GHOST}>Permissions</button>
          {me.role === 'owner' ? (
            <button type="button" className={GHOST}
              onClick={() => {
                const next = m.role === 'staff' ? 'manager' : 'staff';
                if (confirm(`Make ${who} a ${next}? Their permissions will reset to the ${next} defaults.`)) {
                  void change({ role: next, permissions: defaultsFor(next) });
                }
              }}>
              {m.role === 'staff' ? 'Make manager' : 'Make staff'}
            </button>
          ) : <span />}
        </div>
      )}
      {manageable && open && (
        <>
          <Switches value={perms} onChange={setPerms} canGive={mine} />
          <div className="flex gap-2">
            <button type="button" className={`${PRIMARY} !min-h-12 flex-1 !text-base`} onClick={() => void change({ permissions: perms }).then(() => setOpen(false))}>Save</button>
            <button type="button" onClick={() => setOpen(false)} className={GHOST}>Cancel</button>
          </div>
          <button type="button" className="min-h-11 font-semibold text-[#A12A1D] dark:text-[#FFB4A8]"
            onClick={() => { if (confirm(`Remove ${who}? They will lose access.`)) void change({ deleted_at: new Date().toISOString() }); }}>
            Remove from team
          </button>
        </>
      )}
    </li>
  );
}

export default function TeamScreen({ business, me, onBack }: { business: Business; me: Member; onBack: () => void }) {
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

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Team" onBack={onBack} />

      {canSeeActivity && (
        <section className={card}>
          <h2 className={EYEBROW}>Today</h2>
          {people.length === 0 && <p className={MUTED}>No sales yet today.</p>}
          {people.map((uid) => {
            const mine = data.real.filter((s) => by(s) === uid);
            return (
              <div key={uid ?? 'none'} className="flex items-center gap-3">
                <Tile name={name(uid)} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{name(uid)}</span>
                  <span className={`text-[13px] ${MUTED}`}>{mine.length} sale{mine.length === 1 ? '' : 's'}</span>
                </span>
                <span className="font-extrabold tabular-nums">{formatNaira(mine.reduce((a, s) => a + s.total_kobo, 0))}</span>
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
          <p className={`text-[13px] ${MUTED}`}>Shows what each person's phone has synced so far.</p>
        </section>
      )}

      <section>
        <h2 className={`mb-2 ${EYEBROW}`}>Your team · {data.members.length}</h2>
        <ul className="flex flex-col gap-3">
          {data.members.map((m) => <MemberRow key={m.id} m={m as Who} me={me} />)}
        </ul>
      </section>

      {pending.length > 0 && (
        <section className={card}>
          <h2 className={EYEBROW}>Waiting to join</h2>
          {pending.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 border-t border-[#E4DFCF] pt-3 first:border-t-0 first:pt-0 dark:border-[#2A3A30]">
              <span className="min-w-0">
                <span className="block truncate font-bold">{p.display_name || p.email}</span>
                <span className={`block truncate text-[13px] ${MUTED}`}>{p.email} · {ROLE[p.role] ?? 'Staff'}</span>
              </span>
              <button type="button" onClick={() => void cancelPending(p.id)} className="min-h-11 shrink-0 px-1 font-semibold text-[#A12A1D] dark:text-[#FFB4A8]">Cancel</button>
            </div>
          ))}
        </section>
      )}

      <section className={`${card} !gap-4`}>
        <h2 className="text-[17px] font-extrabold">Add someone</h2>
        <div className={SEGMENT}>
          {([['email', 'By email'], ['code', 'With a code']] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={mode === k} onClick={() => { setMode(k); setError(''); setNotice(''); setCode(''); }}
              className={seg(mode === k)}>{label}</button>
          ))}
        </div>
        {mode === 'email' && (
          <>
            <label className="flex flex-col gap-1.5"><span className={`text-[13px] font-semibold ${MUTED}`}>Their name</span>
              <input value={pName} onChange={(e) => setPName(e.target.value)} className={FIELD} />
            </label>
            <label className="flex flex-col gap-1.5"><span className={`text-[13px] font-semibold ${MUTED}`}>Their email</span>
              <input type="email" inputMode="email" autoCapitalize="none" value={pEmail} onChange={(e) => setPEmail(e.target.value)} className={FIELD} />
            </label>
          </>
        )}
        {me.role === 'owner' && (
          <div>
            <p className={`mb-2 text-[13px] font-semibold ${MUTED}`}>Role</p>
            <div className={SEGMENT}>
              {(['staff', 'manager'] as const).map((r) => (
                <button key={r} type="button" aria-pressed={role === r} onClick={() => { setRole(r); setPerms(defaultsFor(r)); setCode(''); }} className={seg(role === r)}>
                  {r === 'staff' ? 'Staff' : 'Manager'}
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <p className={`mb-2 text-[13px] font-semibold ${MUTED}`}>What they can do</p>
          <Switches value={perms} onChange={(p) => { setPerms(p); setCode(''); }} canGive={(k) => me.role === 'owner' || allowed(me, k as never)} />
        </div>
        {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
        {notice && <p role="status" className={NOTE_OK}>{notice}</p>}
        {mode === 'email' ? (
          <button type="button" onClick={() => void addByEmail()} className={PRIMARY}>Add person</button>
        ) : code ? (
          <>
            <p className="rounded-[16px] bg-[#1D2A22]/[0.06] py-4 text-center text-3xl font-extrabold tracking-[0.2em] dark:bg-white/[0.07]">{code}</p>
            <a href={whatsappShareLink(share)} target="_blank" rel="noreferrer" className={PRIMARY}><Icon name="chat" size={20} />Send on WhatsApp</a>
            <p className={`text-center text-[13px] ${MUTED}`}>Works once and expires in 24 hours.</p>
          </>
        ) : (
          <button type="button" onClick={() => void invite()} className={PRIMARY}>Create invite code</button>
        )}
      </section>

      {prices.length > 0 && (
        <section className={card}>
          <h2 className={EYEBROW}>Recent price changes</h2>
          {prices.map((p) => (
            <div key={p.id} className="flex flex-col border-t border-[#E4DFCF] pt-3 first:border-t-0 first:pt-0 dark:border-[#2A3A30]">
              <span className="font-semibold">{itemNames.get(p.item_id) ?? 'Item'}: {formatNaira(p.old_kobo)} → {formatNaira(p.new_kobo)}</span>
              <span className={`text-[13px] ${MUTED}`}>{name(p.changed_by)} · {new Date(p.changed_at).toLocaleString('en-NG')}</span>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
