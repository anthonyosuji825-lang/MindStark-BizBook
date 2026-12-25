import { useState } from 'react';
import AlertsCard from '../components/AlertsCard';
import FormSheet from '../components/FormSheet';
import Icon, { type IconName } from '../components/Icon';
import PageHeader from '../components/PageHeader';
import { todayLagos } from '../db/db';
import {
  addScheduleItem, canSchedule, changeScheduleItem, clock, DEFAULT_REMINDERS, dayCounts, itemsOn, KINDS, lagosParts, REMINDERS,
  removeScheduleItem, scheduleItems, setScheduleDone, whenText, type ScheduleInput,
} from '../db/schedule';
import type { IsoDate, Member, ScheduleItem, ScheduleKind } from '../db/types';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.key, k.label])) as Record<ScheduleKind, string>;
const SMALL_FIELD = `${FIELD} !h-12 !px-3 !text-[15.5px]`;

/** Each kind of item has its own colour and icon, so a day can be read at a glance. */
const LOOK: Record<ScheduleKind, { icon: IconName; chip: string; dot: string; faded: string }> = {
  meeting: { icon: 'team', chip: 'bg-[#DDF0E2] text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]', dot: 'bg-[#14653A] dark:bg-[#8FD6AC]', faded: 'bg-[#14653A]/30 dark:bg-[#8FD6AC]/30' },
  delivery: { icon: 'stock', chip: 'bg-[#F6EBCB] text-[#8A5A00] dark:bg-[#FFD27A]/15 dark:text-[#FFD27A]', dot: 'bg-[#C98A12] dark:bg-[#FFD27A]', faded: 'bg-[#C98A12]/30 dark:bg-[#FFD27A]/30' },
  payment: { icon: 'expense', chip: 'bg-[#F8E3DF] text-[#A12A1D] dark:bg-[#FFB4A8]/15 dark:text-[#FFB4A8]', dot: 'bg-[#C0392B] dark:bg-[#FFB4A8]', faded: 'bg-[#C0392B]/30 dark:bg-[#FFB4A8]/30' },
  other: { icon: 'calendar', chip: 'bg-[#E3ECF3] text-[#3D5A73] dark:bg-[#A9C7E0]/15 dark:text-[#A9C7E0]', dot: 'bg-[#4F7597] dark:bg-[#A9C7E0]', faded: 'bg-[#4F7597]/30 dark:bg-[#A9C7E0]/30' },
};

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number): IsoDate => `${y}-${pad(m + 1)}-${pad(d)}`;
const noon = (d: IsoDate) => new Date(`${d}T12:00:00Z`);
const addDays = (d: IsoDate, n: number): IsoDate => { const x = noon(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) as IsoDate; };
const fmt = (d: IsoDate, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NG', { timeZone: 'UTC', ...o }).format(noon(d));
const longDay = (d: IsoDate) => fmt(d, { weekday: 'long', day: 'numeric', month: 'long' });
const timeParts = (iso: string) => { const [t, ap] = clock(iso).split(/\s+/); return { t, ap: (ap ?? '').toUpperCase() }; };
const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;

type Counts = Map<IsoDate, { open: number; total: number }>;
type KindsByDay = Map<IsoDate, { kind: ScheduleKind; done: boolean }[]>;

function Calendar({ cursor, kindsByDay, counts, selected, today, expanded, onPick, onCursor, onToggle }: {
  cursor: { year: number; month: number }; kindsByDay: KindsByDay; counts: Counts; selected: IsoDate; today: IsoDate; expanded: boolean;
  onPick: (d: IsoDate) => void; onCursor: (delta: number) => void; onToggle: () => void;
}) {
  const { year, month } = cursor;
  const offset = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;      // Monday first
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const monthDays: (IsoDate | null)[] = [...Array<null>(offset).fill(null), ...Array.from({ length }, (_, i) => iso(year, month, i + 1))];
  const dow = (new Date(`${selected}T12:00:00Z`).getUTCDay() + 6) % 7;
  const week = Array.from({ length: 7 }, (_, i) => addDays(selected, i - dow));
  const showToday = selected !== today || year !== Number(today.slice(0, 4)) || month !== Number(today.slice(5, 7)) - 1;
  const title = expanded ? `${MONTHS[month]} ${year}` : `${MONTHS[Number(selected.slice(5, 7)) - 1]} ${selected.slice(0, 4)}`;

  const cell = (date: IsoDate) => {
    const on = date === selected;
    const list = kindsByDay.get(date) ?? [];
    const c = counts.get(date);
    return (
      <button key={date} type="button" onClick={() => onPick(date)} aria-pressed={on}
        aria-label={`${longDay(date)}${c ? `, ${c.total} ${c.total === 1 ? 'item' : 'items'}` : ''}`}
        className={`mx-auto flex h-[3.1rem] w-full max-w-[2.9rem] flex-col items-center justify-center gap-1 rounded-[14px] text-[15.5px] font-bold tabular-nums transition active:scale-95 ${on
          ? 'bg-gradient-to-br from-[#14653A] to-[#0F4A2C] text-white shadow-[0_8px_16px_-8px_rgba(15,74,44,0.8)] dark:from-[#2E8B57] dark:to-[#1F6B40]'
          : date === today ? 'bg-[#14653A]/[0.08] text-[#14653A] ring-1 ring-inset ring-[#14653A]/40 dark:bg-[#8FD6AC]/10 dark:text-[#8FD6AC] dark:ring-[#8FD6AC]/40' : ''}`}>
        {Number(date.slice(8))}
        <span aria-hidden="true" className="flex h-1.5 items-center gap-[3px]">
          {list.slice(0, 3).map((k, i) => <span key={i} className={`size-1.5 rounded-full ${on ? 'bg-white' : k.done ? LOOK[k.kind].faded : LOOK[k.kind].dot}`} />)}
        </span>
      </button>
    );
  };

  return (
    <section className={`${CARD} p-3`} aria-label="Calendar">
      <div className="mb-1 flex items-center gap-1">
        <button type="button" onClick={onToggle} aria-expanded={expanded} aria-label={expanded ? 'Show one week' : 'Show the whole month'}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-full px-2 text-left lg:pointer-events-none">
          <h2 className="truncate text-[17px] font-extrabold">{title}</h2>
          <span className={`text-[#6A6F62] transition lg:hidden ${expanded ? '-rotate-90' : 'rotate-90'}`}><Icon name="chevron" size={18} /></span>
        </button>
        {showToday && <button type="button" onClick={() => onPick(today)} className="min-h-9 rounded-full bg-[#14653A]/10 px-3 text-[13px] font-extrabold text-[#14653A] active:scale-95 dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]">Today</button>}
        <button type="button" onClick={() => onCursor(-1)} aria-label={expanded || isDesktop() ? 'Previous month' : 'Previous week'} className="grid size-11 place-items-center rounded-full active:bg-[#1D2A22]/[0.06] dark:active:bg-white/10"><span className="rotate-180"><Icon name="chevron" size={20} /></span></button>
        <button type="button" onClick={() => onCursor(1)} aria-label={expanded || isDesktop() ? 'Next month' : 'Next week'} className="grid size-11 place-items-center rounded-full active:bg-[#1D2A22]/[0.06] dark:active:bg-white/10"><Icon name="chevron" size={20} /></button>
      </div>
      <div className="grid grid-cols-7 text-center">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className={`pb-1 text-[11.5px] font-extrabold ${MUTED}`}>{d}</span>)}
      </div>
      <div className={`grid-cols-7 gap-y-0.5 text-center ${expanded ? 'grid' : 'hidden lg:grid'}`}>
        {monthDays.map((d, i) => (d ? cell(d) : <span key={`b${i}`} />))}
      </div>
      <div className={`grid-cols-7 gap-y-0.5 text-center ${expanded ? 'hidden' : 'grid lg:hidden'}`}>
        {week.map((d) => cell(d))}
      </div>
    </section>
  );
}

