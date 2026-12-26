import type { Member } from '../db/types';

export const PERMS = [
  ['reports', 'See profit and reports'],
  ['today', 'See today\'s sales and cash'],
  ['expenses', 'Record and see expenses'],
  ['catalog', 'Add items and change prices'],
  ['stock', 'Restock and record lost stock'],
  ['cancel', 'Cancel sales'],
  ['debts', 'Write off debts'],
  ['team', 'Manage staff'],
  ['policy', 'Change business policy'],
] as const;

export type Perm = (typeof PERMS)[number][0];

/** A manager starts with everything on, and staff with everything off. */
/** A short line saying what a person can do, for the team list. */
export function accessSummary(member: Pick<Member, 'role' | 'permissions'>): string {
  if (member.role === 'owner') return 'Full access';
  const level = allowed(member, 'reports') ? 'Full reports' : allowed(member, 'today') ? "Today's totals" : 'Sales only';
  const more = (['expenses', 'catalog', 'stock', 'cancel', 'debts', 'team'] as const).filter((k) => allowed(member, k)).length;
  return more === 0 ? level : `${level} · +${more} more`;
}

/** Permissions a manager does not start with. The owner has to switch them on. */
const OFF_FOR_MANAGERS: readonly string[] = ['policy'];
const startsOn = (role: string, perm: string) => role === 'manager' && !OFF_FOR_MANAGERS.includes(perm);

export const defaultsFor = (role: 'manager' | 'staff'): Record<string, boolean> =>
  Object.fromEntries(PERMS.map(([key]) => [key, startsOn(role, key)]));

export function allowed(member: Pick<Member, 'role' | 'permissions'>, perm: Perm): boolean {
  if (member.role === 'owner') return true;
  // Full reports always include today's totals, so people set up before this level existed keep what they had.
  if (perm === 'today' && allowed(member, 'reports')) return true;
  return member.permissions?.[perm] ?? startsOn(member.role, perm);
}

/** How much of the money side a person can see: nothing, only today's sales and cash, or everything. */
export type ReportLevel = 'off' | 'today' | 'full';

export function reportLevel(perms: Record<string, boolean> | undefined, role: 'manager' | 'staff'): ReportLevel {
  const fallback = role === 'manager';
  if (perms?.reports ?? fallback) return 'full';
  return (perms?.today ?? fallback) ? 'today' : 'off';
}

export function withReportLevel(perms: Record<string, boolean>, level: ReportLevel): Record<string, boolean> {
  return { ...perms, reports: level === 'full', today: level !== 'off' };
}

/** Screens that need a permission to open. */
export const VIEW_PERM: Record<string, Perm> = {
  expenses: 'expenses', profit: 'reports', summary: 'today', archive: 'reports', salearchive: 'cancel', restock: 'stock', lost: 'stock', stockcount: 'stock', team: 'team',
};
