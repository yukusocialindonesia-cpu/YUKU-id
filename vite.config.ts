import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv, type Plugin} from 'vite';


/**
 * Diagnostic-only report: shows which source modules contribute most to each
 * production chunk. It reports build metadata only and does not alter output.
 */
const bundleModuleReport: Plugin = {
  name: 'yuku-bundle-module-report',
  apply: 'build',
  generateBundle(_options, bundle) {
    const chunks = Object.values(bundle).filter((item) => item.type === 'chunk');
    for (const chunk of chunks) {
      const modules = Object.entries(chunk.modules)
        .map(([id, info]) => ({ id: id.replace(process.cwd() + '/', ''), bytes: info.renderedLength }))
        .filter((item) => item.bytes > 0)
        .sort((a, b) => b.bytes - a.bytes);
      console.log(`\\n[YUKU bundle report] ${chunk.fileName} — final chunk: ${(chunk.code.length / 1024).toFixed(2)} KB`);
      for (const module of modules.slice(0, 25)) {
        console.log(`  ${(module.bytes / 1024).toFixed(2).padStart(7)} KB  ${module.id}`);
      }
    }
  },
};

export default defineConfig(({mode}) => {
  // Compare the shell variable with the exact Vite-loaded value; never print either key.
  const viteEnv = loadEnv(mode, process.cwd(), 'VITE_');
  const shellVapidKey = process.env.VITE_WEB_PUSH_PUBLIC_KEY?.trim() ?? '';
  const vapidKey = viteEnv.VITE_WEB_PUSH_PUBLIC_KEY?.trim() ?? '';
  let vapidDecodedLength = 0;
  let vapidFirstByte = 'missing';
  if (vapidKey) {
    try {
      const normalized = vapidKey.replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
      const decoded = Buffer.from(padded, 'base64');
      vapidDecodedLength = decoded.length;
      vapidFirstByte = decoded.length ? decoded[0].toString(16).padStart(2, '0') : 'empty';
    } catch {
      vapidFirstByte = 'decode-error';
    }
  }
  console.log('[YUKU] Web Push VAPID diagnostics:', {
    shellConfigured: Boolean(shellVapidKey),
    shellCharacters: shellVapidKey.length,
    viteLoadedConfigured: Boolean(vapidKey),
    viteLoadedCharacters: vapidKey.length,
    characters: vapidKey.length,
    decodedBytes: vapidDecodedLength,
    firstByte: vapidFirstByte,
  });
  return {
    plugins: [react(), tailwindcss(), bundleModuleReport],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
