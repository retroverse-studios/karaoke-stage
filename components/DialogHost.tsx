/**
 * DialogHost Component
 *
 * Shows the messages and questions raised through utils/dialogs.
 */

import React, { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { answerDialog, currentDialog, subscribeDialogs } from '../utils/dialogs';

const DialogHost: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const request = useSyncExternalStore(subscribeDialogs, currentDialog);
  const ref = useRef<HTMLDialogElement>(null);
  const id = request?.id;

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (id === undefined || !dialog) return;
    dialog.showModal();
    // Captured on window so Escape doesn't also close the modal underneath
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      answerDialog(id, false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      dialog.close();
    };
  }, [id]);

  if (!request) return null;

  const { message, confirmLabel } = request;
  return (
    <dialog
      key={request.id}
      ref={ref}
      role="alertdialog"
      aria-label={message}
      onCancel={(e) => { e.preventDefault(); answerDialog(request.id, false); }}
      className={`m-auto max-w-md w-[calc(100%-3rem)] rounded-3xl p-6 border shadow-2xl backdrop:bg-black/70 ${
        isDark ? 'bg-slate-900 border-white/10 text-white' : 'bg-white border-gray-200 text-gray-900'
      }`}
    >
      <p className="mb-6 break-words whitespace-pre-line">{message}</p>
      <div className="flex justify-end gap-3">
        {confirmLabel && (
          <button
            type="button"
            autoFocus
            onClick={() => answerDialog(request.id, false)}
            className={`px-5 py-2 rounded-xl font-bold ${
              isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-gray-200 hover:bg-gray-300'
            }`}
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          autoFocus={!confirmLabel}
          onClick={() => answerDialog(request.id, true)}
          className={`px-5 py-2 rounded-xl font-bold text-white ${
            confirmLabel ? 'bg-red-600 hover:bg-red-500' : 'bg-purple-600 hover:bg-purple-500'
          }`}
        >
          {confirmLabel ?? 'OK'}
        </button>
      </div>
    </dialog>
  );
};

export default DialogHost;
