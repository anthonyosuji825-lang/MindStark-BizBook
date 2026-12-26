import { useState, type FormEvent } from 'react';
import { cashMovement, countsOn, expectedCash, gapText, saveCount, suggestedOpening, type CountView } from '../db/cashCount';
import { clockTime } from '../db/attendance';
import { formatNaira, nairaToKobo } from '../db/money';
import type { Member } from '../db/types';
import { CARD, EYEBROW, FIELD, MUTED, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { useLive } from '../lib/useBusinessData';

const OK = 'bg-[#DDF0E2] text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]';
const BAD = 'bg-[#FDE7E3] text-[#A12A1D] dark:bg-[#3A1612] dark:text-[#FFB4A8]';

/** The end-of-day cash check. Every count is saved, with who counted, so the owner can see it. */
export default function CashCheck({ businessId, date, me }: { businessId: string; date: string; me: Pick<Member, 'role' | 'user_id'> }) {
  const movement = useLive(() => cashMovement(businessId, date), null, [businessId, date]);
  const counts = useLive(() => countsOn(businessId, date, me), [] as CountView[], [businessId, date, me.role, me.user_id]);
  const suggested = useLive(() => suggestedOpening(businessId, date), null as number | null, [businessId, date]);

  const [opening, setOpening] = useState('');
  const [touched, setTouched] = useState(false);
  const [taken, setTaken] = useState('');
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<CountView | null>(null);

  // Start from what was left in the drawer last time. The person can change it.
  const openingShown = touched || suggested === null ? opening : String(suggested / 100);

  if (!movement) return null;
  const { cashIn, cashOut } = movement;
  const o = nairaToKobo(openingShown || '0');
  const t = nairaToKobo(taken || '0');
  const c = counted.trim() === '' ? null : nairaToKobo(counted);
  const expected = o !== null && t !== null ? expectedCash(o, cashIn, cashOut, t) : null;
  const gap = expected !== null && c !== null ? c - expected : null;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const row = await saveCount(businessId, me, date, { opening: openingShown, taken, counted, note });
      setSaved({ ...row, name: 'You' });
      setCounted(''); setNote('');
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={save} className={`${CARD} flex flex-col gap-4 p-4`}>
        <div>
          <h2 className={EYEBROW}>Cash check</h2>
          <div className="mt-2 grid grid-cols-2 gap-2.5 text-center">
            {([['Cash in', cashIn], ['Cash spent', cashOut]] as const).map(([k, v]) => (
              <div key={k} className="rounded-[14px] bg-[#1D2A22]/[0.05] p-2.5 dark:bg-white/[0.07]">
                <span className={`block text-[12px] font-semibold ${MUTED}`}>{k}</span>
                <span className="block font-extrabold tabular-nums">{formatNaira(v)}</span>
              </div>
            ))}
          </div>
        </div>
        {([
          ['Cash you started the day with (₦)', openingShown, (v: string) => { setOpening(v); setTouched(true); }],
          ['Cash you removed, for yourself or the bank (₦)', taken, setTaken],
          ['Cash you counted now (₦)', counted, setCounted],
        ] as const).map(([label, value, set]) => (
          <label key={label} className="flex flex-col gap-1.5">
            <span className={`text-[13px] font-semibold ${MUTED}`}>{label}</span>
            <input inputMode="decimal" value={value} onChange={(e) => { set(e.target.value); setSaved(null); }} className={FIELD} />
          </label>
        ))}
        {gap !== null && expected !== null && (
          <p role="status" className={`rounded-[16px] p-3.5 text-[14.5px] font-semibold ${gap === 0 ? OK : BAD}`}>
            Expected {formatNaira(expected)}. {gapText(gap)}
          </p>
        )}
        {gap !== null && gap !== 0 && (
          <label className="flex flex-col gap-1.5">
            <span className={`text-[13px] font-semibold ${MUTED}`}>What do you think happened? (optional)</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Gave change from my own money" className={FIELD} />
          </label>
        )}
        {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
        {saved && <p role="status" className={`rounded-[16px] p-3.5 font-semibold ${saved.gap_kobo === 0 ? OK : BAD}`}>Saved. You counted {formatNaira(saved.counted_kobo)}. {gapText(saved.gap_kobo)}{saved.gap_kobo !== 0 && me.role === 'staff' ? ' The owner has been told.' : ''}</p>}
        <button type="submit" disabled={busy} className={PRIMARY}>{busy ? 'Saving…' : 'Save my count'}</button>
      </form>

      {counts.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={EYEBROW}>{me.role === 'staff' ? 'Your counts today' : 'Counts today'}</h2>
          <ul className={`${CARD} divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
            {counts.map((k) => (
              <li key={k.id} className="flex flex-col gap-0.5 px-4 py-3">
                <span className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate font-bold">{formatNaira(k.counted_kobo)} <span className={`font-normal ${MUTED}`}>· {k.counted_by === me.user_id ? 'you' : k.name}, {clockTime(k.created_at)}</span></span>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12.5px] font-bold ${k.gap_kobo === 0 ? OK : BAD}`}>{k.gap_kobo === 0 ? 'Balances' : k.gap_kobo < 0 ? `${formatNaira(-k.gap_kobo)} short` : `${formatNaira(k.gap_kobo)} extra`}</span>
                </span>
                {k.note && <span className={`text-[13px] ${MUTED}`}>{k.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
