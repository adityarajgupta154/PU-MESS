import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Download, RefreshCw, Share, WifiOff, X } from 'lucide-react';
import { Button } from '@/components/ui';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const VISITS_KEY = 'pu_mess_visits_v1';
const DISMISS_KEY = 'pu_mess_install_dismissed_v1';
const AUTH_BLOCKED_PATHS = [
  '/login',
  '/verify',
  '/complete-profile',
  '/admin/login',
  '/auth/action',
];

function isAuthFlowPath(): boolean {
  if (typeof window === 'undefined') return false;
  return AUTH_BLOCKED_PATHS.some((prefix) => window.location.pathname.startsWith(prefix));
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return isIos && isSafari;
}

/**
 * Global PWA helper mounted once in App.tsx:
 * 1. "You are offline" banner when navigator.onLine is false.
 * 2. "New version available, Refresh" prompt when Workbox detects a new build.
 * 3. Custom Android/Chrome install banner (after 2nd visit, dismissible, remembered).
 * 4. Friendly iPhone Safari "Tap Share, then Add to Home Screen" instruction sheet.
 * Hidden automatically when already running in standalone installed mode.
 */
export function PwaPrompts() {
  const [offline, setOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [showIosSheet, setShowIosSheet] = useState(false);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (isStandaloneMode()) return;

    let dismissed = false;
    let visits = 1;
    try {
      dismissed = window.localStorage.getItem(DISMISS_KEY) === '1';
      const prev = Number(window.localStorage.getItem(VISITS_KEY) ?? '0');
      visits = prev + 1;
      window.localStorage.setItem(VISITS_KEY, String(visits));
    } catch {
      // Ignore storage errors
    }

    if (dismissed || visits < 2) return;

    if (isIosSafari()) {
      setShowIosSheet(true);
      return;
    }

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setShowInstallBanner(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  function dismissInstall() {
    setShowInstallBanner(false);
    setShowIosSheet(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }

  async function handleInstallClick() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    if (outcome === 'accepted') {
      setShowInstallBanner(false);
    } else {
      dismissInstall();
    }
  }

  return (
    <>
      {/* Live offline indicator */}
      {offline && (
        <div
          role="status"
          className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-warning px-4 py-2 text-xs font-semibold text-white pt-[max(0.5rem,env(safe-area-inset-top))]"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>You are offline — cached menus stay available.</span>
        </div>
      )}

      {/* New version available toast (never shown mid-auth or during onboarding forms) */}
      {needRefresh && !isAuthFlowPath() && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-2xl border border-burgundy-border bg-white px-4 py-3 lg:bottom-6 lg:right-6 lg:left-auto"
        >
          <span className="text-xs font-medium text-charcoal">New version available</span>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="primary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void updateServiceWorker(true)}
            >
              Refresh
            </Button>
            <button
              type="button"
              aria-label="Dismiss update notification"
              onClick={() => setNeedRefresh(false)}
              className="flex h-[36px] w-[36px] items-center justify-center rounded-lg text-charcoal-muted hover:bg-cream"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Android / Chrome custom install banner */}
      {showInstallBanner && !needRefresh && !isAuthFlowPath() && (
        <div className="fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-cream-border bg-white px-4 py-3 lg:bottom-6 lg:left-6 lg:right-auto">
          <div className="min-w-0">
            <p className="font-serif text-sm font-semibold text-charcoal">Install PU Mess Today</p>
            <p className="truncate text-xs text-charcoal-muted">
              Quick home-screen access on campus
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              size="sm"
              variant="primary"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={() => void handleInstallClick()}
            >
              Install
            </Button>
            <button
              type="button"
              aria-label="Dismiss install prompt"
              onClick={dismissInstall}
              className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-charcoal-muted hover:bg-cream"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* iPhone Safari Add to Home Screen sheet */}
      {showIosSheet && !needRefresh && !isAuthFlowPath() && (
        <div className="fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-2xl border border-cream-border bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <p className="font-serif text-sm font-semibold text-charcoal">
                Add PU Mess Today to Home Screen
              </p>
              <p className="inline-flex flex-wrap items-center gap-1 text-xs leading-relaxed text-charcoal-muted">
                Tap <Share className="inline h-3.5 w-3.5 text-burgundy" aria-label="Share" />{' '}
                <strong>Share</strong> in Safari, then <strong>Add to Home Screen</strong>.
              </p>
            </div>
            <button
              type="button"
              aria-label="Dismiss iPhone install hint"
              onClick={dismissInstall}
              className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl text-charcoal-muted hover:bg-cream"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
