import { describe, expect, it } from 'vitest';
import { PERMS, VIEW_PERM, accessSummary, allowed, defaultsFor, reportLevel, withReportLevel } from './permissions';

const keys = PERMS.map(([k]) => k);

describe('permissions', () => {
  it('owners can do everything, whatever is stored', () => {
    for (const k of keys) expect(allowed({ role: 'owner', permissions: { [k]: false } }, k)).toBe(true);
  });

  it('managers default to everything on except business policy, staff to everything off', () => {
    for (const k of keys) {
      expect(allowed({ role: 'manager', permissions: undefined }, k)).toBe(k !== 'policy');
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
    expect(Object.entries(defaultsFor('manager')).every(([k, on]) => on === (k !== 'policy'))).toBe(true);
    expect(Object.values(defaultsFor('staff')).some(Boolean)).toBe(false);
    expect(Object.keys(defaultsFor('staff')).sort()).toEqual([...keys].sort());
  });

  it('every protected screen points at a real permission', () => {
    for (const perm of Object.values(VIEW_PERM)) expect(keys).toContain(perm);
  });

  it('screens that show profit need full reports, and the daily summary only needs today', () => {
    for (const view of ['profit', 'archive']) expect(VIEW_PERM[view]).toBe('reports');
    expect(VIEW_PERM.summary).toBe('today');
  });
});

describe('report levels', () => {
  const staff = (permissions?: Record<string, boolean>) => ({ role: 'staff' as const, permissions });
  it("today's totals never include profit, and full reports include today's totals", () => {
    expect(allowed(staff({ today: true, reports: false }), 'today')).toBe(true);
    expect(allowed(staff({ today: true, reports: false }), 'reports')).toBe(false);
    expect(allowed(staff({ reports: true }), 'today')).toBe(true);          // set up before the new level existed
    expect(allowed(staff({}), 'today')).toBe(false);
    expect(allowed({ role: 'manager', permissions: undefined }, 'today')).toBe(true);
  });
  it('turns the three levels into permissions and back', () => {
    for (const level of ['off', 'today', 'full'] as const) {
      expect(reportLevel(withReportLevel({}, level), 'staff')).toBe(level);
    }
    expect(reportLevel({ reports: true }, 'staff')).toBe('full');
    expect(reportLevel(undefined, 'manager')).toBe('full');
    expect(reportLevel(undefined, 'staff')).toBe('off');
  });
  it('describes access in a short line', () => {
    expect(accessSummary(staff({}))).toBe('Sales only');
    expect(accessSummary(staff({ today: true, cancel: true }))).toBe("Today's totals · +1 more");
    expect(accessSummary({ role: 'owner', permissions: undefined })).toBe('Full access');
  });
});
