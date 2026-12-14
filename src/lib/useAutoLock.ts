import { useEffect } from 'react';

/**
 * Calls onLock when the person has not touched the screen for `idleMs`,
 * or when the app was in the background for more than `awayMs`.
 */
export function useAutoLock(
  active: boolean,
  onLock: () => void,
  idleMs = 2 * 60_000,
  awayMs = 60_000,
): void {
  useEffect(() => {
    if (!active) return;

    let idleTimer = setTimeout(onLock, idleMs);
    let hiddenAt: number | null = null;

    const touch = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(onLock, idleMs);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt > awayMs) onLock();
      hiddenAt = null;
      touch();
    };

    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
    for (const e of events) window.addEventListener(e, touch, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearTimeout(idleTimer);
      for (const e of events) window.removeEventListener(e, touch);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active, onLock, idleMs, awayMs]);
}