/**
 * Modal Component
 *
 * A window over the page. The browser's own <dialog> keeps the keyboard and
 * screen readers inside it, and gives the focus back when it closes.
 */

import React, { useLayoutEffect, useRef } from 'react';

interface ModalProps {
  /** Its name, for screen readers */
  label: string;
  /** Called by the close button and the Escape key */
  onClose: () => void;
  /** False when the window has a button of its own that closes it */
  closeButton?: boolean;
  /** Size and shape of the window */
  className: string;
  isDark: boolean;
  children: React.ReactNode;
}

const Modal: React.FC<ModalProps> = ({ label, onClose, closeButton = true, className, isDark, children }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Left to itself, a browser may choose the part that scrolls
    dialog?.querySelector('button')?.focus();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      // A file chooser inside that is cancelled sends its own "cancel" event
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      // Browsers may close it for a second Escape without asking first
      onClose={() => { if (ref.current && !ref.current.open) onClose(); }}
      className="fixed inset-0 w-full h-full max-w-none max-h-none flex items-center justify-center p-4 sm:p-6 bg-black/90 backdrop-blur-md"
    >
      <div className={`relative w-full max-h-[90vh] border ${
        isDark ? 'bg-slate-900 border-white/10 text-white' : 'bg-white border-gray-200 text-gray-900'
      } ${className}`}>
        {closeButton && (
          <button
            onClick={onClose}
            aria-label="Close"
            className={`absolute top-4 right-4 w-10 h-10 text-2xl leading-none ${
              isDark ? 'opacity-50 hover:opacity-100' : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            ×
          </button>
        )}
        {children}
      </div>
    </dialog>
  );
};

export default Modal;
