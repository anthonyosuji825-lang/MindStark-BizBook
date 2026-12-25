import { useEffect, useState } from 'react';
import FormSheet from '../components/FormSheet';
import Icon from '../components/Icon';
import PageHeader from '../components/PageHeader';
import {
  addMissedShift, canCorrect, clockIn, clockOut, clockTime, correctShift, hoursText, openingOn, removeShift, shiftsBetween, totalsByPerson, whoIsIn,
  type ShiftInput, type ShiftView,
} from '../db/attendance';
import { db, todayLagos } from '../db/db';
import { lagosParts } from '../db/schedule';
import type { Member } from '../db/types';
import { friendlyDate } from '../lib/friendlyDate';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

const SMALL_FIELD = `${FIELD} !h-12 !px-3 !text-[15.5px]`;

/** Ticks once a minute so "in for 3 hrs" stays true while the screen is open. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(t); }, []);
  return now;
}

function ShiftForm({ businessId, me, entry, people, onClose }: {
  businessId: string; me: Member; entry?: ShiftView; people: { userId: string; name: string }[]; onClose: (message?: string) => void;
}) {
  const now = lagosParts(new Date().toISOString());
  const start = entry ? lagosParts(entry.clock_in_at) : now;
  const end = entry?.clock_out_at ? lagosParts(entry.clock_out_at) : now;
  const [who, setWho] = useState(entry?.user_id ?? people[0]?.userId ?? '');
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(entry ? start.time : '08:00');
  const [out, setOut] = useState(entry ? !!entry.clock_out_at : true);
  const [outDate, setOutDate] = useState(end.date);
  const [outTime, setOutTime] = useState(entry?.clock_out_at ? end.time : '17:00');
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = (): ShiftInput => ({ date, inTime: time, outDate: out ? outDate : undefined, outTime: out ? outTime : undefined, reason });
  const seg = (on: boolean) => `min-h-10 rounded-[10px] text-[14px] font-bold transition active:scale-95 ${on ? 'bg-[#FFFDF8] text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#2A3A30] dark:text-[#8FD6AC]' : MUTED}`;

  async function run(fn: () => Promise<unknown>, message: string) {
    setBusy(true); setError('');
    try { await fn(); onClose(message); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }

  const footer = (
    <div className="flex flex-col gap-2">
      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
      <button type="button" disabled={busy} className={PRIMARY}
        onClick={() => void run(() => (entry ? correctShift(entry, me, input()) : addMissedShift(businessId, me, who, input())), entry ? 'Time corrected.' : 'Day added.')}>
        {busy ? 'Saving…' : entry ? 'Save correction' : 'Add this day'}
      </button>
      {entry && (confirm ? (
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => void run(() => removeShift(entry, me, reason), 'Entry removed.')} className={`${GHOST} flex-1 font-bold !text-[#A12A1D] dark:!text-[#FFB4A8]`}>Yes, remove it</button>
          <button type="button" onClick={() => setConfirm(false)} className={`${GHOST} flex-1`}>Keep it</button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="min-h-11 text-[15px] font-bold text-[#A12A1D] dark:text-[#FFB4A8]">Remove this entry</button>
      ))}
    </div>
  );

  return (
    <FormSheet title={entry ? `${entry.name}’s time` : 'Add a missed day'} onClose={() => onClose()} footer={footer}>
      <div className="flex flex-col gap-5 pt-1">
        {!entry && (
          <label className="flex flex-col gap-1.5">
            <span className={EYEBROW}>Who</span>
            <select value={who} onChange={(e) => setWho(e.target.value)} className={SMALL_FIELD}>
              {people.map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}
            </select>
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Came in</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={SMALL_FIELD} /></label>
          <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Time</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={SMALL_FIELD} /></label>
        </div>
        <div className="flex flex-col gap-2">
          <div role="group" aria-label="Left" className="grid grid-cols-2 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
            <button type="button" aria-pressed={out} onClick={() => setOut(true)} className={seg(out)}>Closed for the day</button>
            <button type="button" aria-pressed={!out} onClick={() => setOut(false)} className={seg(!out)}>Not clocked out</button>
          </div>
          {out && (
            <div className="grid grid-cols-2 gap-3">
              <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Left</span><input type="date" value={outDate} onChange={(e) => setOutDate(e.target.value)} className={SMALL_FIELD} /></label>
              <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Time</span><input type="time" value={outTime} onChange={(e) => setOutTime(e.target.value)} className={SMALL_FIELD} /></label>
            </div>
          )}
        </div>
        <label className="flex flex-col gap-1.5">
          <span className={EYEBROW}>Why are you changing this?</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Forgot to clock out" className={SMALL_FIELD} />
        </label>
        {entry?.orig_in_at && (
          <p className={`text-[13px] ${MUTED}`}>First recorded: {clockTime(entry.orig_in_at)}{entry.orig_out_at ? ` to ${clockTime(entry.orig_out_at)}` : ''}. This stays on record.</p>
        )}
      </div>
    </FormSheet>
  );
}

function Chip({ children, tone }: { children: string; tone: 'warn' | 'plain' }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${tone === 'warn' ? 'bg-[#FFF4DC] text-[#8A5A00] dark:bg-[#FFD27A]/15 dark:text-[#FFD27A]' : 'bg-[#ECEBE4] text-[#555A4D] dark:bg-white/10 dark:text-[#B4C3B9]'}`}>{children}</span>;
}

/** Clock in and out. The first clock-in of the day is when the shop opened. */
export default function AttendanceScreen({ businessId, me, onBack }: { businessId: string; me: Member; onBack: () => void }) {
  const now = useNow();
  const today = todayLagos();
  const manager = canCorrect(me);
  const [form, setForm] = useState<{ entry?: ShiftView } | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [from, to] = [`${today.slice(0, 7)}-01`, today];

  const shifts = useLive(() => shiftsBetween(businessId, from, to, manager ? undefined : me.user_id, now), [] as ShiftView[], [businessId, from, to, manager, me.user_id, now.getMinutes()]);
  const inNow = useLive(() => whoIsIn(businessId, now), [] as ShiftView[], [businessId, now.getMinutes()]);
  const opened = useLive(() => openingOn(businessId, today), null, [businessId, today]);
  const team = useLive(async () => (await db.members.where('business_id').equals(businessId).toArray()).map((m) => ({ userId: m.user_id, name: m.display_name || 'Team member' })), [] as { userId: string; name: string }[], [businessId]);

  const mine = inNow.find((s) => s.user_id === me.user_id);
  const totals = totalsByPerson(shifts);
  const days = [...new Set(shifts.map((s) => lagosParts(s.clock_in_at).date))];

  async function tap() {
    setBusy(true); setError(''); setMessage('');
    try { if (mine) await clockOut(businessId, me); else await clockIn(businessId, me); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }
  const missingMine = shifts.find((s) => s.user_id === me.user_id && s.state === 'missing');

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Attendance" onBack={onBack} action={manager && (
        <button type="button" onClick={() => { setForm({}); setMessage(''); }} aria-label="Add a missed day"
          className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-[#14653A] to-[#0F4A2C] text-white shadow-[0_10px_18px_-8px_rgba(15,74,44,0.8)] transition active:scale-95"><Icon name="plus" size={22} /></button>
      )} />

      <section className={`${CARD} flex flex-col items-center gap-3 p-5 text-center`}>
        <span className={`grid size-12 place-items-center rounded-full ${mine ? 'bg-[#DDF0E2] text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]' : 'bg-[#ECEBE4] text-[#555A4D] dark:bg-white/10 dark:text-[#B4C3B9]'}`}><Icon name="clock" size={26} /></span>
        <div>
          <p className="text-[19px] font-extrabold">{mine ? `You are in, since ${clockTime(mine.clock_in_at)}` : 'You are not clocked in'}</p>
          <p className={`mt-0.5 text-[14px] ${MUTED}`}>
            {mine ? hoursText(mine.minutes) + ' so far'
              : opened ? `Shop opened at ${clockTime(opened.at)} by ${opened.userId === me.user_id ? 'you' : opened.name}`
              : 'Nobody has clocked in yet today'}
          </p>
        </div>
        {mine && opened && <p className={`text-[13px] ${MUTED}`}>Shop opened at {clockTime(opened.at)} by {opened.userId === me.user_id ? 'you' : opened.name}</p>}
        <button type="button" disabled={busy} onClick={() => void tap()} className={mine ? `${GHOST} w-full !min-h-14 !text-lg font-extrabold` : PRIMARY}>
          {busy ? 'Please wait…' : mine ? 'Clock out' : 'Clock in'}
        </button>
        {error && <p role="alert" className={`${NOTE_WARN} w-full text-left`}>{error}</p>}
        {missingMine && <p className={`${NOTE_WARN} w-full text-left`}>You did not clock out on {friendlyDate(lagosParts(missingMine.clock_in_at).date, today).toLowerCase()}. Ask the owner or a manager to fix it.</p>}
      </section>

      {message && <p role="status" className={NOTE_OK}>{message}</p>}

      <section className="flex flex-col gap-2">
        <h2 className={EYEBROW}>At work now</h2>
        {inNow.length === 0 ? <p className={`text-[14.5px] ${MUTED}`}>Nobody is clocked in.</p> : (
          <ul className={`${CARD} divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
            {inNow.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0 truncate font-bold">{s.name}{s.user_id === me.user_id ? ' (you)' : ''}</span>
                <span className={`shrink-0 text-[13.5px] tabular-nums ${MUTED}`}>since {clockTime(s.clock_in_at)} · {hoursText(s.minutes)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {manager && totals.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={EYEBROW}>This month</h2>
          <ul className={`${CARD} divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
            {totals.map((t) => (
              <li key={t.userId} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0 truncate font-bold">{t.name}</span>
                <span className={`shrink-0 text-right text-[13.5px] tabular-nums ${MUTED}`}>
                  {t.days} {t.days === 1 ? 'day' : 'days'}{t.minutes > 0 ? ` · ${hoursText(t.minutes)}` : ''}{t.missing > 0 ? ` · ${t.missing} no clock-out` : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className={EYEBROW}>{manager ? 'Everyone’s days' : 'Your days'}</h2>
        {days.length === 0 && <p className={`text-[14.5px] ${MUTED}`}>Nothing recorded this month yet.</p>}
        {days.map((day) => {
          const list = shifts.filter((s) => lagosParts(s.clock_in_at).date === day);
          return (
            <div key={day} className="flex flex-col gap-1.5">
              <p className="text-[14px] font-extrabold">{friendlyDate(day, today)}</p>
              <ul className={`${CARD} divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
                {list.map((s) => (
                  <li key={s.id}>
                    <button type="button" disabled={!manager} onClick={() => { setForm({ entry: s }); setMessage(''); }} className="flex w-full flex-col gap-1 px-4 py-3 text-left">
                      <span className="flex items-center justify-between gap-3">
                        {manager ? <span className="min-w-0 truncate font-bold">{s.name}</span> : <span className="font-bold tabular-nums">{clockTime(s.clock_in_at)}{s.clock_out_at ? ` to ${clockTime(s.clock_out_at)}` : ''}</span>}
                        <span className={`shrink-0 text-[13.5px] tabular-nums ${MUTED}`}>{s.state === 'missing' ? 'No clock-out' : hoursText(s.minutes)}</span>
                      </span>
                      {manager && <span className="text-[14px] tabular-nums">{clockTime(s.clock_in_at)}{s.clock_out_at ? ` to ${clockTime(s.clock_out_at)}` : s.state === 'in' ? ' · still in' : ''}</span>}
                      <span className="flex flex-wrap gap-1.5 empty:hidden">
                        {s.state === 'missing' && <Chip tone="warn">No clock-out</Chip>}
                        {s.correction_note && <Chip tone="plain">Corrected</Chip>}
                        {manager && s.ahead && <Chip tone="warn">Phone clock ahead</Chip>}
                      </span>
                      {s.correction_note && manager && <span className={`text-[12.5px] ${MUTED}`}>{s.correction_note}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      {form && <ShiftForm businessId={businessId} me={me} entry={form.entry} people={team} onClose={(m) => { setForm(null); if (m) setMessage(m); }} />}
    </main>
  );
}

