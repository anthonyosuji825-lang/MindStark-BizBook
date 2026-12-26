import { describe, expect, it } from 'vitest';
import { ALERT_COPY, alertKindsFor } from './alertPrefs';

describe('alertKindsFor', () => {
  it('gives owners the sales and stock alerts', () => {
    expect(alertKindsFor('owner', false)).toEqual(['schedule', 'notes', 'cancelled', 'daily', 'occurrences', 'attendance', 'policy', 'roster', 'cash', 'stockcount', 'supplier', 'quietdebts', 'lowstock']);
  });
  it('gives low stock only to managers and staff who may restock', () => {
    expect(alertKindsFor('manager', true)).toContain('lowstock');
    expect(alertKindsFor('manager', false)).not.toContain('lowstock');
    expect(alertKindsFor('staff', true)).toEqual(['schedule', 'replies', 'rules', 'roster', 'lowstock']);
    expect(alertKindsFor('staff', false)).toEqual(['schedule', 'replies', 'rules', 'roster']);
  });
  it('never shows staff the owner-only alerts', () => {
    expect(alertKindsFor('staff', true)).not.toContain('cancelled');
    expect(alertKindsFor('staff', true)).not.toContain('daily');
  });
  it('shows the rule-change switch to a manager only when the owner gave the permission', () => {
    expect(alertKindsFor('manager', false)).not.toContain('policy');
    expect(alertKindsFor('manager', false, true)).toContain('policy');
    expect(alertKindsFor('staff', false, true)).not.toContain('policy');
  });
  it('has wording for every kind it can show', () => {
    for (const k of alertKindsFor('owner', true)) expect(ALERT_COPY[k].title).toBeTruthy();
  });
});
