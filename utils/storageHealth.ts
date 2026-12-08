/**
 * Storage health helpers: quota detection and persistent-storage requests.
 *
 * Browsers may evict "best-effort" IndexedDB data under disk pressure
 * (and Safari after ~7 days without a visit). Asking for persistent
 * storage keeps the song library from silently disappearing.
 */

/** True when an error means the browser refused to store more data. */
export function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: unknown }).name;
  // Firefox historically used NS_ERROR_DOM_QUOTA_REACHED
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

export const QUOTA_MESSAGE =
  'Storage is full: the browser would not save any more songs. Free some disk space or delete songs you no longer need, then import the rest.';

let persistRequested = false;

/**
 * Ask the browser to keep this site's data. Called after the user adds a
 * song (a user gesture, and the moment the data starts to matter).
 * Automatic calls ask once per session; pass force (an explicit button) to ask again.
 * Returns whether storage is persistent; never throws.
 */
export async function requestPersistentStorage(force = false): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    if (persistRequested && !force) return false;
    persistRequested = true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/** Whether the browser has granted persistent storage; never throws. */
export async function isStoragePersistent(): Promise<boolean> {
  try {
    return (await navigator.storage?.persisted?.()) ?? false;
  } catch {
    return false;
  }
}
