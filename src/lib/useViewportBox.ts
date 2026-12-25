import { useEffect, useState } from 'react';

/**
 * The part of the screen a phone's keyboard leaves free. Chrome on Android lets the keyboard cover the page,
 * so a sheet fixed to the bottom needs to lift itself above it.
 */
export function useViewportBox(): { height: number; bottom: number } {
  const read = () => {
    const v = window.visualViewport;
    return v ? { height: v.height, bottom: Math.max(0, window.innerHeight - v.height - v.offsetTop) } : { height: window.innerHeight, bottom: 0 };
  };
  const [box, setBox] = useState(read);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const update = () => setBox(read());
    v.addEventListener('resize', update);
    v.addEventListener('scroll', update);
    return () => { v.removeEventListener('resize', update); v.removeEventListener('scroll', update); };
  }, []);
  return box;
}
