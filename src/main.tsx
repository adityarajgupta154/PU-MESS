import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { preloadPage } from '@/app/pages';
import { tryRecoverFromStaleChunk } from '@/components/common/lazyWithRetry';
import { startedSignedIn } from '@/lib/firebase';
import './index.css';

// Recover once if Vite fails to preload a hashed JS chunk after a fresh deploy.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  tryRecoverFromStaleChunk();
});

// Purge legacy opaque/stale Workbox caches that could trap failed mobile/PWA loads.
if ('caches' in window) {
  void window.caches.delete('cloudinary-food-images-24h').catch(() => undefined);
  void window.caches.delete('cloudinary-food-images-v2-24h').catch(() => undefined);
  void window.caches.delete('cloudinary-food-images-v3-24h').catch(() => undefined);
  void window.caches.delete('daily-menus-cache').catch(() => undefined);
  void window.caches.delete('local-branding-images').catch(() => undefined);
  void window.caches.delete('google-fonts-cache').catch(() => undefined);
}

// A returning student goes straight to their page: download it along with the app.
if (startedSignedIn) {
  preloadPage(window.location.pathname === '/' ? '/dashboard' : window.location.pathname);
}

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found in index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
