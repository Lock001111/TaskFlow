import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const basePath = process.env.VITE_BASE_PATH || '/';
  const pkg = JSON.parse(
    fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8')
  ) as {version?: string};
  const appVersion = process.env.VITE_APP_VERSION?.trim() || pkg.version || '1.2.15';
  const githubRepo = process.env.VITE_GITHUB_REPO?.trim() || '';
  return {
    base: basePath,
    define: {
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion),
      'import.meta.env.VITE_GITHUB_REPO': JSON.stringify(githubRepo),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: basePath,
          name: 'TaskFlow Pro — Smart Reminder & Sync',
          short_name: 'TaskFlow Pro',
          description:
            'Aplikasi pengingat tugas pintar dengan sinkronisasi cloud real-time, notifikasi push mendesak, integrasi Google Calendar, dan mode gelap.',
          theme_color: '#4f46e5',
          background_color: '#f8fafc',
          display: 'standalone',
          start_url: basePath,
          scope: basePath,
          icons: [
            {
              src: `${basePath}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${basePath}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${basePath}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Tambah Tugas Cepat',
              short_name: 'Tugas Cepat',
              description: 'Catat tugas baru atau pengingat secara instan',
              url: `${basePath}?action=quick-add`,
              icons: [{src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Fokus Hari Ini',
              short_name: 'Hari Ini',
              description: 'Lihat daftar fokus tugas hari ini',
              url: `${basePath}?view=myday`,
              icons: [{src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Kalender Jadwal',
              short_name: 'Kalender',
              description: 'Buka kalender bulanan dan Google Calendar',
              url: `${basePath}?view=calendar`,
              icons: [{src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png'}],
            },
          ],
          share_target: {
            action: `${basePath}?action=share`,
            method: 'GET',
            params: {
              title: 'title',
              text: 'text',
              url: 'url',
            },
          },
        },
        workbox: {
          importScripts: [`${basePath}sw-push.js`],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(
              path.join(distDir, 'version.json'),
              JSON.stringify(
                {
                  version: appVersion,
                  builtAt: new Date().toISOString(),
                  githubRepo,
                },
                null,
                2
              ),
              'utf8'
            );
          }
        },
      },
      {
        name: 'serve-live-version-manifest',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            if (urlPath === `${basePath}version.json` || urlPath === '/version.json') {
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
              res.end(
                JSON.stringify({
                  version: appVersion,
                  builtAt: new Date().toISOString(),
                  githubRepo,
                })
              );
              return;
            }
            next();
          });
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/firebase')) return 'firebase';
            if (id.includes('node_modules/exceljs')) return 'excel';
            if (id.includes('node_modules/jspdf')) return 'pdf';
          },
        },
      },
    },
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
