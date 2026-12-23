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
        globIgnores: ['google*.html'],
        // Must be /index.html for SPAs — /offline.html causes Workbox to serve
        // the offline page on EVERY online route refresh!
        navigateFallback: '/index.html',
        // NEVER intercept Auth handlers, serverless APIs, hashed JS/CSS chunks, SEO files, or admin routes
        navigateFallbackDenylist: [
          /^\/__\//,
          /^\/api\//,
          /^\/admin/,
          /^\/auth\/action/,
          /^\/assets\//,
          /^\/google[a-z0-9]+\.html$/,
          /^\/robots\.txt$/,
          /^\/sitemap\.xml$/,
        ],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          // Never cache local /images/* in Workbox — let Vercel CDN + browser HTTP cache serve
          // pandas, logo, and campus background reliably with zero risk of poisoned SW entries.
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && url.pathname.startsWith('/images/'),
            handler: 'NetworkOnly',
          },
          // Never cache Firestore, Firebase Auth, Cloud Functions, App Check, /__/* or admin endpoints
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/api/') ||
              url.pathname.startsWith('/admin') ||
              url.pathname.startsWith('/__/') ||
              url.hostname.includes('firestore.googleapis.com') ||
              url.hostname.includes('identitytoolkit.googleapis.com') ||
              url.hostname.includes('securetoken.googleapis.com') ||
              url.hostname.includes('firebaseappcheck.googleapis.com') ||
              url.hostname.includes('cloudfunctions.net'),
            handler: 'NetworkOnly',
          },
          // Let Cloudinary's Cloudflare CDN + browser HTTP cache serve food images directly.
          // Avoids SW fetch/CSP traps and prevents caching broken opaque error responses.
          {
            urlPattern: ({ url }) => url.hostname === 'res.cloudinary.com',
            handler: 'NetworkOnly',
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
