/**
 * Registers the service worker and tells the app when a new version is waiting.
 * The new version never switches in by itself while someone is working: they tap Update.
 */
let waiting: ServiceWorker | null = null;
let applying = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const updateReady = () => waiting !== null;
export function watchUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Switches to the waiting version. The page reloads once it has taken over. */
export function applyUpdate(): void {
  if (!waiting) return;
  applying = true;
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

export function registerServiceWorker(): void {
  // Only in the real build, never in dev.
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (applying) window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        // A worker that finishes installing while another one is in charge is an update.
        // (On the very first visit nothing is in charge yet, so there is nothing to announce.)
        const watch = (worker: ServiceWorker | null) => {
          if (!worker) return;
          const check = () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              waiting = worker;
              emit();
            }
          };
          worker.addEventListener('statechange', check);
          check();
        };
        watch(reg.waiting);
        watch(reg.installing);
        reg.addEventListener('updatefound', () => watch(reg.installing));

        // Look for a new release when the app comes back to the screen, and every half hour.
        const look = () => { void reg.update().catch(() => undefined); };
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') look(); });
        window.setInterval(look, 30 * 60_000);
      })
      .catch((err) => console.error('Service worker failed', err));
  });
}
