import { useEffect, useState } from 'react';
import Icon from '../components/Icon';
import PageHeader from '../components/PageHeader';
import { todayLagos } from '../db/db';
import {
  addScheduleItem, canSchedule, changeScheduleItem, clock, DEFAULT_REMINDERS, dayCounts, itemsOn, KINDS, lagosParts, REMINDERS,
  removeScheduleItem, scheduleItems, setScheduleDone, whenText, type ScheduleInput,
} from '../db/schedule';
import type { IsoDate, Member, ScheduleItem, ScheduleKind } from '../db/types';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { disablePush, enablePush, pushState, type PushState } from '../lib/push';
import { useLive } from '../lib/useBusinessData';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.key, k.label])) as Record<ScheduleKind, string>;
const SMALL_FIELD = `${FIELD} !h-12 !text-base`;

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number): IsoDate => `${y}-${pad(m + 1)}-${pad(d)}`;
const longDay = (d: IsoDate) => new Intl.DateTimeFormat('en-NG', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));

function Calendar({ year, month, counts, selected, today, onPick, onMonth }: {
  year: number; month: number; counts: Map<IsoDate, { open: number; total: number }>; selected: IsoDate; today: IsoDate;
  onPick: (d: IsoDate) => void; onMonth: (delta: number) => void;
}) {
  const offset = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;      // Monday first
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells = [...Array<null>(offset).fill(null), ...Array.from({ length }, (_, i) => i + 1)];
  return (
    <section className={`${CARD} p-3.5`} aria-label="Calendar">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => onMonth(-1)} aria-label="Previous month" className="grid size-11 place-items-center rounded-full active:bg-[#1D2A22]/[0.06]"><span className="rotate-180"><Icon name="chevron" size={20} /></span></button>
        <h2 className="text-[17px] font-extrabold">{MONTHS[month]} {year}</h2>
        <button type="button" onClick={() => onMonth(1)} aria-label="Next month" className="grid size-11 place-items-center rounded-full active:bg-[#1D2A22]/[0.06]"><Icon name="chevron" size={20} /></button>
      </div>
      <div className="grid grid-cols-7 text-center">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className={`pb-1 text-[11.5px] font-extrabold ${MUTED}`}>{d}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={`b${i}`} />;
          const date = iso(year, month, d);
          const c = counts.get(date);
          const on = date === selected;
          return (
            <button key={date} type="button" onClick={() => onPick(date)} aria-pressed={on} aria-label={`${longDay(date)}${c ? `, ${c.total} ${c.total === 1 ? 'item' : 'items'}` : ''}`}
              className={`mx-auto flex h-11 w-10 flex-col items-center justify-center gap-0.5 rounded-[12px] text-[15px] font-semibold transition ${on
                ? 'bg-[#14653A] text-white dark:bg-[#2E8B57]'
                : date === today ? 'ring-2 ring-inset ring-[#14653A]/50 dark:ring-[#8FD6AC]/50' : ''}`}>
              {d}
              <span aria-hidden="true" className={`size-1.5 rounded-full ${c ? (on ? 'bg-white' : c.open ? 'bg-[#14653A] dark:bg-[#8FD6AC]' : 'bg-[#B9C6B8] dark:bg-[#4A5A50]') : ''}`} />
            </button>
          );
        })}
      </div>
    </section>
  );
}

