import { useEffect, useState } from 'react';

const QUERY = '(min-width: 1024px)';

/** True on a laptop-sized screen (Tailwind's lg). Lets the home screen load only the layout being shown. */
export function useIsDesktop(): boolean {
  const [match, setMatch] = useState(() => window.matchMedia(QUERY).matches);
  useEffect(() => {
    const m = window.matchMedia(QUERY);
    const on = () => setMatch(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return match;
}
