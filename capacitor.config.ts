import type { CapacitorConfig } from '@capacitor/cli';

// Preview builds use a separate native app identity and OTA release track.
// They can update from Preview bundles only; Production remains on yuku.app.
const isPreviewBuild = process.env.YUKU_PREVIEW_BUILD === 'true';

const config: CapacitorConfig = {
  // Match the isolated package identity used by the PR preview APK workflow.
  appId: isPreviewBuild ? 'yuku.app.preview' : 'yuku.app',
  appName: isPreviewBuild ? 'YUKU Preview' : 'YUKU',
  webDir: 'dist',
  backgroundColor: '#FFFFFF',
  android: {
    allowMixedContent: false,
  },
  ios: { contentInset: 'automatic' },
  plugins: {
    // Capacitor 8 owns Android edge-to-edge and safe-area insets.
    // Keep one native inset listener; do not install a second custom listener.
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
      style: 'LIGHT',
      hidden: false,
    },
    // Android edge-to-edge can otherwise prevent the WebView from resizing for the IME.
    Keyboard: {
      resizeOnFullScreen: true,
    },
    // Route fetch/XHR through Android/iOS native networking instead of WebView fetch.
    // This addresses WebView-level `TypeError: Failed to fetch` in Supabase requests.
    CapacitorHttp: {
      enabled: true,
    },
    PushNotifications: {
      // Show incoming notifications while YUKU is in the foreground on Android.
      presentationOptions: ["alert", "sound"],
    },
    CapacitorUpdater: isPreviewBuild
      ? {
          // Prevent the preview APK from fetching or applying Production OTA bundles.
          autoUpdate: 'atBackground',
          updateUrl: 'https://sbqvltqzzcsqzijgumld.supabase.co/functions/v1/yuku-ota-check',
          autoDeletePrevious: true,
          periodCheckDelay: 600,
        }
      : {
          autoUpdate: 'atBackground',
          updateUrl: 'https://sbqvltqzzcsqzijgumld.supabase.co/functions/v1/yuku-ota-check',
          autoDeletePrevious: true,
          // Capgo expects seconds; 600 is the supported 10-minute minimum.
          periodCheckDelay: 600,
        },
    SplashScreen: {
      // Keep the approved horizontal wordmark and tagline visible during native startup.
      launchShowDuration: 1600,
      launchAutoHide: true,
      backgroundColor: '#FFFFFF',
      androidScaleType: 'CENTER_INSIDE',
      showSpinner: false,
    },
  },
};

export default config;
