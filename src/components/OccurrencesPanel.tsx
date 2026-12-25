import { useState } from 'react';
import FormSheet from './FormSheet';
import Icon, { type IconName } from './Icon';
import { todayLagos } from '../db/db';
import {
  addOccurrence, canChange, changeOccurrence, endOccurrence, isOngoing, kindOf, lasted, listOccurrences, OCCURRENCE_KINDS, removeOccurrence,
  type OccurrenceInput, type OccurrenceView,
} from '../db/occurrences';
import { lagosParts } from '../db/schedule';
import type { Business, Member, OccurrenceKind } from '../db/types';
import { friendlyDate } from '../lib/friendlyDate';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

const SMALL_FIELD = `${FIELD} !h-12 !px-3 !text-[15.5px]`;
const LOOK: Record<OccurrenceKind, { icon: IconName; chip: string; bar: string }> = {
  power: { icon: 'bolt', chip: 'bg-[#F6EBCB] text-[#8A5A00] dark:bg-[#FFD27A]/15 dark:text-[#FFD27A]', bar: 'bg-[#C98A12] dark:bg-[#FFD27A]' },
  water: { icon: 'drop', chip: 'bg-[#E3ECF3] text-[#2F5878] dark:bg-[#A9C7E0]/15 dark:text-[#A9C7E0]', bar: 'bg-[#4F7597] dark:bg-[#A9C7E0]' },
  equipment: { icon: 'job', chip: 'bg-[#ECE7F4] text-[#5B4585] dark:bg-[#C9B8EC]/15 dark:text-[#C9B8EC]', bar: 'bg-[#7C63AD] dark:bg-[#C9B8EC]' },
  security: { icon: 'lock', chip: 'bg-[#F8E3DF] text-[#A12A1D] dark:bg-[#FFB4A8]/15 dark:text-[#FFB4A8]', bar: 'bg-[#C0392B] dark:bg-[#FFB4A8]' },
  customer: { icon: 'chat', chip: 'bg-[#DDF0E2] text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]', bar: 'bg-[#14653A] dark:bg-[#8FD6AC]' },
  other: { icon: 'note', chip: 'bg-[#ECEBE4] text-[#555A4D] dark:bg-white/10 dark:text-[#B4C3B9]', bar: 'bg-[#8A8F80] dark:bg-[#9FAEA4]' },
};
const clock = (iso: string) => new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso)).toLowerCase();

