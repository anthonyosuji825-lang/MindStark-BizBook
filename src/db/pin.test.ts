import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './db';
import { clearPin, hasPin, isValidPin, setPin, verifyPin } from './pin';
import { resetDb } from '../test/helpers';

beforeEach(async () => { await resetDb(); });
afterEach(() => { vi.useRealTimers(); });

describe('app lock PIN', () => {
  it('validates the shape', () => {
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('123456')).toBe(true);
    for (const bad of ['123', '1234567', 'abcd', '12 34', '']) expect(isValidPin(bad)).toBe(false);
  });

  it('stores a hash, never the digits, and accepts only the right PIN', async () => {
    await expect(setPin('12')).rejects.toThrow();
    await setPin('4821');
    expect(await hasPin()).toBe(true);
    expect((await db.meta.get('pin'))!.value).not.toContain('4821');
    expect(await verifyPin('4821')).toEqual({ ok: true });
    expect((await verifyPin('0000')).ok).toBe(false);
  });

  it('locks after five wrong tries, and the right PIN is refused while locked', async () => {
    await setPin('4821');
    for (let i = 0; i < 4; i += 1) expect(await verifyPin('1111')).toEqual({ ok: false, lockedForMs: 0 });
    const fifth = await verifyPin('1111');
    expect(fifth).toEqual({ ok: false, lockedForMs: 15_000 });
    const during = await verifyPin('4821');
    expect(during.ok).toBe(false);
  });

  it('unlocks after the wait, doubles it, and caps at five minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    await setPin('4821');
    for (let i = 0; i < 5; i += 1) await verifyPin('1111');
    vi.setSystemTime(new Date('2026-01-01T00:00:16Z'));
    const sixth = await verifyPin('1111');
    expect(sixth).toEqual({ ok: false, lockedForMs: 30_000 });
    for (let i = 0; i < 10; i += 1) {
      vi.setSystemTime(new Date(Date.now() + 6 * 60_000));
      const r = await verifyPin('1111');
      if (!r.ok) expect(r.lockedForMs).toBeLessThanOrEqual(5 * 60_000);
    }
    vi.setSystemTime(new Date(Date.now() + 6 * 60_000));
    expect(await verifyPin('4821')).toEqual({ ok: true });
    expect(await db.meta.get('pin_guard')).toBeUndefined();
  });

  it('clearing the PIN also clears fingerprint and lockout', async () => {
    await setPin('4821');
    await db.meta.put({ key: 'bio', value: 'x' });
    await verifyPin('0000');
    await clearPin();
    expect(await hasPin()).toBe(false);
    expect(await db.meta.get('bio')).toBeUndefined();
    expect(await db.meta.get('pin_guard')).toBeUndefined();
  });
});
