import { db } from './db';

// Fingerprint (or face) unlock for the app lock, using the phone's own biometric prompt (WebAuthn).
// The PIN always stays as the fallback, and fingerprint can only be turned on while a PIN is set.
//
// Honest limits: like the PIN, this is a convenience lock on THIS phone. The phone does the
// fingerprint check and tells the app "this person was verified". We confirm that it really was a
// verification (not just a tap) and that the answer belongs to our request, but the app has no
// server to check it against. It stops casual snooping; it does not encrypt the data.

const KEY = 'bio';
const RP_NAME = 'BizBook';
const FLAG_USER_VERIFIED = 0x04;

export type BioResult = 'ok' | 'cancelled' | 'failed';

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const asBuffer = (bytes: Uint8Array): ArrayBuffer => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

/** True on a phone or computer that has a fingerprint, face or screen-lock sensor the browser can use. */
export async function biometricSupported(): Promise<boolean> {
  try {
    if (!window.isSecureContext || !window.PublicKeyCredential) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function hasBiometric(): Promise<boolean> {
  return !!(await db.meta.get(KEY));
}

export async function disableBiometric(): Promise<void> {
  await db.meta.delete(KEY);
}

/** Registers this phone's fingerprint with BizBook. The phone shows its own fingerprint prompt. */
export async function enableBiometric(): Promise<BioResult> {
  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: asBuffer(random(32)),
        rp: { name: RP_NAME, id: window.location.hostname },
        user: { id: asBuffer(random(16)), name: 'bizbook-lock', displayName: 'BizBook lock' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        attestation: 'none',
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    if (!credential) return 'cancelled';
    await db.meta.put({ key: KEY, value: toBase64(new Uint8Array(credential.rawId)) });
    return 'ok';
  } catch (err) {
    return err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError') ? 'cancelled' : 'failed';
  }
}

/** Asks the phone to check the fingerprint. 'cancelled' means they closed the prompt, so stay quiet and show the PIN. */
export async function unlockWithBiometric(): Promise<BioResult> {
  const row = await db.meta.get(KEY);
  if (!row) return 'failed';
  const challenge = random(32);
  try {
    const credential = (await navigator.credentials.get({
      publicKey: {
        challenge: asBuffer(challenge),
        rpId: window.location.hostname,
        allowCredentials: [{ type: 'public-key', id: asBuffer(fromBase64(row.value)), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    if (!credential) return 'cancelled';
    const answer = credential.response as AuthenticatorAssertionResponse;

    const client = JSON.parse(new TextDecoder().decode(answer.clientDataJSON)) as { type?: string; challenge?: string; origin?: string };
    const expected = toBase64(challenge).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (client.type !== 'webauthn.get' || client.challenge !== expected || client.origin !== window.location.origin) return 'failed';

    // The phone must say the person was really verified, not just present.
    const data = new Uint8Array(answer.authenticatorData);
    if (data.length < 37 || (data[32] & FLAG_USER_VERIFIED) === 0) return 'failed';
    return 'ok';
  } catch (err) {
    return err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError') ? 'cancelled' : 'failed';
  }
}
