import BrandMark from './BrandMark';

/** Full-screen branded loader. It matches the one in index.html, so there is no flash between them. */
export default function AppLoader({ text = 'Opening BizBook…' }: { text?: string }) {
  return (
    <main
      role="status"
      aria-live="polite"
      className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#0F4A2C] to-[#0A3822] px-6 text-white"
    >
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/2 size-[26rem] -translate-x-1/2 rounded-full bg-[#2FA866]/20 blur-3xl" />

      <div className="relative grid size-28 place-items-center">
        <svg viewBox="0 0 100 100" aria-hidden="true" className="bb-spin absolute inset-0 size-full">
          <circle cx="50" cy="50" r="46" fill="none" stroke="#fff" strokeOpacity="0.14" strokeWidth="3" />
          <circle
            cx="50"
            cy="50"
            r="46"
            fill="none"
            stroke="#F5B73A"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="72 217"
          />
        </svg>
        <BrandMark className="bb-float size-16 drop-shadow-[0_10px_24px_rgba(0,0,0,0.35)]" />
      </div>

      <p className="relative mt-8 text-2xl font-extrabold tracking-tight">BizBook</p>
      <p className="relative mt-1 text-sm text-[#C4E3CF]">{text}</p>
    </main>
  );
}
