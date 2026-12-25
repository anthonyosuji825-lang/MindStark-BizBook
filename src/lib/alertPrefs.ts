import { supabase } from './supabase';

/** The kinds of alert a person can switch on or off. Anything not saved yet counts as on. */
export type AlertKind = 'schedule' | 'notes' | 'replies' | 'cancelled' | 'daily' | 'lowstock' | 'occurrences' | 'attendance';
export type AlertPrefs = Record<AlertKind, boolean>;

export const ALL_ON: AlertPrefs = { schedule: true, notes: true, replies: true, cancelled: true, daily: true, lowstock: true, occurrences: true, attendance: true };

export async function loadAlertPrefs(): Promise<AlertPrefs> {
  const { data, error } = await supabase.from('alert_prefs').select('schedule,notes,replies,cancelled,daily,lowstock,occurrences,attendance').maybeSingle();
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

/** Which switches a person sees. Low-stock alerts go only to people who may restock. */
export function alertKindsFor(role: string, canStock: boolean): AlertKind[] {
  const kinds: AlertKind[] = role === 'owner' ? ['schedule', 'notes', 'cancelled', 'daily', 'occurrences', 'attendance'] : role === 'manager' ? ['schedule', 'notes', 'replies', 'occurrences'] : ['schedule', 'replies'];
  return role === 'owner' || canStock ? [...kinds, 'lowstock'] : kinds;
}

export const ALERT_COPY: Record<AlertKind, { title: string; sub: string }> = {
  schedule: { title: 'Schedule reminders', sub: 'Meetings, deliveries and payments you set a reminder for.' },
  notes: { title: 'New notes', sub: 'When staff send a note addressed to you.' },
  replies: { title: 'Replies to my notes', sub: 'When someone replies to a note you wrote, or marks it done.' },
  cancelled: { title: 'Cancelled sales', sub: 'When a sale is cancelled, with the reason.' },
  daily: { title: 'End of day', sub: 'At 8pm, how much you sold today.' },
  attendance: { title: 'Shop opened', sub: 'When the first person clocks in for the day.' },
  occurrences: { title: 'New occurrences', sub: 'When someone logs a power cut, a fault or another incident.' },
  lowstock: { title: 'Low stock', sub: 'In the morning, when an item reaches its reorder level.' },
};
