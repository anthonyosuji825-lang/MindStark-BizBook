import { useEffect, useState } from 'react';
import Icon from './Icon';
import { CARD, GHOST, MUTED, PRIMARY } from '../lib/ledgerStyle';
import { disablePush, enablePush, pushState, type PushState } from '../lib/push';

/** Turn alerts on or off for this phone, and say plainly what state they are in. */
export default function AlertsCard({ compact = false }: { compact?: boolean }) {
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
  // Once alerts work there is nothing to do, so a screen that only wants to reassure shows a single quiet line.
  if (compact && on) {
    return (
      <p className={`flex items-center gap-2 px-1 text-[13px] font-semibold ${MUTED}`}>
        <span className="text-[#14653A] dark:text-[#8FD6AC]"><Icon name="bell" size={16} /></span>
        {state === 'on' ? 'Reminders reach this phone, even when the app is closed.' : 'Reminders show while BizBook is open.'}
      </p>
    );
  }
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
