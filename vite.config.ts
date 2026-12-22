import path from 'node:path';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // Never force-reload an open mobile tab or PWA mid-login when a new build deploys.
      // New versions wait safely until the student taps "Refresh" or reopens the app.
      registerType: 'prompt',
      includeAssets: [
        'favicon.ico',
        'offline.html',
        'icons/favicon-32.png',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/icon-maskable-512.png',
        'icons/apple-touch-icon.png',
      ],
      manifest: {
        name: 'PU Mess Today',
        short_name: 'Mess Today',
        description: "See today's food. Know before you eat.",
        start_url: '/dashboard',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#812F35',
        background_color: '#F8F6F0',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Keep precache small (code shell + fonts) so mobile updates don't drag 4+ MB of PNGs.
        // Local marketing images are cached smoothly at runtime via StaleWhileRevalidate below.
        globPatterns: ['**/*.{js,css,html,ico,woff2}'],
        // Must be /index.html for SPAs — /offline.html causes Workbox to serve
        // the offline page on EVERY online route refresh!
        navigateFallback: '/index.html',
        // NEVER intercept Auth handlers, serverless APIs, hashed JS/CSS chunks, or admin routes
        navigateFallbackDenylist: [
          /^\/api\//,
          /^\/admin/,
          /^\/auth\/action/,
          /^\/__/,
          /^\/assets\//,
        ],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          // Local branding images: fast runtime cache without bloating every SW precache update
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && url.pathname.startsWith('/images/'),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'local-branding-images',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 14 * 24 * 60 * 60,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          // Never cache Firebase Auth, serverless APIs, or private user/admin endpoints
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/api/') ||
              url.pathname.startsWith('/admin') ||
              url.hostname.includes('identitytoolkit.googleapis.com') ||
              url.hostname.includes('securetoken.googleapis.com') ||
              url.hostname.includes('firebaseappcheck.googleapis.com'),
            handler: 'NetworkOnly',
          },
          // Cloudinary food images: NetworkFirst with HTTP 200 only (never cache opaque status-0 errors!).
          // Renamed cache drops any previously poisoned opaque entries on installed PWAs.
          {
            urlPattern: ({ url }) => url.hostname === 'res.cloudinary.com',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'cloudinary-food-images-v2-24h',
              networkTimeoutSeconds: 6,
              expiration: {
                maxEntries: 40,
                maxAgeSeconds: 24 * 60 * 60, // 24 hours max (well under 72h deletion!)
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
          // Static Google Fonts assets
          {
            urlPattern: ({ url }) =>
              url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 30 * 24 * 60 * 60,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          // Public dailyMenus reads: NetworkFirst (skip private users/audit/reports)
          {
            urlPattern: ({ url }) =>
              url.hostname.includes('firestore.googleapis.com') &&
              url.pathname.includes('dailyMenus') &&
              !url.pathname.includes('users'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'daily-menus-cache',
              networkTimeoutSeconds: 4,
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 12 * 60 * 60,
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-motion': ['framer-motion'],
          'vendor-firebase': [
            'firebase/app',
            'firebase/auth',
            'firebase/firestore',
            'firebase/functions',
            'firebase/app-check',
          ],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
});
