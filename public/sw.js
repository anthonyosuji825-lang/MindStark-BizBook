// BizBook service worker. It keeps the APP (not your records) available with no internet.
// Your records live in the phone's own database, so once the app can open, everything works.
//
// How it works:
//  - Each release has its own build id. The build step fills in BUILD below with every file
//    of that release, and the worker saves them all when it installs. So the app opens offline
//    right after the first visit, and a release is never half old and half new.
//  - A new release waits quietly. The app shows "A new version is ready" and switches over
//    only when the person taps Update, or the next time the app is opened fresh.
const BUILD = { id: 'dev', assets: [] }; // @build
const SHELL = `bizbook-shell-${BUILD.id}`;
const FONTS = 'bizbook-fonts-v1';
const PAGE = '/index.html';

self.addEventListener('install', (event) => {
  const urls = ['/', PAGE, ...BUILD.assets];
  // cache: 'reload' skips the browser's own copy, so we save exactly this release.
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(urls.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('bizbook-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function openApp(request) {
  // The saved page opens at once, even on a slow or half-working connection.
  const saved = await caches.match(PAGE, { cacheName: SHELL, ignoreVary: true });
  return saved || fetch(request);
}

async function fromRelease(request) {
  const saved = await caches.match(request, { cacheName: SHELL, ignoreVary: true });
  if (saved) return saved;
  const response = await fetch(request);
  // Code that loads on demand (the PDF export, say) is kept the first time it is used.
  if (response.ok && new URL(request.url).pathname.startsWith('/assets/')) {
    const copy = response.clone();
    caches.open(SHELL).then((cache) => cache.put(request, copy));
  }
  return response;
}

async function fonts(request) {
  const cache = await caches.open(FONTS);
  const saved = await cache.match(request);
  const fresh = fetch(request)
    .then((response) => {
      if (response.ok || response.type === 'opaque') cache.put(request, response.clone());
      return response;
    })
    .catch(() => saved);
  return saved || fresh;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    event.respondWith(request.mode === 'navigate' ? openApp(request) : fromRelease(request));
    return;
  }
  // The app's font, so the text looks the same offline. Supabase and everything else is never touched.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(fonts(request));
  }
});

// Alerts. They arrive from the server even when the app is closed; tapping one opens the screen it is about.
// How each kind looks: a banner picture (Android shows it when the alert is expanded), a button, and a vibration.
// The phone decides the layout and colours, so this is as far as the look can be changed from here.
const ALERT_LOOK = {
  schedule: { image: '/alerts/schedule.png', action: 'Open schedule', vibrate: [120, 60, 120] },
  notes: { image: '/alerts/notes.png', action: 'Read note', vibrate: [100] },
  replies: { image: '/alerts/replies.png', action: 'Read reply', vibrate: [100] },
  cancelled: { image: '/alerts/cancelled.png', action: 'See why', vibrate: [250, 80, 250] },
  daily: { image: '/alerts/daily.png', action: 'See summary', vibrate: [100] },
  quietdebts: { image: '/alerts/quietdebts.png', action: 'See who owes', vibrate: [200, 80, 200] },
  supplier: { image: '/alerts/supplier.png', action: 'See who you owe', vibrate: [200, 80, 200] },
  stockcount: { image: '/alerts/stockcount.png', action: 'See the count', vibrate: [200, 80, 200] },
  cash: { image: '/alerts/cash.png', action: 'See the count', vibrate: [200, 80, 200] },
  roster: { image: '/alerts/roster.png', action: 'See my shifts', vibrate: [120, 60, 120] },
  policy: { image: '/alerts/policy.png', action: 'Review the rule', vibrate: [200, 80, 200] },
  rules: { image: '/alerts/rules.png', action: 'Read the rules', vibrate: [120, 60, 120] },
  attendance: { image: '/alerts/attendance.png', action: 'See who is in', vibrate: [120, 60, 120] },
  occurrences: { image: '/alerts/occurrences.png', action: 'See what happened', vibrate: [200, 80, 200] },
  lowstock: { image: '/alerts/lowstock.png', action: 'Restock', vibrate: [100, 60, 100] },
};

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* plain text or nothing */ }
  const look = ALERT_LOOK[data.kind] || {};
  event.waitUntil(
    self.registration.showNotification(data.title || 'BizBook', {
      body: data.body || '',
      tag: data.tag,            // the same tag replaces an alert the app already showed, so it is never doubled
      icon: '/icon-192.png',
      badge: '/badge-96.png',   // the small white shape in the status bar
      image: look.image,
      vibrate: look.vibrate,
      renotify: !!data.tag,     // a newer alert with the same tag still makes a sound (this needs a tag, or the browser throws)
      timestamp: Date.now(),
      actions: look.action ? [{ action: 'open', title: look.action }] : [],
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => 'focus' in w);
      if (open) return open.navigate(url).then((w) => (w || open).focus()).catch(() => open.focus());
      return self.clients.openWindow(url);
    }),
  );
});
