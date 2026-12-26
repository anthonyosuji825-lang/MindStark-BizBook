import { supabase } from './supabase';

/** The kinds of alert a person can switch on or off. Anything not saved yet counts as on. */
export type AlertKind = 'schedule' | 'notes' | 'replies' | 'cancelled' | 'daily' | 'lowstock' | 'occurrences' | 'attendance' | 'policy' | 'rules' | 'roster' | 'cash' | 'stockcount' | 'supplier' | 'quietdebts' | 'pickups';
export type AlertPrefs = Record<AlertKind, boolean>;

export const ALL_ON: AlertPrefs = { schedule: true, notes: true, replies: true, cancelled: true, daily: true, lowstock: true, occurrences: true, attendance: true, policy: true, rules: true, roster: true, cash: true, stockcount: true, supplier: true, quietdebts: true, pickups: true };

export async function loadAlertPrefs(): Promise<AlertPrefs> {
  const { data, error } = await supabase.from('alert_prefs').select('schedule,notes,replies,cancelled,daily,lowstock,occurrences,attendance,policy,rules,roster,cash,stockcount,supplier,quietdebts,pickups').maybeSingle();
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
export function alertKindsFor(role: string, canStock: boolean, canPolicy = false, takesJobs = false): AlertKind[] {
  const kinds: AlertKind[] = role === 'owner' ? ['schedule', 'notes', 'cancelled', 'daily', 'occurrences', 'attendance', 'policy', 'roster', 'cash', 'stockcount', 'supplier', 'quietdebts']
    : role === 'manager' ? ['schedule', 'notes', 'replies', 'occurrences', ...(canPolicy ? ['policy' as const] : []), 'rules', 'roster', 'stockcount', 'supplier'] : ['schedule', 'replies', 'rules', 'roster'];
  const withStock = role === 'owner' || canStock ? [...kinds, 'lowstock' as const] : kinds;
  // Everyone on the team hears about work waiting to be collected, because whoever is at the counter acts on it.
  return takesJobs ? [...withStock, 'pickups'] : withStock;
}

export const ALERT_COPY: Record<AlertKind, { title: string; sub: string }> = {
  schedule: { title: 'Schedule reminders', sub: 'Meetings, deliveries and payments you set a reminder for.' },
  notes: { title: 'New notes', sub: 'When staff send a note addressed to you.' },
  replies: { title: 'Replies to my notes', sub: 'When someone replies to a note you wrote, or marks it done.' },
  cancelled: { title: 'Cancelled sales', sub: 'When a sale is cancelled, with the reason.' },
  daily: { title: 'End of day', sub: 'At 8pm, how much you sold today.' },
  policy: { title: 'Rule changes', sub: 'When a manager proposes a change to the business rules, or the owner decides on yours.' },
  quietdebts: { title: 'Customers gone quiet', sub: 'Mondays, a nudge about customers who owe you and have not paid for 30 days or more.' },
  supplier: { title: 'Supplier payments due', sub: 'A reminder before money you owe a supplier is due, on the day, and when it is late.' },
  stockcount: { title: 'Stock counts', sub: 'When someone counts the stock and it does not match what BizBook says.' },
  cash: { title: 'Cash check', sub: 'When the drawer is counted and it is short or has extra.' },
  roster: { title: 'My shifts', sub: 'When the roster is published, when your shift changes, and an evening reminder before a shift.' },
  rules: { title: 'Rules updated', sub: 'When the business rules are added to, changed or removed.' },
  attendance: { title: 'Shop opened', sub: 'When the first person clocks in for the day.' },
  occurrences: { title: 'New occurrences', sub: 'When someone logs a power cut, a fault or another incident.' },
  lowstock: { title: 'Low stock', sub: 'In the morning, when an item reaches its reorder level.' },
  pickups: { title: 'Pickups and bookings', sub: 'In the morning, work due for collection today or already late.' },
};
