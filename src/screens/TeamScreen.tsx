import { useEffect, useState } from 'react';
import Switches from '../components/Switches';
import { db, saveRow, todayLagos } from '../db/db';
import { formatNaira } from '../db/money';
import { whatsappShareLink } from '../db/summary';
import type { Business, Member, Sale } from '../db/types';
import { allowed, defaultsFor } from '../lib/permissions';
import { supabase } from '../lib/supabase';
import { useLive } from '../lib/useBusinessData';

const card = 'flex flex-col gap-3 rounded-2xl border border-[#D5DED3] bg-white p-4';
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
    return { members, real, cancels };
  }, { members: [] as Member[], real: [] as Sale[], cancels: [] as Sale[] }, [business.id]);

  const name = (uid?: string | null) => data.members.find((m) => m.user_id === uid)?.display_name || 'Someone';
  const by = (s: Sale) => (s as Sale & { created_by?: string }).created_by;
  const people = [...new Set(data.real.map(by))];
  const canSeeActivity = allowed(me, 'reports');

  async function invite() {
    setError('');
    const { data: made, error: failed } = await supabase.rpc('create_invite', { p_business: business.id, p_role: role, p_permissions: perms });
    if (failed) return setError(failed.message);
    setCode(made as string);
  }

  const share = `Join ${business.name} on BizBook. Open BizBook, sign up or sign in, tap "I have an invite code" and enter: ${code}. The code works once and expires in 24 hours.`;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col gap-4 p-5 pb-10 lg:max-w-3xl lg:p-8">
      <header className="-mx-5 -mt-5 flex items-center justify-between gap-3 rounded-b-3xl bg-[#0F4A2C] p-5 text-white lg:mx-0 lg:mt-0 lg:rounded-3xl">
        <h1 className="text-2xl font-bold">Team</h1>
        <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-[#7FB595] px-3">Back</button>
      </header>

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

      <section className={card}>
        <h2 className="text-lg font-semibold">Add someone</h2>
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
        {code ? (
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
