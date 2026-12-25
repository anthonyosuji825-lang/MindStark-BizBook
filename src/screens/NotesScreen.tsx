import { useState } from 'react';
import Icon from '../components/Icon';
import OccurrencesPanel from '../components/OccurrencesPanel';
import PageHeader from '../components/PageHeader';
import Picker from '../components/Picker';
import {
  canAct, KINDS, listNotes, markSeen, noteAction, recipientLabel, recipientsFor, RECIPIENT_LABEL, rulesOf, sendNote,
  type NoteStatus, type NoteView, type Recipient,
} from '../db/notes';
import { isOngoing, listOccurrences } from '../db/occurrences';
import type { Business, Member, NoteKind } from '../db/types';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useCustomers, useItems, useLive } from '../lib/useBusinessData';

const when = (iso: string) => new Date(iso).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const STATUS: Record<NoteStatus, { label: string; cls: string }> = {
  sent: { label: 'Sent', cls: 'bg-[#FFF4DC] text-[#7A4B00] dark:bg-[#3A2E12] dark:text-[#FFD27A]' },
  seen: { label: 'Seen', cls: 'bg-[#E6EEF8] text-[#274A78] dark:bg-[#1B2A3F] dark:text-[#A9C7F0]' },
  done: { label: 'Done', cls: 'bg-[#DDF0E2] text-[#0F4A2C] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]' },
};
const TABS = 'grid gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]';
const tab = (on: boolean) => `min-h-11 rounded-[11px] px-2 text-[14.5px] transition ${on
  ? 'bg-[#FFFDF8] font-bold text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#26362C] dark:text-[#8FD6AC]'
  : 'font-semibold text-[#4F5648] dark:text-[#B4C3B9]'}`;

