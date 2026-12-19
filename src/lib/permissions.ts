import type { Member } from '../db/types';

export const PERMS = [
  ['reports', 'See profit, reports and daily totals'],
  ['expenses', 'Record and see expenses'],
  ['catalog', 'Add items and change prices'],
  ['stock', 'Restock and record lost stock'],
  ['cancel', 'Cancel sales'],
  ['debts', 'Write off debts'],
  ['team', 'Manage staff'],
] as const;

export type Perm = (typeof PERMS)[number][0];

/** A manager starts with everything on, and staff with everything off. */
export const defaultsFor = (role: 'manager' | 'staff'): Record<string, boolean> =>
  Object.fromEntries(PERMS.map(([key]) => [key, role === 'manager']));

export function allowed(member: Pick<Member, 'role' | 'permissions'>, perm: Perm): boolean {
  if (member.role === 'owner') return true;
  return member.permissions?.[perm] ?? member.role === 'manager';
}

/** Screens that need a permission to open. */
export const VIEW_PERM: Record<string, Perm> = {
  expenses: 'expenses', profit: 'reports', summary: 'reports', archive: 'reports', restock: 'stock', lost: 'stock', team: 'team',
};
