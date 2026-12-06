import { Capacitor } from '@capacitor/core';

/**
 * Android email confirmations return to the YUKU APK through its registered
 * URL scheme. Web sign-ups keep the configured Supabase Site URL behavior.
 * iOS is intentionally unchanged until its own URL scheme is configured.
 */
export function getEmailConfirmationRedirect(nextPath: string): string | undefined {
  if (Capacitor.getPlatform() !== 'android') return undefined;

  const callback = new URL('yuku://auth/callback');
  callback.searchParams.set('next', nextPath);
  return callback.toString();
}
