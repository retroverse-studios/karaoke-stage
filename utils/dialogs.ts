/**
 * In-app replacements for window.alert and window.confirm.
 *
 * The macOS desktop webview implements neither: confirm() returns false
 * without asking, and alert() shows nothing. Requests queue here and
 * DialogHost shows them one at a time.
 */

export interface DialogRequest {
  id: number;
  message: string;
  /** Label of the confirming button; undefined for a plain message */
  confirmLabel?: string;
  resolve: (confirmed: boolean) => void;
}

let queue: DialogRequest[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function setQueue(next: DialogRequest[]): void {
  queue = next;
  listeners.forEach(l => l());
}

function open(message: string, confirmLabel?: string): Promise<boolean> {
  return new Promise(resolve => {
    setQueue([...queue, { id: nextId++, message, confirmLabel, resolve }]);
  });
}

/** Show a message; resolves when it is dismissed. */
export async function showAlert(message: string): Promise<void> {
  await open(message);
}

/** Ask before doing something; resolves true only if the user agrees. */
export function showConfirm(message: string, confirmLabel: string): Promise<boolean> {
  return open(message, confirmLabel);
}

/** Answer the dialog on screen and move on to the next one. */
export function answerDialog(id: number, confirmed: boolean): void {
  const request = queue.find(r => r.id === id);
  if (!request) return;
  setQueue(queue.filter(r => r.id !== id));
  request.resolve(confirmed);
}

export function subscribeDialogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function currentDialog(): DialogRequest | null {
  return queue[0] ?? null;
}
