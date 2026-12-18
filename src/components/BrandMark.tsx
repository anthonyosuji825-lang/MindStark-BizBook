import { useId } from 'react';

/**
 * The BizBook logo: rising gold bars with a growth arrow.
 * This is the one logo used inside the app (sign-in, loader, dashboard).
 * The white open book on green stays as the installed-app icon (public/icon-192.png, icon-512.png).
 * It has no background, so it works on cream, white and dark green alike.
 */
export default function BrandMark({ className = 'size-12' }: { className?: string }) {
  const gid = `bm${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={`${className} shrink-0`}>
      <defs>
        <linearGradient id={gid} x1="4" y1="52" x2="58" y2="2" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#D8921A" />
          <stop offset="1" stopColor="#F6CB4F" />
        </linearGradient>
      </defs>
      <g transform="translate(0 4)">
        <rect x="4" y="35" width="11" height="17" rx="2.5" fill={`url(#${gid})`} />
        <rect x="20" y="27" width="11" height="25" rx="2.5" fill={`url(#${gid})`} />
        <rect x="36" y="19" width="11" height="33" rx="2.5" fill={`url(#${gid})`} />
        <path d="M3 31 21 17l8 6L53 5" fill="none" stroke={`url(#${gid})`} strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M42 4.5h11.5V16" fill="none" stroke={`url(#${gid})`} strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}