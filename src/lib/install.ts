interface InstallEvent extends Event {
  prompt: () => Promise<void>;
}

let saved: InstallEvent | null = null;
const listeners = new Set<() => void>();

// The browser offers installing once; keep the offer until the person taps the button.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  saved = e as InstallEvent;
  listeners.forEach((l) => l());
});
window.addEventListener('appinstalled', () => {
  saved = null;
  listeners.forEach((l) => l());
});

export const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
export const isIphone = () => /iphone|ipad/i.test(navigator.userAgent);
export const canInstall = () => saved !== null;
export const install = () => saved?.prompt();
export function watchInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
