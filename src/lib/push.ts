import { supabase } from './supabase';

/**
 * Phone alerts. Two layers:
 *  - Alerts while the app is open need only the person's permission.
 *  - Alerts when the app is closed also need VITE_VAPID_PUBLIC_KEY and the sender in supabase/functions.
 */
export type PushState =
  | 'unsupported'   // this browser cannot show alerts
  | 'install'       // iPhone: the app must be added to the Home Screen first
  | 'blocked'       // the person said no in the browser settings
  | 'off'           // not turned on
  | 'local'         // on, but only while the app is open (the sender is not set up)
  | 'on';           // on, including when the app is closed

const KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

const isIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const installed = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const canNotify = () => 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const raw = atob((base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

export async function pushState(): Promise<PushState> {
  if (!canNotify()) return isIphone() && !installed() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  if (!KEY) return 'local';
  const sub = await (await registration())?.pushManager.getSubscription();
  return sub ? 'on' : 'off';
}

async function save(sub: PushSubscription) {
  const json = sub.toJSON();
  const { error } = await supabase.from('push_subscriptions').upsert(
    { endpoint: sub.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth, last_seen_at: new Date().toISOString() },
    { onConflict: 'endpoint' },
  );
  if (error) throw error;
}

export async function enablePush(): Promise<PushState> {
  if (!canNotify()) throw new Error('This phone or browser cannot show alerts.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Alerts are blocked. Allow notifications for BizBook in your browser settings, then try again.');
  if (!KEY) return 'local';
  const reg = await registration();
  if (!reg) throw new Error('Alerts when the app is closed work in the installed app, not in test mode.');
  let sub = await reg.pushManager.getSubscription();
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(KEY) });
  try {
    await save(sub);
  } catch {
    // This phone was last used by someone else. Start a fresh subscription for this person.
    await sub.unsubscribe();
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(KEY) });
    await save(sub).catch(() => { throw new Error('Could not turn on alerts. Check your connection and try again.'); });
  }
  return 'on';
}

export async function disablePush(): Promise<void> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return;
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

/** An alert while the app is open. The same tag as the server's alert, so the phone shows only one. */
export async function showLocal(title: string, body: string, tag: string): Promise<void> {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const reg = await registration();
  // image, vibrate and actions work on Android Chrome but are missing from TypeScript's built-in type.
  const options: NotificationOptions & { image?: string; vibrate?: number[]; actions?: { action: string; title: string }[] } = {
    body, tag, icon: '/icon-192.png', badge: '/badge-96.png', image: '/alerts/schedule.png', vibrate: [120, 60, 120],
    actions: [{ action: 'open', title: 'Open schedule' }], data: { url: '/?go=schedule' },
  };
  await reg?.showNotification(title, options);
}
