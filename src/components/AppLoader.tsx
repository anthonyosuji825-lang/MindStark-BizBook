import BrandMark from './BrandMark';

/**
 * Full-screen loader. Calm and still: the logo, the name, one quiet line of text.
 * Nothing spins or bounces. It matches the one in index.html, so there is no flash between them.
 */
export default function AppLoader({ text = 'Opening BizBook…' }: { text?: string }) {
  return (
    <main
      role="status"
      aria-live="polite"
      className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#0F4A2C] to-[#0A3822] px-6 text-white"
    >
      <div aria-hidden="true" className="pointer-events-none absolute -top-28 left-1/2 size-[28rem] -translate-x-1/2 rounded-full bg-[#2FA866]/15 blur-3xl" />

      <div className="relative grid size-24 place-items-center rounded-[1.75rem] bg-white/[0.06] shadow-[0_24px_48px_-24px_rgba(0,0,0,0.6)] ring-1 ring-white/10">
        <BrandMark className="size-14" />
      </div>

      <p className="relative mt-7 text-[1.75rem] font-extrabold leading-none tracking-tight">BizBook</p>
      <p className="relative mt-2 text-[0.7rem] font-semibold uppercase tracking-[0.22em] text-[#C4E3CF]/70">by MindStark</p>

      <p className="absolute inset-x-0 bottom-[max(2.25rem,env(safe-area-inset-bottom))] text-center text-sm text-[#C4E3CF]/60">{text}</p>
    </main>
  );
}