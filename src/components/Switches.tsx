import { PERMS } from '../lib/permissions';

export default function Switches({ value, onChange, canGive }: {
  value: Record<string, boolean>; onChange: (next: Record<string, boolean>) => void; canGive: (key: string) => boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      {PERMS.map(([key, label]) => (
        <button key={key} type="button" role="switch" aria-checked={!!value[key]} disabled={!canGive(key)}
          onClick={() => onChange({ ...value, [key]: !value[key] })}
          className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-[#D5DED3] bg-white px-3 text-left disabled:opacity-50">
          <span>{label}</span>
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${value[key] ? 'bg-[#DDF0E2] text-green-800' : 'bg-gray-100 text-gray-700'}`}>
            {value[key] ? 'On' : 'Off'}
          </span>
        </button>
      ))}
    </div>
  );
}
