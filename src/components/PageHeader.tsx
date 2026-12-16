import type { ReactNode } from 'react';
import Icon from './Icon';

/** The top of every inner screen: a back button, the title, and one optional action. */
export default function PageHeader({ title, onBack, action }: { title: string; onBack?: () => void; action?: ReactNode }) {
  return (
    <header className="flex items-center gap-3">
      {onBack && (
        <button type="button" onClick={onBack} aria-label="Back"
          className="flex size-11 shrink-0 items-center justify-center rounded-[14px] border border-[#E3EAE1] bg-white">
          <Icon name="back" />
        </button>
      )}
      <h1 className="min-w-0 flex-1 truncate text-[22px] font-extrabold lg:text-[28px]">{title}</h1>
      {action}
    </header>
  );
}
