import { useEffect, useState } from 'react';

/**
 * Redraws the calling screen every minute, and when the app comes back to the foreground, so the
 * date, "Serving now" and upload windows stay right on a screen that is left open.
 */
export function useMinuteClock() {
  const [, setMinute] = useState(currentMinute);
  useEffect(() => {
    const update = () => {
      if (!document.hidden) setMinute(currentMinute());
    };
    const timer = window.setInterval(update, 10_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
}

function currentMinute() {
  return Math.floor(Date.now() / 60_000);
}