function Pill({ children, tone }: { children: React.ReactNode; tone: 'next' | 'done' }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide ${tone === 'next' ? 'bg-[#14653A] text-white dark:bg-[#2E8B57]' : 'bg-[#1D2A22]/[0.07] text-[#6A6F62] dark:bg-white/10 dark:text-[#9FAEA4]'}`}>{children}</span>;
}

function ItemRow({ item, canEdit, next, onEdit, onDone }: { item: ScheduleItem; canEdit: boolean; next: boolean; onEdit: () => void; onDone: () => void }) {
  const look = LOOK[item.kind];
  const { t, ap } = timeParts(item.starts_at);
  const reminders = REMINDERS.filter((r) => item.remind_before.includes(r.minutes)).map((r) => r.label.toLowerCase());
  return (
    <li className="group flex gap-2.5">
      <div className="w-[3.4rem] shrink-0 pt-3.5 text-right leading-none">
        <span className={`block text-[16px] font-extrabold tabular-nums ${item.done ? 'text-[#6A6F62] dark:text-[#9FAEA4]' : ''}`}>{t}</span>
        <span className={`mt-1 block text-[11px] font-extrabold tracking-wider ${MUTED}`}>{ap}</span>
      </div>
      <div aria-hidden="true" className="flex shrink-0 flex-col items-center pt-[1.15rem]">
        <span className={`size-3 rounded-full ring-4 ring-[#F6F3EA] dark:ring-[#101712] ${item.done ? look.faded : look.dot}`} />
        <span className="mt-1 w-px flex-1 bg-[#DCD6C3] group-last:hidden dark:bg-[#2A3A30]" />
      </div>
      <div className={`${CARD} mb-3 flex min-w-0 flex-1 items-start gap-2 p-3 ${item.done ? 'opacity-65' : ''}`}>
        <button type="button" onClick={onEdit} disabled={!canEdit} className="min-w-0 flex-1 text-left">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className={`inline-flex items-center gap-1 rounded-full py-1 pl-1.5 pr-2.5 text-[12px] font-extrabold ${look.chip}`}><Icon name={look.icon} size={14} />{KIND_LABEL[item.kind]}</span>
            {next && !item.done && <Pill tone="next">Next up</Pill>}
            {item.done && <Pill tone="done">Done</Pill>}
          </span>
          <span className={`mt-1.5 block break-words text-[16.5px] font-bold leading-snug ${item.done ? 'line-through decoration-[#6A6F62]/60' : ''}`}>{item.title}</span>
          {item.details && <span className={`mt-1 block whitespace-pre-wrap break-words text-[14px] leading-snug ${MUTED}`}>{item.details}</span>}
          {reminders.length > 0 && (
            <span className={`mt-2 flex items-start gap-1.5 text-[12px] font-semibold leading-snug ${MUTED}`}><span className="mt-px shrink-0"><Icon name="bell" size={14} /></span>Reminds {reminders.join(', ')}</span>
          )}
        </button>
        {canEdit && (
          <button type="button" onClick={onDone} aria-label={item.done ? 'Mark as not done' : 'Mark as done'} aria-pressed={item.done}
            className={`grid size-11 shrink-0 place-items-center rounded-full border-2 transition active:scale-90 ${item.done ? 'border-[#14653A] bg-[#14653A] text-white dark:border-[#2E8B57] dark:bg-[#2E8B57]' : 'border-[#B9C6B8] text-transparent dark:border-[#33453A]'}`}>
            <Icon name="check" size={20} />
          </button>
        )}
      </div>
    </li>
  );
}