function ItemForm({ businessId, me, item, date, onClose }: { businessId: string; me: Member; item?: ScheduleItem; date: IsoDate; onClose: (message?: string) => void }) {
  const start = item ? lagosParts(item.starts_at) : { date, time: '09:00' };
  const [title, setTitle] = useState(item?.title ?? '');
  const [kind, setKind] = useState<ScheduleKind>(item?.kind ?? 'meeting');
  const [day, setDay] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [details, setDetails] = useState(item?.details ?? '');
  const [remind, setRemind] = useState<number[]>(item?.remind_before ?? DEFAULT_REMINDERS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);

  async function run(fn: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError('');
    try { await fn(); onClose(message); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }
  const input = (): ScheduleInput => ({ title, details, kind, date: day, time, remind });
  const toggle = (m: number) => setRemind((r) => (r.includes(m) ? r.filter((x) => x !== m) : [...r, m]));

  return (
    <section className={`${CARD} flex flex-col gap-4 p-4`}>
      <h2 className="text-[17px] font-extrabold">{item ? 'Change this item' : 'Add to the schedule'}</h2>
      <label className="flex flex-col gap-1.5">
        <span className={EYEBROW}>What is it?</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Meet the rice supplier" className={SMALL_FIELD} />
      </label>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Kind">
        {KINDS.map((k) => (
          <button key={k.key} type="button" role="radio" aria-checked={kind === k.key} onClick={() => setKind(k.key)}
            className={`min-h-11 rounded-full border px-4 text-[14.5px] font-bold transition ${kind === k.key ? 'border-[#14653A] bg-[#14653A]/[0.08] text-[#14653A] dark:border-[#8FD6AC] dark:bg-[#8FD6AC]/12 dark:text-[#8FD6AC]' : 'border-[#E4DFCF] dark:border-[#2A3A30]'}`}>{k.label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Date</span><input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={SMALL_FIELD} /></label>
        <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Time</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={SMALL_FIELD} /></label>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className={EYEBROW}>Details (optional)</span>
        <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={3} maxLength={1000} placeholder="Where, who, what to bring" className={`${FIELD} !h-auto resize-none py-3 !text-base`} />
      </label>
      <div className="flex flex-col gap-2">
        <span className={EYEBROW}>Remind everyone</span>
        <div className="flex flex-wrap gap-2">
          {REMINDERS.map((r) => (
            <button key={r.minutes} type="button" aria-pressed={remind.includes(r.minutes)} onClick={() => toggle(r.minutes)}
              className={`min-h-11 rounded-full border px-4 text-[14px] font-bold transition ${remind.includes(r.minutes) ? 'border-[#14653A] bg-[#14653A] text-white dark:border-[#2E8B57] dark:bg-[#2E8B57]' : 'border-[#E4DFCF] dark:border-[#2A3A30]'}`}>{r.label}</button>
          ))}
        </div>
        {remind.length === 0 && <p className={`text-[12.5px] ${MUTED}`}>No reminder will be sent.</p>}
      </div>
      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
      <button type="button" disabled={busy || title.trim().length < 2} className={PRIMARY}
        onClick={() => void run(() => (item ? changeScheduleItem(item, me, input()) : addScheduleItem(businessId, me, input())), item ? 'Saved.' : 'Added to the schedule.')}>
        {busy ? 'Saving…' : item ? 'Save changes' : 'Add to schedule'}
      </button>
      {item && (confirm ? (
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => void run(() => removeScheduleItem(item, me), 'Removed.')} className={`${GHOST} flex-1 font-bold !text-[#A12A1D] dark:!text-[#FFB4A8]`}>Yes, remove it</button>
          <button type="button" onClick={() => setConfirm(false)} className={`${GHOST} flex-1`}>Keep it</button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className={`${GHOST} font-bold !text-[#A12A1D] dark:!text-[#FFB4A8]`}>Remove from schedule</button>
      ))}
      <button type="button" onClick={() => onClose()} className={GHOST}>Cancel</button>
    </section>
  );
}

function AlertsCard() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { void pushState().then(setState); }, []);
  if (!state || state === 'unsupported') return null;

  const copy: Record<Exclude<PushState, 'unsupported'>, string> = {
    install: 'To get alerts on an iPhone, add BizBook to your Home Screen first (Share, then Add to Home Screen), then open it from there.',
    blocked: 'Alerts are blocked for BizBook. Allow notifications in your browser or phone settings, then come back.',
    off: 'Get a reminder on this phone when something is coming up, even when the app is closed.',
    local: 'Alerts are on. You will see them while BizBook is open.',
    on: 'Alerts are on. You will get a reminder on this phone, even when the app is closed.',
  };
  async function toggle() {
    setBusy(true);
    setError('');
    try {
      if (state === 'on' || state === 'local') { await disablePush(); setState(await pushState()); }
      else setState(await enablePush());
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }
  const on = state === 'on' || state === 'local';
  return (
    <section className={`${CARD} flex items-center gap-3 p-3.5`}>
      <span className={`grid size-11 shrink-0 place-items-center rounded-full ${on ? 'bg-[#DDF0E2] text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]' : 'bg-[#FFF4DC] text-[#7A4B00] dark:bg-[#3A2E12] dark:text-[#FFD27A]'}`}><Icon name="alert" size={22} /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-extrabold">{on ? 'Alerts are on' : 'Alerts are off'}</span>
        <span className={`block text-[13px] leading-snug ${MUTED}`}>{copy[state]}</span>
        {error && <span role="alert" className="mt-1 block text-[13px] font-semibold text-[#A12A1D] dark:text-[#FFB4A8]">{error}</span>}
      </span>
      {(state === 'off' || on) && (
        <button type="button" disabled={busy} onClick={() => void toggle()} className={`${on ? GHOST : PRIMARY} !min-h-11 !w-auto shrink-0 !px-4 !text-[14px] ${on ? 'font-bold' : ''}`}>
          {busy ? '…' : on ? 'Turn off' : 'Turn on'}
        </button>
      )}
    </section>
  );
}

function ItemCard({ item, canEdit, onEdit, onDone }: { item: ScheduleItem; canEdit: boolean; onEdit: () => void; onDone: () => void }) {
  const reminders = REMINDERS.filter((r) => item.remind_before.includes(r.minutes)).map((r) => r.label.toLowerCase());
  return (
    <li className={`${CARD} flex items-stretch gap-3 p-3.5 ${item.done ? 'opacity-60' : ''}`}>
      <div className="flex w-[4.2rem] shrink-0 flex-col items-center justify-center rounded-[14px] bg-[#14653A]/[0.08] py-2 text-[#14653A] dark:bg-[#8FD6AC]/12 dark:text-[#8FD6AC]">
        <span className="text-[16px] font-extrabold leading-none">{clock(item.starts_at).replace(' ', '')}</span>
      </div>
      <button type="button" onClick={onEdit} disabled={!canEdit} className="min-w-0 flex-1 text-left">
        <span className={`block truncate font-bold ${item.done ? 'line-through' : ''}`}>{item.title}</span>
        <span className={`block text-[12.5px] ${MUTED}`}>{KIND_LABEL[item.kind]}{reminders.length > 0 && ` · Reminds: ${reminders.join(', ')}`}</span>
        {item.details && <span className={`mt-1 block whitespace-pre-wrap break-words text-[13.5px] ${MUTED}`}>{item.details}</span>}
      </button>
      {canEdit && (
        <button type="button" onClick={onDone} aria-label={item.done ? 'Mark as not done' : 'Mark as done'} aria-pressed={item.done}
          className={`grid size-11 shrink-0 place-items-center self-center rounded-full border-2 transition ${item.done ? 'border-[#14653A] bg-[#14653A] text-white dark:border-[#2E8B57] dark:bg-[#2E8B57]' : 'border-[#B9C6B8] text-transparent dark:border-[#33453A]'}`}>
          <Icon name="check" size={20} />
        </button>
      )}
    </li>
  );
}

export default function ScheduleScreen({ businessId, me, onBack }: { businessId: string; me: Member; onBack: () => void }) {
  const today = todayLagos();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)) - 1);
  const [selected, setSelected] = useState<IsoDate>(today);
  const [form, setForm] = useState<{ item?: ScheduleItem } | null>(null);
  const [message, setMessage] = useState('');
  const canEdit = canSchedule(me.role);

  const items = useLive<ScheduleItem[]>(() => scheduleItems(businessId), [], [businessId]);
  const counts = dayCounts(items);
  const day = itemsOn(items, selected);
  const upcoming = items.filter((i) => !i.done && i.starts_at >= new Date().toISOString() && lagosParts(i.starts_at).date !== selected).slice(0, 5);

  function changeMonth(delta: number) {
    const d = new Date(Date.UTC(year, month + delta, 1));
    setYear(d.getUTCFullYear());
    setMonth(d.getUTCMonth());
  }
  function pick(d: IsoDate) {
    setSelected(d);
    setForm(null);
    setMessage('');
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-5xl lg:p-8">
      <PageHeader title="Schedule" onBack={onBack} />
      <AlertsCard />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-4">
          <Calendar year={year} month={month} counts={counts} selected={selected} today={today} onPick={pick} onMonth={changeMonth} />
          {upcoming.length > 0 && (
            <section className={`${CARD} p-4`}>
              <h2 className={EYEBROW}>Coming up</h2>
              <ul className="mt-2 flex flex-col">
                {upcoming.map((i) => (
                  <li key={i.id} className="border-t border-[#E4DFCF] first:border-t-0 dark:border-[#2A3A30]">
                    <button type="button" onClick={() => pick(lagosParts(i.starts_at).date)} className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left">
                      <span className="min-w-0 truncate font-semibold">{i.title}</span>
                      <span className={`shrink-0 text-[12.5px] ${MUTED}`}>{whenText(i.starts_at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[17px] font-extrabold">{selected === today ? 'Today' : longDay(selected)}</h2>
            {selected === today && <span className={`text-[13px] ${MUTED}`}>{longDay(selected)}</span>}
          </div>
          {message && <p role="status" className={NOTE_OK}>{message}</p>}

          {form ? (
            <ItemForm key={form.item?.id ?? 'new'} businessId={businessId} me={me} item={form.item} date={selected} onClose={(m) => { setForm(null); setMessage(m ?? ''); }} />
          ) : (
            <>
              {day.length === 0 ? (
                <div className={`${CARD} flex flex-col items-center gap-1 px-4 py-8 text-center`}>
                  <span className="flex size-14 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name="calendar" size={26} /></span>
                  <span className="mt-2 text-lg font-extrabold">Nothing planned</span>
                  <span className={`text-[13px] ${MUTED}`}>{canEdit ? 'Add a meeting, delivery or payment date.' : 'The owner or manager has not added anything for this day.'}</span>
                </div>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {day.map((i) => <ItemCard key={i.id} item={i} canEdit={canEdit} onEdit={() => { setForm({ item: i }); setMessage(''); }} onDone={() => void setScheduleDone(i, me, !i.done)} />)}
                </ul>
              )}
              {canEdit && <button type="button" onClick={() => { setForm({}); setMessage(''); }} className={PRIMARY}><Icon name="plus" size={20} />Add to schedule</button>}
              {!canEdit && <p className={`text-center text-[13px] ${MUTED}`}>Only the owner or a manager can add to the schedule.</p>}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
