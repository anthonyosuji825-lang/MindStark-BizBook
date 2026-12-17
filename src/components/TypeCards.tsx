import { BUSINESS_TYPES, TYPE_ICONS, templateKey } from '../lib/businessTypes';
import Icon from './Icon';

export default function TypeCards({ value, onChange }: { value: string; onChange: (type: string) => void }) {
  const selected = value ? templateKey(value) : '';
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[13px] font-semibold text-[#6A6F62] dark:text-[#9FAEA4]">What kind of business?</legend>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {BUSINESS_TYPES.map((t) => {
          const on = selected === t.key;
          return (
            <button key={t.key} type="button" aria-pressed={on} onClick={() => onChange(t.key)}
              className={`relative flex min-h-[88px] flex-col items-start justify-between gap-2 rounded-[16px] border p-3 text-left text-[15px] transition active:scale-[0.98] ${
                on
                  ? 'border-[#14653A] bg-[#14653A]/10 font-bold shadow-[0_8px_16px_-10px_rgba(20,101,58,0.6)] dark:border-[#8FD6AC] dark:bg-[#8FD6AC]/12'
                  : 'border-[#E4DFCF] bg-[#FFFDF8] font-semibold shadow-[0_1px_2px_rgba(29,42,34,0.05)] dark:border-[#2A3A30] dark:bg-[#18221C]'}`}>
              <span aria-hidden="true" className="text-2xl leading-none">{TYPE_ICONS[t.key]}</span>
              <span className="leading-tight">{t.label}</span>
              {on && (
                <span aria-hidden="true" className="absolute right-2.5 top-2.5 flex size-5 items-center justify-center rounded-full bg-[#14653A] text-white dark:bg-[#8FD6AC] dark:text-[#101712]">
                  <Icon name="check" size={13} />
                </span>
              )}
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
