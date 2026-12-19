import { useId } from 'react';

/**
 * The gold and green wave in the top corner of the dashboard. It works in light and dark mode.
 *
 * All its colours come from CSS variables set on the <svg>. Light mode uses soft cream-and-gold
 * washes. Dark mode uses the same shapes as a gentle glow (gold and bright green) on the dark page.
 * To change the look, change the variable values below; the drawing itself does not need to change.
 *
 * The bottom edge fades out softly (the mask-image class). To fade more or less, change 68% below:
 * a smaller number starts the fade higher up.
 *
 * Put it inside a `relative` box. It sits in the top right and does not catch taps.
 */
export default function HeaderWave({ size = 'phone' }: { size?: 'phone' | 'desktop' }) {
  const id = useId().replace(/:/g, '');
  const box = size === 'phone' ? 'h-[12em] w-[22em] max-w-[78%]' : 'h-[17rem] w-[34rem] max-w-[60%]';
  return (
    <>
      {/* A faint warm glow behind the corner, dark mode only. */}
      <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-12 hidden size-64 rounded-full bg-[#F2C14E]/[0.08] blur-3xl dark:block" />

      <svg
        aria-hidden="true"
        viewBox="0 0 330 200"
        preserveAspectRatio="xMaxYMin meet"
        className={`pointer-events-none absolute right-0 top-0 ${box} [mask-image:linear-gradient(to_bottom,black_68%,transparent)] [--wg1:#F2C14E] [--wg2:#F7E2A6] [--wga:0.8] [--wn:#1B5A35] [--wna:0.85] dark:[--wg1:#F2C14E] dark:[--wg2:#F2C14E] dark:[--wga:0.3] dark:[--wn:#2FA866] dark:[--wna:0.42]`}
      >
        <defs>
          <linearGradient id={`${id}g`} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--wg1)', stopOpacity: 'var(--wga)' }} />
            <stop offset="1" style={{ stopColor: 'var(--wg2)', stopOpacity: 0 }} />
          </linearGradient>
          <linearGradient id={`${id}n`} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--wn)', stopOpacity: 'var(--wna)' }} />
            <stop offset="1" style={{ stopColor: 'var(--wn)', stopOpacity: 0 }} />
          </linearGradient>
        </defs>

        {/* The two soft washes */}
        <path d="M330 14C270 24 238 82 176 126 138 152 92 176 40 200H330Z" fill={`url(#${id}g)`} />
        <path d="M330 70C296 84 276 120 232 152 206 170 180 186 154 200H330Z" fill={`url(#${id}n)`} />
      </svg>
    </>
  );
}