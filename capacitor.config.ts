import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Confirmed application ID for Android and iOS.
  appId: 'yuku.app',
  appName: 'YUKU',
  webDir: 'dist',
  backgroundColor: '#FAF9F6',
  android: {
    allowMixedContent: false,
  },
  ios: { contentInset: 'automatic' },
  plugins: {
    // Route fetch/XHR through Android/iOS native networking instead of WebView fetch.
    // This addresses WebView-level `TypeError: Failed to fetch` in Supabase requests.
    CapacitorHttp: {
      enabled: true,
    },
    CapacitorUpdater: {
      autoUpdate: 'atBackground',
      updateUrl: 'https://sbqvltqzzcsqzijgumld.supabase.co/functions/v1/yuku-ota-check',
      autoDeletePrevious: true,
      // Capgo expects seconds; 600 is the supported 10-minute minimum.
      periodCheckDelay: 600,
    },
    SplashScreen: {
      launchShowDuration: 0,
      backgroundColor: '#FAF9F6',
      showSpinner: false,
    },
  },
};

export default config;
