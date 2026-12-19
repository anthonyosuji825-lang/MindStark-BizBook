import { PERMS } from '../lib/permissions';

/** One row per permission with a real on/off toggle. */
export default function Switches({ value, onChange, canGive }: {
  value: Record<string, boolean>; onChange: (next: Record<string, boolean>) => void; canGive: (key: string) => boolean;
}) {
  return (
    <div className="overflow-hidden rounded-[16px] border border-[#E4DFCF] dark:border-[#2A3A30]">
      {PERMS.map(([key, label]) => {
        const on = !!value[key];
        return (
          <button key={key} type="button" role="switch" aria-checked={on} disabled={!canGive(key)}
            onClick={() => onChange({ ...value, [key]: !on })}
            className="flex min-h-12 w-full items-center justify-between gap-3 border-t border-[#E4DFCF] bg-[#FFFDF8] px-3.5 text-left first:border-t-0 disabled:opacity-45 dark:border-[#2A3A30] dark:bg-[#18221C]">
            <span className="text-[15px] font-semibold">{label}</span>
            <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-[#14653A] dark:bg-[#3F9B66]' : 'bg-[#1D2A22]/20 dark:bg-white/20'}`}>
              <span className={`absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.3)] transition-transform ${on ? 'translate-x-5' : ''}`} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
