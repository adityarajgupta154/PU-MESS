import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { tryRecoverFromStaleChunk } from '@/components/common/lazyWithRetry';
import './index.css';

// Recover once if Vite fails to preload a hashed JS chunk after a fresh deploy.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  tryRecoverFromStaleChunk();
});

// Purge legacy opaque Cloudinary runtime cache that could trap failed mobile/PWA loads.
if ('caches' in window) {
  void window.caches.delete('cloudinary-food-images-24h').catch(() => undefined);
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