function ItemForm({ businessId, me, item, date, today, onClose }: { businessId: string; me: Member; item?: ScheduleItem; date: IsoDate; today: IsoDate; onClose: (message?: string) => void }) {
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
  const quick: { label: string; date: IsoDate }[] = [{ label: 'Today', date: today }, { label: 'Tomorrow', date: addDays(today, 1) }, { label: 'Next week', date: addDays(today, 7) }];

  const footer = (
    <div className="flex flex-col gap-2">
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
        <button type="button" onClick={() => setConfirm(true)} className="min-h-11 text-[15px] font-bold text-[#A12A1D] dark:text-[#FFB4A8]">Remove from schedule</button>
      ))}
    </div>
  );

  return (
    <FormSheet title={item ? 'Change this item' : 'Add to the schedule'} onClose={() => onClose()} footer={footer}>
      <div className="flex flex-col gap-5 pt-1">
        <label className="flex flex-col gap-1.5">
          <span className={EYEBROW}>What is it?</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Meet the rice supplier" className={SMALL_FIELD} />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className={EYEBROW}>Kind</span>
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Kind">
            {KINDS.map((k) => {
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
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Date</span><input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={SMALL_FIELD} /></label>
            <label className="flex min-w-0 flex-col gap-1.5"><span className={EYEBROW}>Time</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={SMALL_FIELD} /></label>
          </div>
          <div role="group" aria-label="Quick dates" className="grid grid-cols-3 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
            {quick.map((q) => (
              <button key={q.label} type="button" aria-pressed={day === q.date} onClick={() => setDay(q.date)}
                className={`min-h-10 rounded-[10px] text-[14px] font-bold transition active:scale-95 ${day === q.date ? 'bg-[#FFFDF8] text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#2A3A30] dark:text-[#8FD6AC]' : MUTED}`}>{q.label}</button>
            ))}
          </div>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className={EYEBROW}>Details (optional)</span>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={3} maxLength={1000} placeholder="Where, who, what to bring" className={`${FIELD} !h-auto resize-none py-3 !text-base`} />
        </label>
        <div className="flex flex-col gap-2">
          <span className={EYEBROW}>Remind everyone</span>
          <div className="grid grid-cols-2 gap-2">
            {REMINDERS.map((r) => {
              const on = remind.includes(r.minutes);
              return (
                <button key={r.minutes} type="button" aria-pressed={on} onClick={() => toggle(r.minutes)}
                  className={`flex min-h-12 items-center gap-2.5 rounded-[14px] border px-3 text-left text-[14px] font-bold leading-tight transition active:scale-[0.97] ${on ? 'border-[#14653A] bg-[#14653A]/[0.07] text-[#14653A] dark:border-[#8FD6AC] dark:bg-[#8FD6AC]/10 dark:text-[#8FD6AC]' : 'border-[#D8D2BF] dark:border-[#33453A]'}`}>
                  <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-[#14653A] bg-[#14653A] text-white dark:border-[#2E8B57] dark:bg-[#2E8B57]' : 'border-[#B9C6B8] text-transparent dark:border-[#4A5A50]'}`}><Icon name="check" size={12} /></span>
                  {r.label}
                </button>
              );
            })}
          </div>
          {remind.length === 0 && <p className={`text-[12.5px] ${MUTED}`}>No reminder will be sent.</p>}
        </div>
      </div>
    </FormSheet>
  );
}

export default function ScheduleScreen({ businessId, me, onBack }: { businessId: string; me: Member; onBack: () => void }) {
  const today = todayLagos();
  const [selected, setSelected] = useState<IsoDate>(today);
  const [cursor, setCursor] = useState({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 });
  const [expanded, setExpanded] = useState(false);
  const [form, setForm] = useState<{ item?: ScheduleItem } | null>(null);
  const [message, setMessage] = useState('');
  const canEdit = canSchedule(me.role);

  const items = useLive<ScheduleItem[]>(() => scheduleItems(businessId), [], [businessId]);
  const counts = dayCounts(items);
  const kindsByDay: KindsByDay = new Map();
  for (const i of items) {
    const d = lagosParts(i.starts_at).date;
    kindsByDay.set(d, [...(kindsByDay.get(d) ?? []), { kind: i.kind, done: i.done }]);
  }
  const day = itemsOn(items, selected);
  const open = day.filter((i) => !i.done).length;
  const nextUp = selected === today ? day.find((i) => !i.done && i.starts_at >= new Date().toISOString()) : undefined;
  const upcoming = items.filter((i) => !i.done && i.starts_at >= new Date().toISOString() && lagosParts(i.starts_at).date !== selected).slice(0, 5);

  function pick(d: IsoDate) {
    setSelected(d);
    setCursor({ year: Number(d.slice(0, 4)), month: Number(d.slice(5, 7)) - 1 });
    setMessage('');
  }
  function step(delta: number) {
    if (expanded || isDesktop()) {
      const d = new Date(Date.UTC(cursor.year, cursor.month + delta, 1));
      setCursor({ year: d.getUTCFullYear(), month: d.getUTCMonth() });
    } else pick(addDays(selected, delta * 7));
  }
  const add = () => { setForm({}); setMessage(''); };

  const weekday = selected === today ? 'Today' : selected === addDays(today, 1) ? 'Tomorrow' : fmt(selected, { weekday: 'long' });

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-3 p-4 pb-10 lg:max-w-5xl lg:p-8">
      <PageHeader title="Schedule" onBack={onBack} action={canEdit && (
        <button type="button" onClick={add} aria-label="Add to schedule"
          className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-[#14653A] to-[#0F4A2C] text-white shadow-[0_10px_18px_-8px_rgba(15,74,44,0.8)] transition active:scale-95"><Icon name="plus" size={22} /></button>
      )} />
      <AlertsCard compact />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-x-6">
        <div className="lg:col-start-1 lg:row-start-1">
          <Calendar cursor={cursor} kindsByDay={kindsByDay} counts={counts} selected={selected} today={today} expanded={expanded} onPick={pick} onCursor={step} onToggle={() => setExpanded((e) => !e)} />
        </div>

        <div className="flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="flex items-center gap-3">
            <div aria-hidden="true" className="flex size-[3.6rem] shrink-0 flex-col items-center justify-center rounded-[18px] bg-gradient-to-br from-[#14653A] to-[#0B3522] text-white shadow-[0_12px_20px_-10px_rgba(15,74,44,0.85)]">
              <span className="text-[11px] font-extrabold uppercase leading-none tracking-widest text-[#F6D77A]">{fmt(selected, { month: 'short' })}</span>
              <span className="mt-0.5 text-[24px] font-extrabold leading-none tabular-nums">{Number(selected.slice(8))}</span>
            </div>
            <div className="min-w-0">
              <h2 className="text-[21px] font-extrabold leading-tight">{weekday}</h2>
              <p className={`text-[13.5px] ${MUTED}`}>
                {selected === today || selected === addDays(today, 1) ? `${longDay(selected)} · ` : ''}
                {day.length === 0 ? 'Nothing planned' : open === 0 ? `All ${day.length} done` : `${open} to do${day.length > open ? `, ${day.length - open} done` : ''}`}
              </p>
            </div>
          </div>
          {message && <p role="status" className="rounded-[16px] bg-[#DDF0E2] p-3 text-[0.95rem] font-semibold text-[#14653A]">{message}</p>}

          {day.length === 0 ? (
            <div className={`${CARD} flex flex-col items-center gap-1 px-4 py-8 text-center`}>
              <span className="flex size-14 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name="calendar" size={26} /></span>
              <span className="mt-2 text-lg font-extrabold">A free day</span>
              <span className={`text-[13.5px] ${MUTED}`}>{canEdit ? 'Add a meeting, delivery or payment date.' : 'The owner or manager has not added anything for this day.'}</span>
              {canEdit && <button type="button" onClick={add} className={`${PRIMARY} mt-3 !min-h-12 !w-auto px-6 !text-base`}><Icon name="plus" size={18} />Add something</button>}
            </div>
          ) : (
            <>
              <ul className="flex flex-col">
                {day.map((i) => <ItemRow key={i.id} item={i} canEdit={canEdit} next={nextUp?.id === i.id} onEdit={() => { setForm({ item: i }); setMessage(''); }} onDone={() => void setScheduleDone(i, me, !i.done)} />)}
              </ul>
              {canEdit && <button type="button" onClick={add} className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#C9D5C8] font-bold text-[#14653A] transition active:scale-[0.98] dark:border-[#33453A] dark:text-[#8FD6AC]"><Icon name="plus" size={18} />Add for {fmt(selected, { weekday: 'short', day: 'numeric', month: 'short' })}</button>}
            </>
          )}
          {!canEdit && <p className={`text-center text-[13px] ${MUTED}`}>Only the owner or a manager can add to the schedule.</p>}
        </div>

        {upcoming.length > 0 && (
          <section className={`${CARD} p-4 lg:col-start-1 lg:row-start-2`}>
            <h2 className={EYEBROW}>Coming up</h2>
            <ul className="mt-1 flex flex-col">
              {upcoming.map((i) => (
                <li key={i.id} className="border-t border-[#E4DFCF] first:border-t-0 dark:border-[#2A3A30]">
                  <button type="button" onClick={() => pick(lagosParts(i.starts_at).date)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
                    <span className={`grid size-9 shrink-0 place-items-center rounded-full ${LOOK[i.kind].chip}`}><Icon name={LOOK[i.kind].icon} size={17} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{i.title}</span>
                      <span className={`block text-[12.5px] ${MUTED}`}>{whenText(i.starts_at)}</span>
                    </span>
                    <span className={MUTED}><Icon name="chevron" size={18} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {form && <ItemForm key={form.item?.id ?? 'new'} businessId={businessId} me={me} item={form.item} date={selected} today={today} onClose={(m) => { setForm(null); setMessage(m ?? ''); }} />}
    </main>
  );
}
