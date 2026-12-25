import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** Load a fresh copy of the module on a page that did or didn't start with a worker */
async function start({ controlled = false, tauri = false } = {}) {
  vi.resetModules();
  vi.stubEnv('PROD', true);
  const serviceWorker = Object.assign(new EventTarget(), {
    controller: controlled ? {} : null,
    register: vi.fn(async () => ({})),
  });
  const page = new EventTarget();
  if (tauri) Object.assign(page, { __TAURI_INTERNALS__: {} });
  vi.stubGlobal('window', page);
  vi.stubGlobal('navigator', { serviceWorker });
  const offline = await import('./offline');
  offline.registerOfflineSupport();
  page.dispatchEvent(new Event('load'));
  const heard = vi.fn();
  offline.subscribeUpdateReady(heard);
  return { offline, heard, serviceWorker, takeOver: () => serviceWorker.dispatchEvent(new Event('controllerchange')) };
}

describe('update message', () => {
  beforeEach(() => { vi.unstubAllGlobals(); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it('is not shown on a first visit, but is for an update after it', async () => {
    const { offline, heard, serviceWorker, takeOver } = await start();
    expect(serviceWorker.register).toHaveBeenCalledOnce();
    takeOver();
    expect(offline.isUpdateReady()).toBe(false);
    takeOver();
    expect(offline.isUpdateReady()).toBe(true);
    expect(heard).toHaveBeenCalledOnce();
  });

  it('is shown when a new version replaces the stored copy in use', async () => {
    const { offline, heard, takeOver } = await start({ controlled: true });
    expect(offline.isUpdateReady()).toBe(false);
    takeOver();
    expect(offline.isUpdateReady()).toBe(true);
    expect(heard).toHaveBeenCalledOnce();
  });

  it('leaves the desktop app alone', async () => {
    const { offline, serviceWorker, takeOver } = await start({ controlled: true, tauri: true });
    takeOver();
    expect(serviceWorker.register).not.toHaveBeenCalled();
    expect(offline.isUpdateReady()).toBe(false);
  });
});
