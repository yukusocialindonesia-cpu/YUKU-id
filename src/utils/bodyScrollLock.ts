let activeBodyScrollLocks = 0;
let previousBodyOverflow = '';

/**
 * Acquire a shared body scroll lock for overlays.
 * The original inline overflow value is restored only after the last overlay closes.
 */
export const acquireBodyScrollLock = (): (() => void) => {
  if (typeof document === 'undefined') return () => undefined;

  if (activeBodyScrollLocks === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }

  activeBodyScrollLocks += 1;
  let released = false;

  return () => {
    if (released) return;
    released = true;
    activeBodyScrollLocks = Math.max(0, activeBodyScrollLocks - 1);

    if (activeBodyScrollLocks === 0) {
      document.body.style.overflow = previousBodyOverflow;
      previousBodyOverflow = '';
    }
  };
};
