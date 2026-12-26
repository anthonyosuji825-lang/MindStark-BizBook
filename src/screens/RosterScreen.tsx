import { useState } from 'react';
import FormSheet from '../components/FormSheet';
import Icon from '../components/Icon';
import PageHeader from '../components/PageHeader';
import { db, todayLagos } from '../db/db';
import {
  addDays, addShiftType, addSuggestedShifts, canEditRoster, changeShiftType, copyWeek, entryLabel, entryTimes, isPublished, myShifts, publishWeek, rangeText, removeShiftType, runsPastMidnight,
  setCell, shiftTypes, suggestedShifts, weekDays, weekEntries, weekRecord, weekStartOf, type CellInput,
} from '../db/roster';
import type { Business, IsoDate, Member, RosterEntry, ShiftType } from '../db/types';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

const SMALL_FIELD = `${FIELD} !h-12 !px-3 !text-[15.5px]`;
const fmt = (d: IsoDate, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NG', { timeZone: 'UTC', ...o }).format(new Date(`${d}T00:00:00Z`));
const dayName = (d: IsoDate, today: IsoDate) => (d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : fmt(d, { weekday: 'long', day: 'numeric', month: 'short' }));
const weekLabel = (start: IsoDate) => `${fmt(start, { day: 'numeric', month: 'short' })} to ${fmt(addDays(start, 6), { day: 'numeric', month: 'short' })}`;
const ROLE_ORDER = { owner: 0, manager: 1, staff: 2 } as const;

const PILL = {
  shift: 'bg-[#DDF0E2] text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]',
  off: 'bg-[#ECEBE4] text-[#555A4D] dark:bg-white/10 dark:text-[#B4C3B9]',
  leave: 'bg-[#F6EBCB] text-[#8A5A00] dark:bg-[#FFD27A]/15 dark:text-[#FFD27A]',
} as const;

function Pill({ e, center }: { e?: RosterEntry; center?: boolean }) {
  if (!e) return <span className={`rounded-full border border-dashed border-[#B9C6B8] px-3 py-1 text-[13px] font-semibold dark:border-[#33453A] ${MUTED}`}>Not set</span>;
  return (
    <span className={`inline-flex flex-col rounded-[12px] px-3 py-1 ${center ? 'items-center text-center' : 'items-end text-right'} ${PILL[e.kind]}`}>
      <span className="text-[13.5px] font-extrabold leading-tight">{entryLabel(e)}</span>
      {entryTimes(e) && <span className="text-[12px] font-semibold leading-tight opacity-90">{entryTimes(e)}</span>}
      {e.kind === 'leave' && e.note && <span className="max-w-[9rem] truncate text-[12px] font-semibold leading-tight opacity-90">{e.note}</span>}
    </span>
  );
}

/** Pick what someone does on one day. */
function CellSheet({ business, me, who, date, types, entry, live, onClose }: {
  business: Business; me: Member; who: { id: string; name: string }; date: IsoDate; types: ShiftType[]; entry?: RosterEntry; live: boolean; onClose: (m?: string) => void;
}) {
  const [leave, setLeave] = useState(entry?.kind === 'leave');
  const [note, setNote] = useState(entry?.kind === 'leave' ? entry.note ?? '' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function pick(cell: CellInput) {
    setBusy(true); setError('');
    try {
      await setCell(business.id, me, who.id, date, cell);
      onClose(live ? `Saved. ${who.name} will be told.` : 'Saved.');
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }
  const tile = (on: boolean) => `flex min-h-14 w-full items-center justify-between gap-3 rounded-[14px] border px-3.5 text-left transition active:scale-[0.98] disabled:opacity-60 ${on ? 'border-transparent ring-2 ring-[#14653A] dark:ring-[#8FD6AC]' : 'border-[#D8D2BF] dark:border-[#33453A]'}`;
  return (
    <FormSheet title={`${who.name}, ${fmt(date, { weekday: 'short', day: 'numeric', month: 'short' })}`} onClose={() => onClose()}>
      <div className="flex flex-col gap-2.5 pt-1 pb-2">
        {live && <p className={`text-[13px] leading-snug ${MUTED}`}>This week is published, so a change is live and {who.name} will be told.</p>}
        {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
        {types.map((t) => (
          <button key={t.id} type="button" disabled={busy} onClick={() => void pick({ kind: 'shift', typeId: t.id })} className={tile(entry?.kind === 'shift' && entry.type_name === t.name && entry.start_time === t.start_time)}>
            <span className="font-bold">{t.name}</span>
            <span className={`text-[14px] tabular-nums ${MUTED}`}>{rangeText(t.start_time, t.end_time)}{runsPastMidnight(t.start_time, t.end_time) ? ' (next day)' : ''}</span>
          </button>
        ))}
        {types.length === 0 && <p className={NOTE_WARN}>No shifts are set up yet. Close this and tap “Shifts” at the top to add some.</p>}
        <button type="button" disabled={busy} onClick={() => void pick({ kind: 'off' })} className={tile(entry?.kind === 'off')}><span className="font-bold">Off</span><span className={`text-[14px] ${MUTED}`}>Not working</span></button>
        <button type="button" disabled={busy} onClick={() => setLeave(true)} className={tile(leave)}><span className="font-bold">Leave</span><span className={`text-[14px] ${MUTED}`}>Sick, travelling, away</span></button>
        {leave && (
          <div className="flex flex-col gap-2 rounded-[14px] bg-[#1D2A22]/[0.05] p-3 dark:bg-white/[0.06]">
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={100} placeholder="Reason (optional), e.g. sick" className={SMALL_FIELD} />
            <button type="button" disabled={busy} onClick={() => void pick({ kind: 'leave', note })} className={PRIMARY}>Mark as leave</button>
          </div>
        )}
        {entry && <button type="button" disabled={busy} onClick={() => void pick({ kind: 'clear' })} className="mt-1 min-h-11 text-[15px] font-bold text-[#A12A1D] dark:text-[#FFB4A8]">Clear this day</button>}
      </div>
    </FormSheet>
  );
}

/** The shifts this business uses. Changing one changes later assignments only. */
function ShiftTypesSheet({ business, me, types, onClose }: { business: Business; me: Member; types: ShiftType[]; onClose: () => void }) {
  const [edit, setEdit] = useState<{ type?: ShiftType } | null>(null);
  const [name, setName] = useState('');
  const [start, setStart] = useState('08:00');
  const [end, setEnd] = useState('14:00');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const open = (t?: ShiftType) => { setEdit({ type: t }); setName(t?.name ?? ''); setStart(t?.start_time ?? '08:00'); setEnd(t?.end_time ?? '14:00'); setError(''); };
  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await fn(); setEdit(null); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }
  const input = { name, start, end };
  const suggestion = suggestedShifts(business.business_type);

  return (
    <FormSheet title={edit ? (edit.type ? 'Change this shift' : 'Add a shift') : 'Your shifts'} onClose={onClose}
      footer={edit ? (
        <div className="flex flex-col gap-2">
          {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
          <button type="button" disabled={busy} className={PRIMARY} onClick={() => void run(() => (edit.type ? changeShiftType(edit.type, me, input) : addShiftType(business.id, me, input)))}>{busy ? 'Saving…' : 'Save shift'}</button>
          {edit.type && <button type="button" disabled={busy} onClick={() => void run(() => removeShiftType(edit.type!, me))} className="min-h-11 text-[15px] font-bold text-[#A12A1D] dark:text-[#FFB4A8]">Remove this shift</button>}
          <button type="button" onClick={() => setEdit(null)} className={GHOST}>Back</button>
        </div>
      ) : (
        <button type="button" onClick={() => open()} className={PRIMARY}>Add a shift</button>
      )}>
      {edit ? (
        <div className="flex flex-col gap-4 pt-1">
          <label className="flex flex-col gap-1.5"><span className={EYEBROW}>Name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="e.g. Morning" className={SMALL_FIELD} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Starts</span><input type="time" value={start} onChange={(e) => setStart(e.target.value)} className={SMALL_FIELD} /></label>
            <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Ends</span><input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className={SMALL_FIELD} /></label>
          </div>
          {runsPastMidnight(start, end) && start !== end && <p className={`text-[13px] ${MUTED}`}>This shift ends the next day.</p>}
          {edit.type && <p className={`text-[13px] leading-snug ${MUTED}`}>Days already on the roster keep their old times. Only new assignments use these.</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-3 pt-1">
          {types.length === 0 ? (
            <div className="flex flex-col gap-3">
              <p className={`text-[14.5px] leading-snug ${MUTED}`}>Shifts are the working periods you give people, like Morning or Evening. For your kind of business, a good start is:</p>
              <ul className={`${CARD} divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
                {suggestion.map((s) => <li key={s.name} className="flex items-center justify-between px-4 py-3"><span className="font-bold">{s.name}</span><span className={`text-[14px] ${MUTED}`}>{rangeText(s.start, s.end)}</span></li>)}
              </ul>
              {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
              <button type="button" disabled={busy} onClick={() => void run(() => addSuggestedShifts(business.id, me, business.business_type))} className={GHOST}>Use these shifts</button>
              <p className={`text-[13px] ${MUTED}`}>You can change the times afterwards, or add your own below.</p>
            </div>
          ) : (
            <ul className={`${CARD} divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
              {types.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => open(t)} className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left">
                    <span className="font-bold">{t.name}</span>
                    <span className={`text-[14px] tabular-nums ${MUTED}`}>{rangeText(t.start_time, t.end_time)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </FormSheet>
  );
}

/** Shift roster: who works when. The owner and managers build it; everyone reads it. */
export default function RosterScreen({ business, me, onBack }: { business: Business; me: Member; onBack: () => void }) {
  const editor = canEditRoster(me);
  const today = todayLagos();
  const thisWeek = weekStartOf(today);
  const [view, setView] = useState<'team' | 'mine'>(editor ? 'team' : 'mine');
  const [start, setStart] = useState(thisWeek);
  const [day, setDay] = useState<IsoDate>(today);
  const [cell, setCell_] = useState<{ id: string; name: string; date: IsoDate } | null>(null);
  const [typesOpen, setTypesOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const types = useLive(() => shiftTypes(business.id), [] as ShiftType[], [business.id]);
  const entries = useLive(() => weekEntries(business.id, start), [] as RosterEntry[], [business.id, start]);
  const week = useLive(() => weekRecord(business.id, start), undefined, [business.id, start]);
  const mine = useLive(() => myShifts(business.id, me.user_id, today, 14), [] as RosterEntry[], [business.id, me.user_id, today]);
  const people = useLive(async () => (await db.members.where('business_id').equals(business.id).toArray()).filter((m) => !m.deleted_at)
    .map((m) => ({ id: m.user_id, name: m.display_name || 'Team member', role: m.role }))
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name)), [] as { id: string; name: string; role: Member['role'] }[], [business.id]);

  const days = weekDays(start);
  const published = isPublished(week);
  const at = (userId: string, date: IsoDate) => entries.find((e) => e.user_id === userId && e.work_date === date);
  const visibleToMe = editor || published;
  const shiftDays = (d: IsoDate) => entries.filter((e) => e.work_date === d && e.kind === 'shift').length;
  const go = (n: number) => { const s = addDays(start, n * 7); setStart(s); setDay(s === thisWeek ? today : s); setMessage(''); setError(''); };

  async function run(fn: () => Promise<string>) {
    setBusy(true); setError(''); setMessage('');
    try { setMessage(await fn()); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }
  const openCell = (p: { id: string; name: string }, date: IsoDate) => { if (editor) { setCell_({ id: p.id, name: p.name.split(' ')[0], date }); setMessage(''); } };

  const seg = (on: boolean) => `min-h-10 rounded-[10px] text-[14px] font-bold transition active:scale-95 ${on ? 'bg-[#FFFDF8] text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#2A3A30] dark:text-[#8FD6AC]' : MUTED}`;
  const teamLabel = editor ? 'Roster' : 'Whole team';

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-5xl lg:p-8">
      <PageHeader title="Shift roster" onBack={onBack} action={editor && (
        <button type="button" onClick={() => setTypesOpen(true)} className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-[14px] border border-[#E4DFCF] bg-[#FFFDF8] px-3.5 text-[14.5px] font-bold transition active:scale-95 dark:border-[#2A3A30] dark:bg-[#18221C]">Shifts</button>
      )} />

      <div role="group" aria-label="Roster view" className="grid grid-cols-2 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
        <button type="button" aria-pressed={view === 'team'} onClick={() => setView('team')} className={seg(view === 'team')}>{teamLabel}</button>
        <button type="button" aria-pressed={view === 'mine'} onClick={() => setView('mine')} className={seg(view === 'mine')}>My shifts</button>
      </div>

      {message && <p role="status" className={NOTE_OK}>{message}</p>}
      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}

      {view === 'mine' ? (
        mine.length === 0 ? (
          <section className={`${CARD} flex flex-col items-center gap-2 p-6 text-center`}>
            <span className="grid size-12 place-items-center rounded-full bg-[#ECEBE4] text-[#555A4D] dark:bg-white/10 dark:text-[#B4C3B9]"><Icon name="calendar" size={24} /></span>
            <p className="text-[17px] font-extrabold">No shifts yet</p>
            <p className={`text-[14px] leading-snug ${MUTED}`}>Your shifts for the next two weeks will show here once the roster is published.</p>
          </section>
        ) : (
          <ul className={`${CARD} divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
            {mine.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
                <span className={`min-w-0 ${e.work_date === today ? 'font-extrabold' : 'font-bold'}`}>{dayName(e.work_date, today)}</span>
                <Pill e={e} />
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => go(-1)} aria-label="Previous week" className="grid size-11 place-items-center rounded-[14px] border border-[#E4DFCF] bg-[#FFFDF8] active:scale-95 dark:border-[#2A3A30] dark:bg-[#18221C]"><Icon name="back" /></button>
            <div className="min-w-0 text-center">
              <p className="truncate text-[16px] font-extrabold">{start === thisWeek ? 'This week' : weekLabel(start)}</p>
              <p className={`text-[12.5px] ${MUTED}`}>{start === thisWeek ? weekLabel(start) : ''}</p>
              {editor && entries.length > 0 && <p className={`text-[12.5px] font-bold ${published ? 'text-[#14653A] dark:text-[#8FD6AC]' : 'text-[#8A5A00] dark:text-[#FFD27A]'}`}>{published ? 'Published' : 'Draft · only you can see it'}</p>}
            </div>
            <button type="button" onClick={() => go(1)} aria-label="Next week" className="grid size-11 rotate-180 place-items-center rounded-[14px] border border-[#E4DFCF] bg-[#FFFDF8] active:scale-95 dark:border-[#2A3A30] dark:bg-[#18221C]"><Icon name="back" /></button>
          </div>

          {editor && types.length === 0 && (
            <section className={`${CARD} flex flex-col gap-2 p-4`}>
              <p className="font-extrabold">Set up your shifts first</p>
              <p className={`text-[14px] leading-snug ${MUTED}`}>Give each working period a name and times, like Morning 8am to 2pm. Then you can put people on them.</p>
              <button type="button" onClick={() => setTypesOpen(true)} className={PRIMARY}>Set up shifts</button>
            </section>
          )}

          {editor && types.length > 0 && !published && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => void run(async () => { const n = await copyWeek(business.id, me, addDays(start, -7), start); return n ? `Copied ${n} days from last week. Change what you need, then publish.` : 'Nothing to copy. Last week is empty, or those days are already filled.'; })} className={`${GHOST} !min-h-12 !text-[15px] font-bold`}>Copy last week</button>
              <button type="button" disabled={busy || entries.length === 0} onClick={() => void run(async () => { await publishWeek(business.id, me, start); return 'Published. Everyone with a shift has been told.'; })} className="min-h-12 rounded-2xl bg-gradient-to-br from-[#14653A] to-[#0F4A2C] text-[15px] font-extrabold text-white transition active:scale-[0.98] disabled:opacity-50">Publish week</button>
            </div>
          )}

          {!visibleToMe ? (
            <section className={`${CARD} flex flex-col items-center gap-2 p-6 text-center`}>
              <p className="text-[17px] font-extrabold">Not published yet</p>
              <p className={`text-[14px] leading-snug ${MUTED}`}>The roster for this week has not been published. You will get an alert when it is.</p>
            </section>
          ) : (
            <>
              {/* Phone: one day at a time */}
              <div className="flex flex-col gap-3 lg:hidden">
                <div className="grid grid-cols-7 gap-1" role="tablist" aria-label="Day">
                  {days.map((d) => {
                    const on = d === day;
                    return (
                      <button key={d} type="button" role="tab" aria-selected={on} onClick={() => setDay(d)}
                        className={`flex min-h-[3.6rem] flex-col items-center justify-center gap-0.5 rounded-[12px] border text-center transition active:scale-95 ${on ? 'border-transparent bg-[#14653A] text-white dark:bg-[#8FD6AC] dark:text-[#0E1A12]' : 'border-[#E4DFCF] bg-[#FFFDF8] dark:border-[#2A3A30] dark:bg-[#18221C]'}`}>
                        <span className="text-[11px] font-bold uppercase opacity-80">{fmt(d, { weekday: 'short' }).slice(0, 3)}</span>
                        <span className="text-[16px] font-extrabold leading-none">{fmt(d, { day: 'numeric' })}</span>
                        <span className={`h-1 w-1 rounded-full ${shiftDays(d) > 0 ? (on ? 'bg-white dark:bg-[#0E1A12]' : 'bg-[#14653A] dark:bg-[#8FD6AC]') : 'bg-transparent'}`} />
                      </button>
                    );
                  })}
                </div>
                <p className="text-[15px] font-extrabold">{dayName(day, today)}</p>
                <ul className={`${CARD} divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
                  {people.map((p) => (
                    <li key={p.id}>
                      <button type="button" disabled={!editor} onClick={() => openCell(p, day)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
                        <span className="min-w-0">
                          <span className="block truncate font-bold">{p.name}{p.id === me.user_id ? ' (you)' : ''}</span>
                          {p.role !== 'staff' && <span className={`block text-[12px] ${MUTED}`}>{p.role === 'owner' ? 'Owner' : 'Manager'}</span>}
                        </span>
                        <Pill e={at(p.id, day)} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Computer: the whole week */}
              <div className={`${CARD} hidden overflow-x-auto lg:block`}>
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#E4DFCF] dark:border-[#2A3A30]">
                      <th className="p-3" />
                      {days.map((d) => <th key={d} className={`p-3 text-center text-[12px] font-extrabold uppercase tracking-wide ${d === today ? 'text-[#14653A] dark:text-[#8FD6AC]' : MUTED}`}>{fmt(d, { weekday: 'short', day: 'numeric' })}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {people.map((p) => (
                      <tr key={p.id} className="border-b border-[#E4DFCF] last:border-0 dark:border-[#2A3A30]">
                        <th className="min-w-36 p-3 font-bold">{p.name}{p.id === me.user_id ? ' (you)' : ''}{p.role !== 'staff' && <span className={`block text-[12px] font-normal ${MUTED}`}>{p.role === 'owner' ? 'Owner' : 'Manager'}</span>}</th>
                        {days.map((d) => (
                          <td key={d} className="p-1.5 text-center">
                            <button type="button" disabled={!editor} onClick={() => openCell(p, d)} className="inline-flex min-h-11 min-w-24 items-center justify-center rounded-[12px] transition enabled:hover:bg-[#1D2A22]/[0.05] enabled:active:scale-95"><Pill e={at(p.id, d)} center /></button>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {cell && <CellSheet business={business} me={me} who={cell} date={cell.date} types={types} entry={at(cell.id, cell.date)} live={published}
        onClose={(m) => { setCell_(null); if (m) setMessage(m); }} />}
      {typesOpen && <ShiftTypesSheet business={business} me={me} types={types} onClose={() => setTypesOpen(false)} />}
    </main>
  );
}
