import { rulesOf, saveNoteRules } from '../db/notes';
import type { Business, NoteRules } from '../db/types';
import { CARD, EYEBROW, MUTED } from '../lib/ledgerStyle';

function Switch({ on, label, hint, onChange }: { on: boolean; label: string; hint: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-14 w-full items-center gap-3 text-left">
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{label}</span>
        <span className={`block text-[13px] leading-snug ${MUTED}`}>{hint}</span>
      </span>
      <span aria-hidden="true" className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition ${on ? 'bg-[#14653A] dark:bg-[#2E8B57]' : 'bg-[#B9C6B8] dark:bg-[#33453A]'}`}>
        <span className={`size-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

/** Owner only: who staff may send notes to. A manager can always write to the owner. */
export default function NoteRulesCard({ business }: { business: Business }) {
  const rules = rulesOf(business);
  const set = (patch: Partial<NoteRules>) => void saveNoteRules(business, { ...rules, ...patch });
  const off = !rules.staff_owner && !rules.staff_manager;
  return (
    <section className={`${CARD} p-4`}>
      <h2 className={EYEBROW}>Notes from staff</h2>
      <p className={`mt-1 text-[13.5px] leading-snug ${MUTED}`}>Choose who staff can write notes to. You still see every note.</p>
      <div className="mt-2 divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]">
        <Switch on={rules.staff_owner} label="Staff can write to the owner" hint="Shows up in your Notes inbox." onChange={(v) => set({ staff_owner: v })} />
        <Switch on={rules.staff_manager} label="Staff can write to the manager" hint="Managers can reply and mark notes done." onChange={(v) => set({ staff_manager: v })} />
      </div>
      {off && <p className="mt-2 rounded-[12px] bg-[#FFF4DC] p-3 text-[13.5px] font-semibold text-[#7A4B00] dark:bg-[#3A2E12] dark:text-[#FFD27A]">Both are off, so staff cannot write notes.</p>}
    </section>
  );
}
