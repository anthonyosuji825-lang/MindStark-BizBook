import type { ReactNode } from 'react';
import Icon from './Icon';

/** The top of every inner screen: a back button, the title, and one optional action. */
export default function PageHeader({ title, onBack, action }: { title: string; onBack?: () => void; action?: ReactNode }) {
  return (
    <header className="flex items-center gap-3">
      {onBack && (
        <button type="button" onClick={onBack} aria-label="Back"
          className="flex size-11 shrink-0 items-center justify-center rounded-[14px] border border-[#E4DFCF] bg-[#FFFDF8] shadow-[0_1px_2px_rgba(29,42,34,0.06)] transition active:scale-95 dark:border-[#2A3A30] dark:bg-[#18221C]">
          <Icon name="back" />
        </button>
      )}
      <h1 className="min-w-0 flex-1 truncate text-[22px] font-extrabold lg:text-[28px]">{title}</h1>
      {action}
    </header>
  );
}
