import { BUSINESS_TYPES, templateKey } from '../lib/businessTypes';
import TypeIcon from './TypeIcon';
import Icon from './Icon';

export default function TypeCards({ value, onChange }: { value: string; onChange: (type: string) => void }) {
  const selected = value ? templateKey(value) : '';
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[13px] font-semibold text-[#6A6F62] dark:text-[#9FAEA4]">What kind of business?</legend>
      <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
        {BUSINESS_TYPES.map((t) => {
          const on = selected === t.key;
          return (
            <button key={t.key} type="button" aria-pressed={on} onClick={() => onChange(t.key)}
              className={`flex min-h-14 items-center gap-3 rounded-[14px] border px-3 py-2.5 text-left text-[14.5px] leading-tight transition active:scale-[0.98] ${
                on
                  ? 'border-[#14653A] bg-[#14653A]/[0.07] font-bold dark:border-[#8FD6AC] dark:bg-[#8FD6AC]/10'
                  : 'border-[#E4DFCF] bg-[#FFFDF8] font-semibold dark:border-[#2A3A30] dark:bg-[#18221C]'}`}>
              <span className={`flex size-9 shrink-0 items-center justify-center rounded-[10px] ${
                on ? 'bg-[#14653A] text-white dark:bg-[#8FD6AC] dark:text-[#101712]' : 'bg-[#1D2A22]/[0.06] text-[#3B4A40] dark:bg-white/10 dark:text-[#C9D6CD]'}`}>
                <TypeIcon type={t.key} size={19} />
              </span>
              <span className="min-w-0 flex-1">{t.label}</span>
              {on && <span aria-hidden="true" className="shrink-0 text-[#14653A] dark:text-[#8FD6AC]"><Icon name="check" size={18} /></span>}
            </button>
          );
        })}
      </div>
      {selected === 'other' && (
        <input aria-label="Type of business" placeholder="Type your kind of business, e.g. Pharmacy" maxLength={40}
          value={value === 'other' ? '' : value} onChange={(e) => onChange(e.target.value || 'other')}
          className="h-12 rounded-[14px] border border-[#B9C6B8] bg-white px-3.5 text-black outline-none focus:border-[#14653A] focus:ring-4 focus:ring-[#14653A]/15" />
      )}
    </fieldset>
  );
}
