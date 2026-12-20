import { useEffect } from 'react';
import type { LegalDoc } from '../lib/legal';

/** A scrollable sheet for the terms or privacy policy. Opens from Help and from the sign-in page. */
export default function LegalSheet({ doc, onClose }: { doc: LegalDoc; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={doc.title} onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 lg:items-center lg:p-6">
      <div onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] border border-[#E4DFCF] bg-[#FFFDF8] text-[#1D2A22] shadow-[0_-20px_50px_-20px_rgba(0,0,0,0.5)] dark:border-[#2A3A30] dark:bg-[#18221C] dark:text-[#E6EFE9] lg:rounded-[28px]">
        <div className="flex items-center gap-3 border-b border-[#E4DFCF] px-5 py-4 dark:border-[#2A3A30]">
          <h2 className="min-w-0 flex-1 text-xl font-extrabold tracking-tight">{doc.title}</h2>
          <button type="button" onClick={onClose} aria-label="Close"
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#1D2A22]/[0.06] dark:bg-white/10">
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <div className="flex flex-col gap-5 overflow-y-auto px-5 pb-8 pt-4 text-[15px] leading-relaxed">
          <p className="text-[#6A6F62] dark:text-[#9FAEA4]">{doc.intro}</p>
          {doc.sections.map((s) => (
            <section key={s.h} className="flex flex-col gap-2">
              <h3 className="font-extrabold">{s.h}</h3>
              {s.p.map((t) => <p key={t}>{t}</p>)}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
