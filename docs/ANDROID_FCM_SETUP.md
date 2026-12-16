# Android FCM setup for YUKU

## Firebase Android app
- Firebase project: `yukufriends-4067d`
- Android application ID: `yuku.app`
- The public client configuration is stored at `android/app/google-services.json`.

## Supabase Edge Function secret (required for delivery)
In Supabase Dashboard → Edge Functions → Secrets, add:

- Name: `FCM_SERVICE_ACCOUNT_JSON`
- Value: the complete JSON for a Firebase service account from Firebase Console → Project settings → Service accounts → Generate new private key.

The service account must belong to project `yukufriends-4067d` and have permission to send Firebase Cloud Messaging messages. Do not commit this JSON to GitHub, include it in an APK, or send it in chat. It is a private server credential.

The Edge Function uses this secret to mint short-lived OAuth access tokens and call the FCM HTTP v1 API. No long-lived OAuth token is stored.

## Deployment
1. Merge the Android FCM code and migration to `main`.
2. Apply migration `20261216090000_create_native_push_tokens.sql`.
3. Deploy the updated `yuku-push` Edge Function.
4. Set `FCM_SERVICE_ACCOUNT_JSON` before enabling Android push.
5. Build and install a new native Android APK. An OTA web bundle cannot add Firebase native resources or Android manifest permissions.
6. Log in on Android, open the notification setting, and choose Aktifkan. Verify that a row appears in `native_push_tokens`.
7. Send a controlled test notification to a test account and verify foreground, background, and terminated-app delivery.

## Security
- FCM registration tokens are stored only in the private `native_push_tokens` table.
- Browser roles have no table privileges; only the Edge Function's service role can access tokens.
- Device token association is removed before app sign-out.
- Chat message text is not included in lock-screen notification payloads.
