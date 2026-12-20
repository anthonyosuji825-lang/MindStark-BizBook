import { db } from './db';

// A PIN that locks the app on THIS phone, so staff or family cannot casually browse the books.
// It is stored only on the device (never synced) as a salted hash, not as the digits.
//
// Honest limits: this stops casual snooping. It does not encrypt the data on the phone, and a
// determined person with technical skill and the phone in hand could get around it. The
// account password is what protects the data in the cloud.

const ITERATIONS = 100_000;
const FAILS_BEFORE_LOCKOUT = 5;

interface StoredPin { salt: string; hash: string; iterations: number }
interface Guard { fails: number; lockedUntil: number }

export type PinResult = { ok: true } | { ok: false; lockedForMs: number };

const encoder = new TextEncoder();

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function derive(pin: string, salt: BufferSource, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    256,
  );
  return new Uint8Array(bits);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export async function hasPin(): Promise<boolean> {
  return !!(await db.meta.get('pin'));
}

export async function setPin(pin: string): Promise<void> {
  if (!isValidPin(pin)) throw new Error('The PIN must be 4 to 6 digits.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt, ITERATIONS);
  const stored: StoredPin = { salt: toBase64(salt), hash: toBase64(hash), iterations: ITERATIONS };
  await db.meta.put({ key: 'pin', value: JSON.stringify(stored) });
  await db.meta.delete('pin_guard');
}

export async function clearPin(): Promise<void> {
  await db.meta.delete('pin');
  await db.meta.delete('bio'); // fingerprint unlock only makes sense while a PIN exists
  await db.meta.delete('pin_guard');
}

async function readGuard(): Promise<Guard> {
  const row = await db.meta.get('pin_guard');
  if (!row) return { fails: 0, lockedUntil: 0 };
  try {
    return JSON.parse(row.value) as Guard;
  } catch {
    return { fails: 0, lockedUntil: 0 };
  }
}

/** Check a PIN. After 5 wrong tries the app makes the person wait, longer each time. */
export async function verifyPin(pin: string): Promise<PinResult> {
  const now = Date.now();
  const guard = await readGuard();
  if (guard.lockedUntil > now) return { ok: false, lockedForMs: guard.lockedUntil - now };

  const row = await db.meta.get('pin');
  if (!row) return { ok: true };
  const stored = JSON.parse(row.value) as StoredPin;
  const attempt = await derive(pin, fromBase64(stored.salt), stored.iterations);

  if (sameBytes(attempt, fromBase64(stored.hash))) {
    await db.meta.delete('pin_guard');
    return { ok: true };
  }

  const fails = guard.fails + 1;
  const wait =
    fails >= FAILS_BEFORE_LOCKOUT
      ? Math.min(5 * 60_000, 15_000 * 2 ** (fails - FAILS_BEFORE_LOCKOUT))
      : 0;
  await db.meta.put({
    key: 'pin_guard',
    value: JSON.stringify({ fails, lockedUntil: wait > 0 ? now + wait : 0 } satisfies Guard),
  });
  return { ok: false, lockedForMs: wait };
}