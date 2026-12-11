import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { acquireBodyScrollLock } from '../../utils/bodyScrollLock';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  closeOnEscape?: boolean;
}

export const Modal: React.FC<ModalProps> = ({ isOpen, onClose, title, children, footer, closeOnEscape = true }) => {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocusedElement = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const panel = panelRef.current;
    const releaseBodyScrollLock = acquireBodyScrollLock();

    const getFocusableElements = () => panel
      ? Array.from(panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
        )).filter((element) => element.getAttribute('aria-hidden') !== 'true')
      : [];

    // Prefer an explicitly marked control, then the first form field, so the
    // opening modal is immediately usable with a hardware or software keyboard.
    const initialFocus = panel?.querySelector<HTMLElement>(
      '[data-modal-initial-focus], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])'
    );
    (initialFocus || panel)?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && closeOnEscape) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') return;
      const focusableElements = getFocusableElements();
      if (focusableElements.length === 0) {
        event.preventDefault();
        panel?.focus();
        return;
      }

      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];
      const activeElement = document.activeElement;
      if (event.shiftKey && (activeElement === first || !panel?.contains(activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (activeElement === last || !panel?.contains(activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseBodyScrollLock();
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocusedElement?.isConnected) previouslyFocusedElement.focus();
    };
  }, [isOpen, closeOnEscape]);

  if (!isOpen) return null;

  return (
    <div className="yuku-modal-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center px-2 pt-[max(0.5rem,var(--yuku-native-safe-top,env(safe-area-inset-top,0px)))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-4 bg-slate-950/55 animate-in fade-in duration-200">
      <div
        ref={panelRef}
        tabIndex={-1}
        aria-labelledby={titleId}
        className="yuku-modal-panel relative bg-white rounded-t-[1.5rem] sm:rounded-[1.75rem] max-w-lg w-full max-h-[calc(100dvh_-_max(0.5rem,_var(--yuku-native-safe-top,env(safe-area-inset-top,0px))_-_max(0.5rem,_env(safe-area-inset-bottom)))] sm:max-h-[90dvh] min-h-0 flex flex-col shadow-[0_24px_64px_-28px_rgba(15,23,42,0.45)] border border-white/90 overflow-hidden"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100/90 bg-white/70 shrink-0">
          <h3 id={titleId} className="min-w-0 flex-1 break-words font-bold text-base sm:text-lg text-slate-900 pr-2">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="h-11 w-11 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer shrink-0 inline-flex items-center justify-center"
            aria-label="Tutup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="yuku-modal-content min-h-0 flex-1 p-4 sm:p-6 overflow-y-auto overscroll-contain">{children}</div>
        {footer && <div className="yuku-modal-footer shrink-0 border-t border-slate-200 bg-white px-4 py-3 sm:px-6 sm:py-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
};
