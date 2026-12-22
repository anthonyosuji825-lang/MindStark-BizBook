import { useId } from 'react';

/**
 * The gold and green wave behind the greeting on the dashboard. Light and dark mode both work.
 *
 * It is built from four soft layers, back to front: a pale cream-gold ribbon along the top, a richer gold band under it,
 * a deeper amber band, and the dark green hill in front. In dark mode the same shapes become a gentle glow.
 *
 * anchor="hero"  (phone dashboard, when the profit card is shown): the wave rises out of the top edge of the
 *                profit card, and the green hill carries on down the page edge past the card's right side.
 *                Put it inside a `relative` box that also holds the card, and give the card `relative z-10`.
 * anchor="page"  (default): the wave sits in the top right corner of the nearest `relative` box and fades out
 *                at the bottom.
 * size="desktop" is the larger version for the desktop home.
 *
 * All colours come from the CSS variables on the <svg>. Change the numbers there to tune it.
 */
export default function HeaderWave({ anchor = 'page', size = 'phone' }: { anchor?: 'page' | 'hero'; size?: 'phone' | 'desktop' }) {
  const id = useId().replace(/:/g, '');

  const place = anchor === 'hero'
    ? 'absolute -right-[1em] bottom-[calc(100%-1.6em)] h-[8.4em] w-[12em]'
    : size === 'desktop'
      ? 'absolute right-0 top-0 h-[18rem] w-[25.7rem] max-w-[60%] [mask-image:linear-gradient(to_bottom,black_60%,transparent)]'
      : 'absolute right-0 top-0 h-[8.4em] w-[12em] [mask-image:linear-gradient(to_bottom,black_60%,transparent)]';

  const vars =
    '[--a1:#FBEFC4] [--a2:#F3D88B] [--aa:0.95] ' +
    '[--b1:#F3D27A] [--b2:#ECBE55] [--b3:#E0A52B] [--ba:0.97] ' +
    '[--c1:#E8B94E] [--c2:#CF9420] [--ca:0.85] ' +
    '[--n1:#1E5C38] [--n2:#0F4A2C] [--na:1] ' +
    'dark:[--a1:#F2C14E] dark:[--a2:#F2C14E] dark:[--aa:0.17] ' +
    'dark:[--b1:#F2C14E] dark:[--b2:#F2C14E] dark:[--b3:#F2C14E] dark:[--ba:0.26] ' +
    'dark:[--c1:#F2C14E] dark:[--c2:#F2C14E] dark:[--ca:0.2] ' +
    'dark:[--n1:#2FA866] dark:[--n2:#2FA866] dark:[--na:0.38]';

  return (
    <>
      {/* A faint warm glow behind the corner, dark mode only. */}
      <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-12 hidden size-64 rounded-full bg-[#F2C14E]/[0.08] blur-3xl dark:block" />

      <svg
        aria-hidden="true"
        viewBox="0 0 360 252"
        preserveAspectRatio="xMaxYMax meet"
        className={`pointer-events-none ${place} ${vars}`}
      >
        <defs>
          <linearGradient id={`${id}a`} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--a1)', stopOpacity: 'var(--aa)' }} />
            <stop offset="1" style={{ stopColor: 'var(--a2)', stopOpacity: 'var(--aa)' }} />
          </linearGradient>
          <linearGradient id={`${id}b`} x1="0.9" y1="0" x2="0.2" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--b1)', stopOpacity: 'var(--ba)' }} />
            <stop offset="0.5" style={{ stopColor: 'var(--b2)', stopOpacity: 'var(--ba)' }} />
            <stop offset="1" style={{ stopColor: 'var(--b3)', stopOpacity: 'var(--ba)' }} />
          </linearGradient>
          <linearGradient id={`${id}c`} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--c1)', stopOpacity: 'var(--ca)' }} />
            <stop offset="1" style={{ stopColor: 'var(--c2)', stopOpacity: 'var(--ca)' }} />
          </linearGradient>
          <linearGradient id={`${id}n`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--n1)', stopOpacity: 'var(--na)' }} />
            <stop offset="1" style={{ stopColor: 'var(--n2)', stopOpacity: 'var(--na)' }} />
          </linearGradient>
        </defs>

        {/* 1. The pale cream-gold ribbon: the top edge of the whole wave, sweeping up to the top right */}
        <path d="M50 206C90 190 150 128 190 100 240 64 300 32 360 14V252H50Z" fill={`url(#${id}a)`} />
        {/* 2. The rich gold band under it */}
        <path d="M70 207C110 192 170 148 215 122 255 98 305 72 360 58V252H70Z" fill={`url(#${id}b)`} />
        {/* 3. A deeper amber band just above the green */}
        <path d="M80 208C125 190 175 160 215 140 255 120 295 108 325 105 345 104 354 106 360 109V252H80Z" fill={`url(#${id}c)`} />
        {/* 4. The dark green hill in front */}
        <path d="M86 208C125 192 170 170 210 152 250 134 290 124 325 121 345 120 354 122 360 125V252H86Z" fill={`url(#${id}n)`} />
      </svg>

      {/* The green hill carries on down the right edge, past the profit card's right side */}
      {anchor === 'hero' && (
        <span aria-hidden="true" className="pointer-events-none absolute -right-[1em] bottom-[0.1em] top-[1.58em] w-[3em] rounded-b-[1.9em] bg-[#0F4A2C] dark:bg-[#2FA866]/[0.38]" />
      )}
    </>
  );
}