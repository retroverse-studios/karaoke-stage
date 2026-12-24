/**
 * Registers the service worker that lets the web app open with no internet.
 * Skipped in development, and in the desktop app, whose files are already
 * on the disk. Browsers only offer service workers over HTTPS or localhost.
 */
export function registerOfflineSupport(): void {
  if (!import.meta.env.PROD || '__TAURI_INTERNALS__' in window) return;
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(err => {
      console.warn('Offline support is not available', err);
    });
  });
}
