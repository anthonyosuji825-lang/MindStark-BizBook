import Icon, { type IconName } from './Icon';
import { useState } from 'react';

/** A button that opens a searchable panel of choices. */
export default function Picker({ label, placeholder, value, options, onPick, row, icon = 'user' }: {
  row?: boolean; icon?: IconName; label: string; placeholder: string; value: string;
  options: { id: string; name: string }[]; onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const chosen = options.find((o) => o.id === value);
  const found = options.filter((o) => o.name.toLowerCase().includes(search.trim().toLowerCase()));
  const close = () => { setOpen(false); setSearch(''); };
  const optionCls = 'min-h-12 shrink-0 rounded-xl border px-3 text-left';

  return (
    <div className="flex flex-col gap-1">
      <span className={row ? 'sr-only' : ''}>{label}</span>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}
        className={row
          ? 'flex min-h-[52px] items-center gap-3 rounded-[18px] border border-[#E3EAE1] bg-white px-3.5 text-left'
          : 'flex min-h-12 items-center justify-between rounded-2xl border border-[#B9C6B8] bg-white px-3 text-left text-lg'}>
        {row && <span className="text-[#5B6B60]"><Icon name={icon} /></span>}
        <span className={`flex-1 ${row && !chosen ? 'text-[#5B6B60]' : ''}`}>{chosen?.name ?? placeholder}</span>
        <span aria-hidden="true" className="text-[#5B6B60]">›</span>
      </button>

      {open && (
        <div role="dialog" aria-modal="true" aria-label={label} onClick={close}
          onKeyDown={(e) => e.key === 'Escape' && close()}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 lg:items-center">
          <div onClick={(e) => e.stopPropagation()}
            className="flex max-h-[75vh] w-full max-w-sm flex-col gap-2 rounded-t-3xl bg-white p-4 lg:rounded-3xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{label}</h2>
              <button type="button" onClick={close} className="min-h-11 px-2 underline">Close</button>
            </div>
            <input autoFocus aria-label="Search" placeholder="Search" value={search}
              onChange={(e) => setSearch(e.target.value)} className="rounded-xl border border-[#B9C6B8] bg-white p-3" />
            <div className="flex flex-col gap-2 overflow-y-auto">
              {value && (
                <button type="button" onClick={() => { onPick(''); close(); }} className={`${optionCls} border-[#E3EAE1]`}>
                  Clear choice
                </button>
              )}
              {found.map((o) => (
                <button key={o.id} type="button" onClick={() => { onPick(o.id); close(); }}
                  className={`${optionCls} ${o.id === value ? 'border-[#14653A] bg-[#DDF0E2] font-semibold' : 'border-[#E3EAE1]'}`}>
                  {o.name}
                </button>
              ))}
              {found.length === 0 && <p className="p-3 text-gray-600">Nothing found.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
