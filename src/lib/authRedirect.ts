import { Capacitor } from '@capacitor/core';

/**
 * Native email confirmations return to the Android app through its registered
 * URL scheme. Web sign-ups intentionally omit this override and keep the
 * Supabase project's normal web Site URL.
 */
export function getEmailConfirmationRedirect(nextPath: string): string | undefined {
  if (!Capacitor.isNativePlatform()) return undefined;

  const callback = new URL('yuku://auth/callback');
  callback.searchParams.set('next', nextPath);
  return callback.toString();
}
