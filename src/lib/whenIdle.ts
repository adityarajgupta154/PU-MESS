/** Runs work after the screen is drawn and the browser has nothing more urgent to do. */
export function whenIdle(task: () => void) {
  if ('requestIdleCallback' in window) window.requestIdleCallback(task, { timeout: 4000 });
  else setTimeout(task, 1500); // Safari
}
