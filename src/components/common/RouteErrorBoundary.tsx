import { useState } from 'react';
import { useRouteError } from 'react-router-dom';
import { Home, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui';
import { ROUTES } from '@/lib/constants';
import { isChunkLoadError } from './lazyWithRetry';

/**
 * Branded error boundary for React Router routes.
 * Replaces the raw default "Unexpected Application Error!" screen and gives
 * mobile/PWA users a clean one-tap recovery after a new app deploy.
 */
export function RouteErrorBoundary() {
  const error = useRouteError();
  const isStaleChunk = isChunkLoadError(error);
  const [reloading, setReloading] = useState(false);

  async function handleHardReload() {
    setReloading(true);
    try {
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(
          keys
            .filter((key) => key.startsWith('workbox-precache'))
            .map((key) => window.caches.delete(key)),
        );
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((reg) => reg.update().catch(() => undefined)));
      }
    } catch {
      // Ignore cache/SW cleanup errors and still reload cleanly.
    }
    window.location.reload();
  }

  return (
    <main className="flex min-h-[100dvh] w-full items-center justify-center bg-[#F8F6F0] px-4 py-10">
      <div className="w-full max-w-md rounded-[24px] border border-[#EFE7DB] bg-white p-6 text-center shadow-[0_18px_46px_-18px_rgba(41,39,36,0.18)] sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-burgundy-soft text-burgundy">
          <RefreshCw className="h-6 w-6" aria-hidden="true" />
        </div>

        <h1 className="mt-4 font-serif text-2xl font-semibold text-charcoal">
          {isStaleChunk ? 'App updated — please reload' : 'Something went wrong'}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-charcoal-muted">
          {isStaleChunk
            ? 'A newer version of PU Mess Today was just published. Tap Reload to load the latest files without losing your login.'
            : 'This screen ran into a temporary issue. Reload to try again.'}
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Button
            variant="primary"
            className="min-h-[44px]"
            loading={reloading}
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void handleHardReload()}
          >
            Reload app
          </Button>
          <Button
            variant="secondary"
            className="min-h-[44px]"
            leftIcon={<Home className="h-4 w-4" />}
            onClick={() => {
              window.location.assign(ROUTES.dashboard);
            }}
          >
            Go home
          </Button>
        </div>
      </div>
    </main>
  );
}
