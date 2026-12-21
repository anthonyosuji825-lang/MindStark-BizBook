import { describe, expect, it } from 'vitest';
import { PERMS, VIEW_PERM, allowed, defaultsFor } from './permissions';

const keys = PERMS.map(([k]) => k);

describe('permissions', () => {
  it('owners can do everything, whatever is stored', () => {
    for (const k of keys) expect(allowed({ role: 'owner', permissions: { [k]: false } }, k)).toBe(true);
  });

  it('managers default to everything on, staff to everything off', () => {
    for (const k of keys) {
      expect(allowed({ role: 'manager', permissions: undefined }, k)).toBe(true);
      expect(allowed({ role: 'staff', permissions: undefined }, k)).toBe(false);
    }
  });

  it('an explicit setting wins over the role default', () => {
    expect(allowed({ role: 'staff', permissions: { cancel: true } }, 'cancel')).toBe(true);
    expect(allowed({ role: 'staff', permissions: { cancel: true } }, 'reports')).toBe(false);
    expect(allowed({ role: 'manager', permissions: { team: false } }, 'team')).toBe(false);
    expect(allowed({ role: 'manager', permissions: { team: false } }, 'stock')).toBe(true);
  });

  it('defaultsFor matches the role', () => {
    expect(Object.values(defaultsFor('manager')).every(Boolean)).toBe(true);
    expect(Object.values(defaultsFor('staff')).some(Boolean)).toBe(false);
    expect(Object.keys(defaultsFor('staff')).sort()).toEqual([...keys].sort());
  });

  it('every protected screen points at a real permission', () => {
    for (const perm of Object.values(VIEW_PERM)) expect(keys).toContain(perm);
  });

  it('screens that show profit need the reports permission', () => {
    for (const view of ['profit', 'summary', 'archive']) expect(VIEW_PERM[view]).toBe('reports');
  });
});
