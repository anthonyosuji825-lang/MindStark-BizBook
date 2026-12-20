import type { Session } from '@supabase/supabase-js';

/**
 * The sign-in the phone already holds. Supabase hides it when the access token has expired and it
 * cannot refresh it because there is no internet, which would throw a shop owner out of their own
 * books. Records are on the phone, so the app opens on the stored sign-in and quietly renews it
 * once the network is back. If the sign-in was really cancelled, Supabase has already removed it
 * from storage, so this finds nothing and the sign-in page shows as normal.
 */
export function storedSession(): Session | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !/^sb-.+-auth-token$/.test(key)) continue;
      const parsed = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<Session> | null;
      if (parsed?.user?.id && parsed.refresh_token) return parsed as Session;
    }
  } catch {
    // Storage blocked or damaged: treat as signed out.
  }
  return null;
}
