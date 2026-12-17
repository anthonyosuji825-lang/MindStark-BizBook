import PageHeader from '../components/PageHeader';
import { useEffect, useState } from 'react';
import Switches from '../components/Switches';
import { db, saveRow, todayLagos } from '../db/db';
import { formatNaira } from '../db/money';
import { whatsappShareLink } from '../db/summary';
import type { Business, DebtWriteOff, Member, Sale, StockMovement } from '../db/types';
import { allowed, defaultsFor } from '../lib/permissions';
import { requestSync } from '../db/sync';
import { supabase } from '../lib/supabase';
import { useLive } from '../lib/useBusinessData';

const card = 'flex flex-col gap-3 rounded-2xl border border-[#E3EAE1] bg-white p-4';
const primary = 'rounded-2xl bg-[#14653A] p-3 text-lg font-semibold text-white';
type Who = Member & { created_by?: string };

function MemberRow({ m, me }: { m: Member; me: Member }) {
  const [open, setOpen] = useState(false);
  const [perms, setPerms] = useState<Record<string, boolean>>({ ...defaultsFor(m.role === 'manager' ? 'manager' : 'staff'), ...m.permissions });
  const editable = me.role === 'owner' || m.role === 'staff';
  const mine = (key: string) => me.role === 'owner' || allowed(me, key as never);
  const change = (patch: Partial<Member>) => db.transaction('rw', [db.members, db.outbox], () => saveRow('members', { ...m, ...patch }));

  return (
    <li className={card}>
      <p className="flex justify-between gap-3">
        <span className="font-semibold">{m.display_name || 'Team member'}</span>
        <span className="text-sm text-gray-600">{m.role === 'owner' ? 'Owner' : m.role === 'manager' ? 'Manager' : 'Staff'}</span>
      </p>
      {me.role === 'owner' && m.role !== 'owner' && (
        <button type="button" className="min-h-11 text-left font-semibold text-green-800 underline"
          onClick={() => {
            const next = m.role === 'staff' ? 'manager' : 'staff';
            if (confirm(`Make ${m.display_name || 'this person'} a ${next}? Their permissions will reset to the ${next} defaults.`)) {
              void change({ role: next, permissions: defaultsFor(next) });
            }
          }}>
          {m.role === 'staff' ? 'Make manager' : 'Make staff'}
        </button>
      )}
      {editable && m.role !== 'owner' && (!open ? (
        <button type="button" onClick={() => setOpen(true)} className="min-h-11 text-left underline">What they can do</button>
      ) : (
        <>
          <Switches value={perms} onChange={setPerms} canGive={mine} />
          <button type="button" className={primary} onClick={() => void change({ permissions: perms }).then(() => setOpen(false))}>Save</button>
          <button type="button" className="min-h-11 text-red-800 underline"
            onClick={() => { if (confirm(`Remove ${m.display_name || 'this person'}? They will lose access.`)) void change({ deleted_at: new Date().toISOString() }); }}>
            Remove from team
          </button>
        </>
      ))}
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
  const [pending, setPending] = useState<{ id: string; email: string; display_name: string | null; role: string }[]>([]);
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

  async function loadPending() {
    if (!allowed(me, 'team')) return;
    const { data: rows } = await supabase.from('pending_members').select('id,email,display_name,role')
      .eq('business_id', business.id).is('accepted_at', null).order('created_at', { ascending: false });
    setPending(rows ?? []);
  }
  useEffect(() => { void loadPending(); }, [business.id]);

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
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Team" onBack={onBack} />

      {canSeeActivity && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Today</h2>
          {people.length === 0 && <p className="text-gray-600">No sales yet today.</p>}
          {people.map((uid) => {
            const mine = data.real.filter((s) => by(s) === uid);
            return (
              <p key={uid ?? 'none'} className="flex justify-between gap-3">
                <span>{name(uid)} · {mine.length} sale{mine.length === 1 ? '' : 's'}</span>
                <span className="font-semibold">{formatNaira(mine.reduce((a, s) => a + s.total_kobo, 0))}</span>
              </p>
            );
          })}
          {data.cancels.length > 0 && (
            <div className="rounded-2xl bg-amber-100 p-3 text-amber-900">
              <p className="font-semibold">Cancelled today</p>
              {data.cancels.map((s) => <p key={s.id}>{name(by(s))} cancelled {formatNaira(-s.total_kobo)}</p>)}
            </div>
          )}
          {(data.lost.length > 0 || data.gaveUp.length > 0) && (
            <div className="rounded-2xl bg-amber-100 p-3 text-amber-900">
              <p className="font-semibold">Written off today</p>
              {data.lost.map((m) => <p key={m.id}>{name(by(m as unknown as Sale))} wrote off {Math.abs(m.change_qty)} × {itemNames.get(m.item_id) ?? 'item'}</p>)}
              {data.gaveUp.map((w) => <p key={w.id}>{name(by(w as unknown as Sale))} gave up {formatNaira(w.amount_kobo)} of debt</p>)}
            </div>
          )}
          <p className="text-sm text-gray-600">Shows what each person's phone has synced so far.</p>
        </section>
      )}

      {prices.length > 0 && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Recent price changes</h2>
          {prices.map((p) => (
            <p key={p.id} className="flex flex-col">
              <span>{itemNames.get(p.item_id) ?? 'Item'}: {formatNaira(p.old_kobo)} to {formatNaira(p.new_kobo)}</span>
              <span className="text-sm text-gray-600">{name(p.changed_by)} · {new Date(p.changed_at).toLocaleString('en-NG')}</span>
            </p>
          ))}
        </section>
      )}

      <ul className="flex flex-col gap-3">
        {data.members.map((m) => <MemberRow key={m.id} m={m as Who} me={me} />)}
      </ul>

      {pending.length > 0 && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Waiting to join</h2>
          {pending.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 border-b border-[#E3EAE1] pb-2 last:border-0 last:pb-0">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{p.display_name || p.email}</span>
                <span className="block truncate text-sm text-gray-600">{p.email} · {p.role === 'manager' ? 'Manager' : 'Staff'}</span>
              </span>
              <button type="button" onClick={() => void cancelPending(p.id)} className="min-h-11 text-red-800 underline">Cancel</button>
            </div>
          ))}
        </section>
      )}

      <section className={card}>
        <h2 className="text-lg font-semibold">Add someone</h2>
        <div className="grid grid-cols-2 gap-1 rounded-[14px] bg-[#E8EEE6] p-1">
          {([['email', 'By email'], ['code', 'With a code']] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={mode === k} onClick={() => { setMode(k); setError(''); setNotice(''); setCode(''); }}
              className={`min-h-11 rounded-[11px] font-semibold ${mode === k ? 'bg-[#14653A] text-white' : ''}`}>{label}</button>
          ))}
        </div>
        {mode === 'email' && (
          <>
            <label className="flex flex-col gap-1">Their name
              <input value={pName} onChange={(e) => setPName(e.target.value)} className="w-full rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg" />
            </label>
            <label className="flex flex-col gap-1">Their email
              <input type="email" inputMode="email" autoCapitalize="none" value={pEmail} onChange={(e) => setPEmail(e.target.value)} className="w-full rounded-xl border border-[#B9C6B8] bg-white p-3 text-lg" />
            </label>
          </>
        )}
        {me.role === 'owner' && (
          <div className="grid grid-cols-2 gap-2">
            {(['staff', 'manager'] as const).map((r) => (
              <button key={r} type="button" aria-pressed={role === r} onClick={() => { setRole(r); setPerms(defaultsFor(r)); setCode(''); }}
                className={`min-h-11 rounded-xl border ${role === r ? 'border-[#14653A] bg-[#DDF0E2] font-semibold' : 'border-[#B9C6B8] bg-white'}`}>
                {r === 'staff' ? 'Staff' : 'Manager'}
              </button>
            ))}
          </div>
        )}
        <Switches value={perms} onChange={(p) => { setPerms(p); setCode(''); }} canGive={(k) => me.role === 'owner' || allowed(me, k as never)} />
        {error && <p role="alert" className="rounded-2xl bg-amber-100 p-3 text-amber-900">{error}</p>}
        {notice && <p role="status" className="rounded-2xl bg-green-100 p-3 text-green-900">{notice}</p>}
        {mode === 'email' ? (
          <button type="button" onClick={() => void addByEmail()} className={primary}>Add person</button>
        ) : code ? (
          <>
            <p className="text-center text-3xl font-extrabold tracking-widest">{code}</p>
            <a href={whatsappShareLink(share)} target="_blank" rel="noreferrer" className={`${primary} text-center`}>Send on WhatsApp</a>
            <p className="text-sm text-gray-600">Works once and expires in 24 hours.</p>
          </>
        ) : (
          <button type="button" onClick={() => void invite()} className={primary}>Create invite code</button>
        )}
      </section>
    </main>
  );
}
