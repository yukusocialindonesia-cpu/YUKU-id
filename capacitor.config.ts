import type { CapacitorConfig } from '@capacitor/cli';

// PR preview builds must be isolated from the installed production app and must
// never download a production OTA bundle over the code being tested.
const isPreviewBuild = process.env.YUKU_PREVIEW_BUILD === 'true';

const config: CapacitorConfig = {
  // Keep the production application ID; the PR workflow gives preview APKs
  // their own Android applicationId after Capacitor sync.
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
