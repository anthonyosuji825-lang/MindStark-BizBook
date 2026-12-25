import { useEffect, type ReactNode } from 'react';
import Icon from './Icon';
import { useViewportBox } from '../lib/useViewportBox';

/**
 * A form that slides up from the bottom on a phone and sits in the middle on a computer.
 * It keeps its own scroll, stays above the keyboard, and keeps the page behind it still.
 */
export default function FormSheet({ title, onClose, footer, children }: { title: string; onClose: () => void; footer?: ReactNode; children: ReactNode }) {
  const box = useViewportBox();
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', onKey); };
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={onClose}
      style={{ paddingBottom: box.bottom }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0E1A12]/55 backdrop-blur-[2px] lg:items-center lg:p-6">
      <div onClick={(e) => e.stopPropagation()} style={{ maxHeight: Math.max(320, box.height - 12) }}
        className="flex w-full max-w-md flex-col overflow-hidden rounded-t-[28px] border border-[#E4DFCF] bg-[#FFFDF8] shadow-[0_-24px_48px_-20px_rgba(0,0,0,0.5)] dark:border-[#2A3A30] dark:bg-[#18221C] lg:rounded-[28px]">
        <div aria-hidden="true" className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-[#D8D2BF] dark:bg-[#33453A] lg:hidden" />
        <header className="flex shrink-0 items-center justify-between gap-3 px-5 pb-2 pt-3">
          <h2 className="text-[19px] font-extrabold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-full bg-[#1D2A22]/[0.06] active:scale-95 dark:bg-white/10"><Icon name="close" size={20} /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        {footer && <footer className="shrink-0 border-t border-[#E4DFCF] bg-[#FFFDF8] px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 dark:border-[#2A3A30] dark:bg-[#18221C]">{footer}</footer>}
      </div>
    </div>
  );
}
