import { useEffect, useState } from 'react';

// Text-style fields: the ones that bring up a phone's keyboard. Checkboxes, buttons and so on do not.
const TYPING =
  'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]):not([type=range]):not([type=color]),textarea,[contenteditable=""],[contenteditable="true"]';

const isField = (el: EventTarget | null) => el instanceof Element && el.matches(TYPING);

/** True while someone is typing in a text field, which is when a phone's keyboard is open. */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onIn = (e: FocusEvent) => { if (isField(e.target)) setOpen(true); };
    // Moving from one field to the next fires "out" then "in", so look at where focus ended up.
    const onOut = () => { setTimeout(() => setOpen(isField(document.activeElement)), 0); };
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, []);
  return open;
}
