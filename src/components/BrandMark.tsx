import { useId } from 'react';

/** The BizBook app mark: an open book with a rising profit line. */
export default function BrandMark({ className = 'size-12' }: { className?: string }) {
  const gid = `bm${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={`${className} shrink-0`}>
      <defs>
        <linearGradient id={gid} x1="6" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2FA866" />
          <stop offset="1" stopColor="#0F4A2C" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill={`url(#${gid})`} />
      <path
        d="M10.5 14.5c4-1.4 8.6-.9 13.5 2.2 4.9-3.1 9.5-3.6 13.5-2.2v19.2c-4-1.4-8.6-.9-13.5 2.2-4.9-3.1-9.5-3.6-13.5-2.2z"
        fill="#fff"
        fillOpacity="0.96"
      />
      <path d="M24 16.7v19.2" stroke="#0F4A2C" strokeOpacity="0.18" strokeWidth="1.5" />
      <path
        d="M14.5 29.5l5.5-5.5 4 3.5 8.5-8.5"
        fill="none"
        stroke="#14653A"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32.5" cy="19" r="2.6" fill="#F5B73A" />
    </svg>
  );
}
