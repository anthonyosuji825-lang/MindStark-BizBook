import { useId } from 'react';

/**
 * The gold and green wave behind the greeting on the dashboard. Light and dark mode both work.
 *
 * anchor="hero"  (phone dashboard, when the profit card is shown): the wave rises out of the top edge
 *                of the profit card, and the green carries on down the page edge past the card's right edge.
 *                Put it inside a `relative` box that also holds the card, and give the card `relative z-10`.
 * anchor="page"  (default): the wave sits in the top right corner of the nearest `relative` box and
 *                fades out at the bottom.
 * size="desktop" is the larger version for the desktop home.
 *
 * Colours come from the CSS variables on the <svg>: light mode uses solid gold and deep green, dark mode
 * uses the same shapes as a soft glow. Change the numbers there to tune it.
 */
export default function HeaderWave({ anchor = 'page', size = 'phone' }: { anchor?: 'page' | 'hero'; size?: 'phone' | 'desktop' }) {
  const id = useId().replace(/:/g, '');

  const place = anchor === 'hero'
    ? 'absolute -right-[1em] bottom-[calc(100%-1.6em)] h-[7.8em] w-[11em]'
    : size === 'desktop'
      ? 'absolute right-0 top-0 h-[18rem] w-[25.5rem] max-w-[60%] [mask-image:linear-gradient(to_bottom,black_60%,transparent)]'
      : 'absolute right-0 top-0 h-[7.8em] w-[11em] [mask-image:linear-gradient(to_bottom,black_60%,transparent)]';

  return (
    <>
      {/* A faint warm glow behind the corner, dark mode only. */}
      <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-12 hidden size-64 rounded-full bg-[#F2C14E]/[0.08] blur-3xl dark:block" />

      <svg
        aria-hidden="true"
        viewBox="0 0 340 240"
        preserveAspectRatio="xMaxYMax meet"
        className={`pointer-events-none ${place} [--g1:#F9E7AA] [--g2:#F0C860] [--g3:#E3A92F] [--ga:0.97] [--n1:#1F6139] [--n2:#0F4A2C] [--na:1] dark:[--g1:#F2C14E] dark:[--g2:#F2C14E] dark:[--g3:#F2C14E] dark:[--ga:0.3] dark:[--n1:#2FA866] dark:[--n2:#2FA866] dark:[--na:0.38]`}
      >
        <defs>
          <linearGradient id={`${id}g`} x1="0.9" y1="0" x2="0.2" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--g1)', stopOpacity: 'var(--ga)' }} />
            <stop offset="0.55" style={{ stopColor: 'var(--g2)', stopOpacity: 'var(--ga)' }} />
            <stop offset="1" style={{ stopColor: 'var(--g3)', stopOpacity: 'var(--ga)' }} />
          </linearGradient>
          <linearGradient id={`${id}n`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--n1)', stopOpacity: 'var(--na)' }} />
            <stop offset="1" style={{ stopColor: 'var(--n2)', stopOpacity: 'var(--na)' }} />
          </linearGradient>
        </defs>

        {/* The gold ridge, rising to the top right */}
        <path d="M0 196C60 192 118 170 170 128 222 86 282 46 340 22V240H0Z" fill={`url(#${id}g)`} />
        {/* The green swell in front of it */}
        <path d="M110 214C180 200 260 168 340 122V240H110Z" fill={`url(#${id}n)`} />
      </svg>

      {/* The green carries on down the right edge, past the profit card's edge (light: solid, dark: same soft glow as the wave) */}
      {anchor === 'hero' && (
        <span aria-hidden="true" className="pointer-events-none absolute -right-[1em] top-[1.5em] h-[5.4em] w-[3em] rounded-b-[1.6em] bg-[#0F4A2C] dark:bg-[#2FA866]/[0.38]" />
      )}
    </>
  );
}
