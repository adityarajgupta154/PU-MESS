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

// Download the first page along with the app. A returning student skips the welcome page.
const { pathname } = window.location;
const firstPage = preloadPage(startedSignedIn && pathname === '/' ? '/dashboard' : pathname);

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found in index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Lets the intro curtain in index.html open.
void Promise.resolve(firstPage).then(() =>
  requestAnimationFrame(() => window.dispatchEvent(new Event('app-ready'))),
);
