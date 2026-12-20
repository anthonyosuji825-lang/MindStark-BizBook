import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { applyLook, watchSystemTheme } from './lib/prefs';
import App from './App';
import { startSync } from './db/sync';
import { registerServiceWorker } from './lib/appUpdate';

// Starts background syncing. It waits quietly until someone is signed in.
startSync();
applyLook();
watchSystemTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Lets the app open with no internet, and announces new versions. Only in the real build.
registerServiceWorker();