function Compose({ business, me, onSent }: { business: Business; me: Member; onSent: () => void }) {
  const options = recipientsFor(me.role, rulesOf(business));
  const items = useItems(business.id);
  const customers = useCustomers(business.id);
  const [kind, setKind] = useState<NoteKind>('general');
  const [to, setTo] = useState<Recipient>(options[0]);
  const [body, setBody] = useState('');
  const [itemId, setItemId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send() {
    setBusy(true);
    setError('');
    try {
      await sendNote(business, me, { body, kind, to, itemId: itemId || null, customerId: customerId || null });
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${CARD} flex flex-col gap-4 p-4`}>
      <div className="flex flex-col gap-2">
        <span className={EYEBROW}>What is it about?</span>
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map((k) => (
            <button key={k.key} type="button" aria-pressed={kind === k.key} onClick={() => setKind(k.key)}
              className={`min-h-14 rounded-[14px] border px-3 text-left transition ${kind === k.key
                ? 'border-[#14653A] bg-[#14653A]/[0.08] dark:border-[#8FD6AC] dark:bg-[#8FD6AC]/12'
                : 'border-[#E4DFCF] dark:border-[#2A3A30]'}`}>
              <span className={`block text-[14.5px] font-bold ${kind === k.key ? 'text-[#14653A] dark:text-[#8FD6AC]' : ''}`}>{k.label}</span>
              <span className={`block truncate text-[12px] ${MUTED}`}>{k.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {kind === 'restock' && (
        <Picker label="Which item?" placeholder="Choose the item (optional)" value={itemId} options={items.map((i) => ({ id: i.id, name: i.name }))} onPick={setItemId} icon="stock" />
      )}
      {kind === 'customer' && (
        <Picker label="Which customer?" placeholder="Choose the customer (optional)" value={customerId} options={customers.map((c) => ({ id: c.id, name: c.name }))} onPick={setCustomerId} />
      )}

      <label className="flex flex-col gap-1.5">
        <span className={EYEBROW}>Your note</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={1000}
          placeholder="e.g. We are almost out of Indomie"
          className={`${FIELD} !h-auto resize-none py-3 !text-base`} />
      </label>

      <div className="flex flex-col gap-2">
        <span className={EYEBROW}>Send it to</span>
        {options.length > 1 ? (
          <div className={`${TABS} grid-cols-3`} role="radiogroup" aria-label="Send it to">
            {options.map((o) => (
              <button key={o} type="button" role="radio" aria-checked={to === o} onClick={() => setTo(o)} className={`${tab(to === o)} !text-[13.5px] leading-tight`}>
                {o === 'both' ? 'Both' : RECIPIENT_LABEL[o]}
              </button>
            ))}
          </div>
        ) : (
          <p className="font-semibold">{RECIPIENT_LABEL[options[0]]}</p>
        )}
        {options.length > 1 && <p className={`text-[12.5px] ${MUTED}`}>{to === 'both' ? 'The owner and the manager will both see it.' : `Only the ${RECIPIENT_LABEL[to].toLowerCase()} will be asked to act on it.`}</p>}
      </div>

      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
      <button type="button" disabled={busy || body.trim().length < 3} onClick={() => void send()} className={PRIMARY}>
        {busy ? 'Sending…' : 'Send note'}
      </button>
    </section>
  );
}

function NoteCard({ v, me, onRestock }: { v: NoteView; me: Member; onRestock?: () => void }) {
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState('');
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState('');
  const acts = canAct(me, v.note);
  const kind = KINDS.find((k) => k.key === v.note.kind)!;
  const unseen = v.toMe && v.status === 'sent';
  const st = STATUS[v.status];

  async function run(fn: () => Promise<unknown>) {
    setError('');
    try { await fn(); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
  }
  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) void run(() => markSeen(v, me));
  }

  return (
    <li className={`${CARD} overflow-hidden ${unseen ? 'ring-2 ring-[#14653A]/30 dark:ring-[#8FD6AC]/30' : ''}`}>
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full flex-col gap-2 p-4 text-left">
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            {unseen && <span aria-label="New" className="size-2.5 shrink-0 rounded-full bg-[#14653A] dark:bg-[#8FD6AC]" />}
            <span className="truncate text-[12px] font-extrabold uppercase tracking-[0.1em] text-[#14653A] dark:text-[#8FD6AC]">{kind.label}</span>
          </span>
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-bold ${st.cls}`}>{st.label}</span>
        </div>
        <p className={`whitespace-pre-wrap break-words text-[16px] font-semibold leading-snug ${open ? '' : 'line-clamp-3'}`}>{v.note.body}</p>
        {(v.itemName || v.customerName) && (
          <p className="flex items-center gap-1.5 text-[13.5px] font-bold"><Icon name={v.itemName ? 'stock' : 'user'} size={16} />{v.itemName ?? v.customerName}</p>
        )}
        <p className={`text-[12.5px] ${MUTED}`}>
          {v.mine ? 'You' : v.fromName} → {recipientLabel(v.note)} · {when(v.note.created_at)}
          {v.replies.length > 0 && ` · ${v.replies.length} ${v.replies.length === 1 ? 'reply' : 'replies'}`}
        </p>
      </button>

      {open && (
        <div className="flex flex-col gap-3 border-t border-[#E4DFCF] p-4 pt-3 dark:border-[#2A3A30]">
          {v.events.length > 0 && (
            <ol className="flex flex-col gap-2">
              {v.events.map((e) => (
                <li key={e.id} className={`rounded-[12px] px-3 py-2 text-[14px] ${e.action === 'reply' ? 'bg-[#F6F3EA] dark:bg-[#141D17]' : MUTED}`}>
                  {e.action === 'reply' ? (
                    <>
                      <p className="font-semibold">{e.body}</p>
                      <p className={`mt-0.5 text-[12px] ${MUTED}`}>{e.created_by === me.user_id ? 'You' : v.names[e.created_by ?? ''] ?? 'Someone'} · {when(e.created_at)}</p>
                    </>
                  ) : (
                    <span className="text-[13px]">
                      {e.action === 'seen' ? 'Seen' : e.action === 'done' ? 'Marked done' : 'Reopened'}
                      {e.action === 'seen' && v.seenBy ? ` by ${v.seenBy}` : e.action === 'done' && v.doneBy ? ` by ${v.doneBy}` : ''} · {when(e.created_at)}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}

          {acts && (
            replying ? (
              <div className="flex flex-col gap-2">
                <input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="e.g. Ordering tomorrow" className={FIELD} />
                <div className="flex gap-2">
                  <button type="button" disabled={!reply.trim()} className={`${PRIMARY} !min-h-12 flex-1 !text-base`}
                    onClick={() => void run(async () => { await noteAction(v.note, me, 'reply', reply); setReply(''); setReplying(false); })}>Send reply</button>
                  <button type="button" onClick={() => { setReplying(false); setReply(''); }} className={GHOST}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {v.status === 'done'
                  ? <button type="button" onClick={() => void run(() => noteAction(v.note, me, 'reopen'))} className={`${GHOST} gap-2 font-bold`}><Icon name="undo" size={18} />Reopen</button>
                  : <button type="button" onClick={() => void run(() => noteAction(v.note, me, 'done'))} className={`${PRIMARY} !min-h-12 !text-base`}><Icon name="check" size={18} />Mark done</button>}
                <button type="button" onClick={() => setReplying(true)} className={`${GHOST} font-bold`}>Reply</button>
                {v.note.kind === 'restock' && onRestock && v.status !== 'done' && (
                  <button type="button" onClick={onRestock} className={`${GHOST} col-span-2 gap-2 font-bold !text-[#14653A] dark:!text-[#8FD6AC]`}><Icon name="stock" size={18} />Open Restock</button>
                )}
              </div>
            )
          )}
          {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
        </div>
      )}
    </li>
  );
}

function NotesTab({ business, me, onRestock }: { business: Business; me: Member; onRestock?: () => void }) {
  const canWrite = recipientsFor(me.role, rulesOf(business)).length > 0;
  const inbox = me.role !== 'staff';
  const [writing, setWriting] = useState(false);
  const [sentMsg, setSentMsg] = useState('');
  const [which, setWhich] = useState<'forme' | 'all'>('forme');
  const [openOnly, setOpenOnly] = useState(false);

  const all = useLive<NoteView[]>(() => listNotes(business.id, me), [], [business.id, me.role, me.user_id]);
  const forMe = all.filter((v) => v.toMe);
  const list = (inbox && which === 'forme' ? forMe : all).filter((v) => !openOnly || v.status !== 'done');

  return (
    <>
      <p className={`-mt-1 text-[14px] leading-snug ${MUTED}`}>
        {inbox ? 'Messages from your team. Open one to mark it seen, reply, or mark it done.' : 'Tell the owner or manager something that needs their attention. You will see when it is seen and done.'}
      </p>

      {canWrite && !writing && (
        <button type="button" onClick={() => { setWriting(true); setSentMsg(''); }} className={PRIMARY}><Icon name="plus" size={20} />Write a note</button>
      )}
      {!canWrite && !inbox && <p className={NOTE_WARN}>Notes are switched off for staff in this business. Ask the owner.</p>}
      {writing && (
        <>
          <Compose business={business} me={me} onSent={() => { setWriting(false); setSentMsg('Note sent.'); }} />
          <button type="button" onClick={() => setWriting(false)} className={GHOST}>Cancel</button>
        </>
      )}
      {sentMsg && <p role="status" className={NOTE_OK}>{sentMsg}</p>}

      {inbox && (
        <div role="tablist" className={`${TABS} grid-cols-2`}>
          <button type="button" role="tab" aria-selected={which === 'forme'} onClick={() => setWhich('forme')} className={tab(which === 'forme')}>For me · {forMe.filter((v) => v.status !== 'done').length}</button>
          <button type="button" role="tab" aria-selected={which === 'all'} onClick={() => setWhich('all')} className={tab(which === 'all')}>{me.role === 'owner' ? 'All notes' : 'Everything'} · {all.length}</button>
        </div>
      )}
      {(all.length > 0) && (
        <button type="button" aria-pressed={openOnly} onClick={() => setOpenOnly((v) => !v)}
          className={`flex min-h-11 w-fit items-center gap-2 rounded-full border px-4 text-[14.5px] font-bold transition active:scale-95 ${openOnly ? 'border-[#14653A] bg-[#14653A] text-white dark:border-[#2E8B57] dark:bg-[#2E8B57]' : 'border-[#D8D2BF] dark:border-[#33453A]'}`}>
          {openOnly && '✓ '}Not done yet
        </button>
      )}

      {list.length === 0 ? (
        <div className={`${CARD} flex flex-col items-center gap-1 px-4 py-9 text-center`}>
          <span className="flex size-14 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name="note" size={26} /></span>
          <span className="mt-2 text-lg font-extrabold">{all.length === 0 ? 'No notes yet' : openOnly ? 'Everything is done' : 'Nothing here'}</span>
          <span className={`text-[13px] ${MUTED}`}>{all.length === 0 ? (canWrite ? 'Write one when you need to tell someone something.' : 'Notes from your team will show up here.') : 'Try the other tab.'}</span>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((v) => <NoteCard key={v.note.id} v={v} me={me} onRestock={onRestock} />)}
        </ul>
      )}
    </>
  );
}

/** Notes are messages to the people in charge. Occurrences are a shared record of what happened in the shop. */
export default function NotesScreen({ business, me, onBack, onRestock }: { business: Business; me: Member; onBack: () => void; onRestock?: () => void }) {
  const [section, setSection] = useState<'notes' | 'log'>('notes');
  const ongoing = useLive(async () => (await listOccurrences(business.id)).filter(isOngoing).length, 0, [business.id]);
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-2xl lg:p-8">
      <PageHeader title="Notes" onBack={onBack} />
      <div role="tablist" aria-label="Notes sections" className={`${TABS} grid-cols-2`}>
        <button type="button" role="tab" aria-selected={section === 'notes'} onClick={() => setSection('notes')} className={tab(section === 'notes')}>Notes</button>
        <button type="button" role="tab" aria-selected={section === 'log'} onClick={() => setSection('log')} className={tab(section === 'log')}>
          Occurrences{ongoing > 0 && <span className="ml-1.5 inline-grid size-5 place-items-center rounded-full bg-[#C98A12] text-[11px] font-extrabold text-white">{ongoing}</span>}
        </button>
      </div>
      {section === 'notes' ? <NotesTab business={business} me={me} onRestock={onRestock} /> : <OccurrencesPanel business={business} me={me} />}
    </main>
  );
}
