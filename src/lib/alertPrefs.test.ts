import { describe, expect, it } from 'vitest';
import { ALERT_COPY, alertKindsFor } from './alertPrefs';

describe('alertKindsFor', () => {
  it('gives owners the sales and stock alerts', () => {
    expect(alertKindsFor('owner', false)).toEqual(['schedule', 'notes', 'cancelled', 'daily', 'occurrences', 'attendance', 'lowstock']);
  });
  it('gives low stock only to managers and staff who may restock', () => {
    expect(alertKindsFor('manager', true)).toContain('lowstock');
    expect(alertKindsFor('manager', false)).not.toContain('lowstock');
    expect(alertKindsFor('staff', true)).toEqual(['schedule', 'replies', 'lowstock']);
    expect(alertKindsFor('staff', false)).toEqual(['schedule', 'replies']);
  });
  it('never shows staff the owner-only alerts', () => {
    expect(alertKindsFor('staff', true)).not.toContain('cancelled');
    expect(alertKindsFor('staff', true)).not.toContain('daily');
  });
  it('has wording for every kind it can show', () => {
    for (const k of alertKindsFor('owner', true)) expect(ALERT_COPY[k].title).toBeTruthy();
  });
});