function OccurrenceForm({ business, me, entry, onClose }: { business: Business; me: Member; entry?: OccurrenceView; onClose: (message?: string) => void }) {
  const now = lagosParts(new Date().toISOString());
  const start = entry ? lagosParts(entry.started_at) : now;
  const end = entry?.ended_at ? lagosParts(entry.ended_at) : now;
  const [kind, setKind] = useState<OccurrenceKind>(entry?.kind ?? 'power');
  const [note, setNote] = useState(entry?.note ?? '');
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [ongoing, setOngoing] = useState(entry ? !entry.ended_at : true);
  const [endDate, setEndDate] = useState(end.date);
  const [endTime, setEndTime] = useState(end.time);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const lasts = kindOf(kind).lasts;
  const input = (): OccurrenceInput => ({ kind, note, date, time, ongoing, endDate, endTime });
  const seg = (on: boolean) => `min-h-10 rounded-[10px] text-[14px] font-bold transition active:scale-95 ${on ? 'bg-[#FFFDF8] text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#2A3A30] dark:text-[#8FD6AC]' : MUTED}`;

  async function run(fn: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError('');
    try { await fn(); onClose(message); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }

  const footer = (
    <div className="flex flex-col gap-2">
      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
      <button type="button" disabled={busy} className={PRIMARY}
        onClick={() => void run(() => (entry ? changeOccurrence(entry, me, input()) : addOccurrence(business.id, me, input())), entry ? 'Saved.' : 'Logged.')}>
        {busy ? 'Saving…' : entry ? 'Save changes' : 'Log it'}
      </button>
      {entry && (confirm ? (
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => void run(() => removeOccurrence(entry, me), 'Removed.')} className={`${GHOST} flex-1 font-bold !text-[#A12A1D] dark:!text-[#FFB4A8]`}>Yes, remove it</button>
          <button type="button" onClick={() => setConfirm(false)} className={`${GHOST} flex-1`}>Keep it</button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="min-h-11 text-[15px] font-bold text-[#A12A1D] dark:text-[#FFB4A8]">Remove this entry</button>
      ))}
    </div>
  );

  return (
    <FormSheet title={entry ? 'Change this entry' : 'Log an occurrence'} onClose={() => onClose()} footer={footer}>
      <div className="flex flex-col gap-5 pt-1">
        <div className="flex flex-col gap-1.5">
          <span className={EYEBROW}>What happened?</span>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Kind">
            {OCCURRENCE_KINDS.map((k) => {
              const on = kind === k.key;
              return (
                <button key={k.key} type="button" role="radio" aria-checked={on} onClick={() => setKind(k.key)}
                  className={`flex min-h-[4.6rem] flex-col items-center justify-center gap-1.5 rounded-[16px] border px-1 text-center text-[12.5px] font-bold leading-tight transition active:scale-95 ${on ? `border-transparent ring-2 ring-[#14653A] dark:ring-[#8FD6AC] ${LOOK[k.key].chip}` : 'border-[#D8D2BF] dark:border-[#33453A]'}`}>
                  <Icon name={LOOK[k.key].icon} size={22} />{k.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>{lasts ? 'Started' : 'Date'}</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={SMALL_FIELD} /></label>
          <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Time</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={SMALL_FIELD} /></label>
        </div>
        {lasts && (
          <div className="flex flex-col gap-2">
            <div role="group" aria-label="Is it over" className="grid grid-cols-2 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
              <button type="button" aria-pressed={ongoing} onClick={() => setOngoing(true)} className={seg(ongoing)}>Still going on</button>
              <button type="button" aria-pressed={!ongoing} onClick={() => setOngoing(false)} className={seg(!ongoing)}>It has ended</button>
            </div>
            {!ongoing && (
              <div className="grid grid-cols-2 gap-3">
                <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Ended</span><input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={SMALL_FIELD} /></label>
                <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Time</span><input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={SMALL_FIELD} /></label>
              </div>
            )}
          </div>
        )}
        <label className="flex flex-col gap-1.5">
          <span className={EYEBROW}>Details (optional)</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} placeholder="e.g. Generator was on, used 5 litres of diesel" className={`${FIELD} !h-auto resize-none py-3 !text-base`} />
        </label>
      </div>
    </FormSheet>
  );
}

function Entry({ o, me, onEdit }: { o: OccurrenceView; me: Member; onEdit: () => void }) {
  const k = kindOf(o.kind);
  const look = LOOK[o.kind];
  const ongoing = isOngoing(o);
  const sameDay = o.ended_at ? lagosParts(o.started_at).date === lagosParts(o.ended_at).date : true;
  const span = !k.lasts ? clock(o.started_at)
    : o.ended_at ? `${clock(o.started_at)} to ${clock(o.ended_at)}${sameDay ? '' : ` (${friendlyDate(lagosParts(o.ended_at).date, todayLagos())})`}`
    : `Since ${clock(o.started_at)}`;
  return (
    <li className={`${CARD} relative flex overflow-hidden`}>
      <span aria-hidden="true" className={`w-1.5 shrink-0 ${look.bar}`} />
      <button type="button" onClick={onEdit} disabled={!canChange(me, o)} className="min-w-0 flex-1 p-3.5 text-left">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 rounded-full py-1 pl-1.5 pr-2.5 text-[12px] font-extrabold ${look.chip}`}><Icon name={look.icon} size={14} />{k.label}</span>
          {ongoing && <span className="rounded-full bg-[#C98A12] px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-white">Ongoing</span>}
          {k.lasts && o.ended_at && <span className={`text-[12.5px] font-bold ${MUTED}`}>{lasted(o.started_at, o.ended_at)}</span>}
        </span>
        <span className="mt-1.5 block text-[15px] font-bold tabular-nums">{span}</span>
        {o.note && <span className={`mt-0.5 block whitespace-pre-wrap break-words text-[14px] leading-snug ${MUTED}`}>{o.note}</span>}
        <span className={`mt-1.5 block text-[12px] ${MUTED}`}>Logged by {o.by}</span>
      </button>
    </li>
  );
}

/** The occurrences log: what happened in the shop, who saw it, and how long it lasted. */
export default function OccurrencesPanel({ business, me }: { business: Business; me: Member }) {
  const [form, setForm] = useState<{ entry?: OccurrenceView } | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const list = useLive<OccurrenceView[]>(() => listOccurrences(business.id), [], [business.id]);
  const today = todayLagos();
  const ongoing = list.filter(isOngoing);

  const groups: { day: string; rows: OccurrenceView[] }[] = [];
  for (const o of list) {
    const day = lagosParts(o.started_at).date;
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.rows.push(o); else groups.push({ day, rows: [o] });
  }

  async function back(o: OccurrenceView) {
    setError('');
    try { await endOccurrence(o, me); setMessage(`${kindOf(o.kind).label} ended. It lasted ${lasted(o.started_at, new Date().toISOString())}.`); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
  }

  return (
    <>
      <p className={`-mt-1 text-[14px] leading-snug ${MUTED}`}>A shared record of what happens in the shop that is not a sale or an expense, like a power cut or a fault. Everyone can see it and add to it.</p>
      <button type="button" onClick={() => { setForm({}); setMessage(''); }} className={PRIMARY}><Icon name="plus" size={20} />Log an occurrence</button>
      {message && <p role="status" className={NOTE_OK}>{message}</p>}
      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}

      {ongoing.length > 0 && (
        <section aria-label="Happening now" className="flex flex-col gap-2.5">
          <h2 className={EYEBROW}>Happening now</h2>
          {ongoing.map((o) => (
            <div key={o.id} className="flex items-center gap-3 rounded-[20px] border border-[#E9C97A] bg-[#FFF4DC] p-3.5 dark:border-[#5A4616] dark:bg-[#3A2E12]">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#C98A12] text-white"><Icon name={LOOK[o.kind].icon} size={22} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-extrabold text-[#5C3A00] dark:text-[#FFD27A]">{kindOf(o.kind).label}</span>
                <span className="block text-[13px] text-[#7A4B00] dark:text-[#E8C987]">Since {clock(o.started_at)} · {lasted(o.started_at, new Date().toISOString())} so far</span>
              </span>
              {canChange(me, o) && <button type="button" onClick={() => void back(o)} className="min-h-11 shrink-0 rounded-2xl bg-[#14653A] px-3.5 text-[14px] font-extrabold text-white active:scale-95">{kindOf(o.kind).ongoingLabel}</button>}
            </div>
          ))}
        </section>
      )}

      {list.length === 0 ? (
        <div className={`${CARD} flex flex-col items-center gap-1 px-4 py-9 text-center`}>
          <span className="flex size-14 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name="bolt" size={26} /></span>
          <span className="mt-2 text-lg font-extrabold">Nothing logged yet</span>
          <span className={`text-[13px] ${MUTED}`}>Log a power cut, a fault or a theft so the whole team can see what happened and when.</span>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.day} className="flex flex-col gap-2.5">
            <h2 className={EYEBROW}>{friendlyDate(g.day, today)}</h2>
            <ul className="flex flex-col gap-2.5">
              {g.rows.map((o) => <Entry key={o.id} o={o} me={me} onEdit={() => { setForm({ entry: o }); setMessage(''); }} />)}
            </ul>
          </section>
        ))
      )}
      {form && <OccurrenceForm key={form.entry?.id ?? 'new'} business={business} me={me} entry={form.entry} onClose={(m) => { setForm(null); setMessage(m ?? ''); }} />}
    </>
  );
}
