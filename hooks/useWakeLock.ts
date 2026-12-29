/**
 * useWakeLock Hook
 *
 * Keeps the screen on while something is happening on it. Playing sound
 * doesn't do that, and nobody touches the screen while they sing.
 */

import { useEffect } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';

/** The desktop app's own way (src-tauri/src/main.rs). False where it has none, and in a browser */
async function keepOnInDesktopApp(on: boolean): Promise<boolean> {
  return isTauri() && invoke<boolean>('keep_screen_on', { on });
}

export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    let lock: WakeLockSentinel | null = null;
    let ended = false;

    const request = async () => {
      if (document.hidden) return;
      try {
        if (await keepOnInDesktopApp(true)) return;
        // Browsers offer this only over HTTPS or on localhost
        const granted = await navigator.wakeLock?.request('screen');
        if (ended) void granted?.release();
        else lock = granted ?? null;
      } catch (err) {
        // Refused, such as when the battery is low
        console.warn("Couldn't keep the screen on", err);
      }
    };

    void request();
    // The browser takes the lock away while the page is hidden
    document.addEventListener('visibilitychange', request);
    return () => {
      ended = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
      keepOnInDesktopApp(false).catch(() => {});
    };
  }, [active]);
}
