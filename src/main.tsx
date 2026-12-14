import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { applyLook, watchSystemTheme } from './lib/prefs';
import App from './App';
import { startSync } from './db/sync';

// Starts background syncing. It waits quietly until someone is signed in.
startSync();
applyLook();
watchSystemTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Lets the app open with no internet after the first visit. Only in the real build, never in dev.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.error('Service worker failed', err));
  });
}