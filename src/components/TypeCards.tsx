import { BUSINESS_TYPES, TYPE_ICONS, templateKey } from '../lib/businessTypes';

export default function TypeCards({ value, onChange }: { value: string; onChange: (type: string) => void }) {
  const selected = value ? templateKey(value) : '';
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2">What kind of business?</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {BUSINESS_TYPES.map((t) => (
          <button key={t.key} type="button" aria-pressed={selected === t.key} onClick={() => onChange(t.key)}
            className={`flex min-h-24 flex-col items-start justify-between gap-2 rounded-2xl border p-3 text-left ${
              selected === t.key ? 'border-[#14653A] bg-[#DDF0E2] font-semibold ring-1 ring-[#14653A]' : 'border-[#E3EAE1] bg-white'}`}>
            <span aria-hidden="true" className="text-2xl">{TYPE_ICONS[t.key]}</span>
            {t.label}
          </button>
        ))}
      </div>
      {selected === 'other' && (
        <input aria-label="Type of business" placeholder="Type your kind of business, e.g. Pharmacy" maxLength={40}
          value={value === 'other' ? '' : value} onChange={(e) => onChange(e.target.value || 'other')}
          className="rounded-xl border border-[#B9C6B8] bg-white p-3" />
      )}
    </fieldset>
  );
}
