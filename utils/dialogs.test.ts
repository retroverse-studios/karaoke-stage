import { describe, it, expect } from 'vitest';
import { showAlert, showConfirm, currentDialog, answerDialog } from './dialogs';

describe('dialogs', () => {
  it('shows queued requests one at a time and resolves each with its answer', async () => {
    const first = showConfirm('Delete?', 'Delete');
    const second = showConfirm('Really?', 'Yes');
    const third = showAlert('Done');

    expect(currentDialog()).toMatchObject({ message: 'Delete?', confirmLabel: 'Delete' });
    answerDialog(currentDialog()!.id, true);
    expect(currentDialog()?.message).toBe('Really?');
    answerDialog(currentDialog()!.id, false);
    expect(currentDialog()).toMatchObject({ message: 'Done', confirmLabel: undefined });
    answerDialog(currentDialog()!.id, true);

    expect(await first).toBe(true);
    expect(await second).toBe(false);
    await third;
    expect(currentDialog()).toBeNull();
  });
});
