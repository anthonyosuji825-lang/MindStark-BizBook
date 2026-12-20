/**
 * Asks the browser to keep BizBook's database. Without this, a phone that runs low on space may
 * clear it automatically, and records that have not synced yet would be lost.
 */
export async function keepStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

/** true = protected, false = the browser may clear it, null = cannot tell */
export async function storageIsKept(): Promise<boolean | null> {
  try {
    return navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  } catch {
    return null;
  }
}
