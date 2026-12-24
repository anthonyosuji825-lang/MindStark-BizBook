import { supabase } from './supabase';

/** The kinds of alert a person can switch on or off. Anything not saved yet counts as on. */
export type AlertKind = 'schedule' | 'notes' | 'replies' | 'cancelled';
export type AlertPrefs = Record<AlertKind, boolean>;

export const ALL_ON: AlertPrefs = { schedule: true, notes: true, replies: true, cancelled: true };

export async function loadAlertPrefs(): Promise<AlertPrefs> {
  const { data, error } = await supabase.from('alert_prefs').select('schedule,notes,replies,cancelled').maybeSingle();
  if (error) throw error;
  return { ...ALL_ON, ...(data ?? {}) };
}

export async function saveAlertPref(kind: AlertKind, on: boolean): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error('Sign in again to change your alerts.');
  const { error } = await supabase.from('alert_prefs').upsert({ user_id: userId, [kind]: on, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw error;
}

/** Which switches a person sees. Everyone gets schedule reminders; the rest depend on the role. */
export function alertKindsFor(role: string): AlertKind[] {
  if (role === 'owner') return ['schedule', 'notes', 'cancelled'];
  if (role === 'manager') return ['schedule', 'notes', 'replies'];
  return ['schedule', 'replies'];
}

export const ALERT_COPY: Record<AlertKind, { title: string; sub: string }> = {
  schedule: { title: 'Schedule reminders', sub: 'Meetings, deliveries and payments you set a reminder for.' },
  notes: { title: 'New notes', sub: 'When staff send a note addressed to you.' },
  replies: { title: 'Replies to my notes', sub: 'When someone replies to a note you wrote, or marks it done.' },
  cancelled: { title: 'Cancelled sales', sub: 'When a sale is cancelled, with the reason.' },
};
