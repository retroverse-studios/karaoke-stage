/**
 * Registers the service worker that lets the web app open with no internet.
 * Skipped in development, and in the desktop app, whose files are already
 * on the disk. Browsers only offer service workers over HTTPS or localhost.
 */

let updateReady = false;
const listeners = new Set<() => void>();

export function registerOfflineSupport(): void {
  if (!import.meta.env.PROD || '__TAURI_INTERNALS__' in window) return;
  if (!('serviceWorker' in navigator)) return;

  // The page came from the stored copy if a worker was already in charge.
  // When another takes over, it has stored a newer version for the next load
  let fromStoredCopy = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (fromStoredCopy) {
      updateReady = true;
      listeners.forEach(l => l());
    }
    fromStoredCopy = true;
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(err => {
      console.warn('Offline support is not available', err);
    });
  });
}

/** True once a newer version is stored and a reload would show it */
export function isUpdateReady(): boolean {
  return updateReady;
}

export function subscribeUpdateReady(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
