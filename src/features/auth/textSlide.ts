import { useLayoutEffect } from 'react';

/*
 * The sideways text slide between the home and sign-in pages (DECISIONS.md D-47): one of the two
 * animations the app has. Mark the texts with `data-slide`, in reading order.
 */

type Page = 'home' | 'signin';

let leaving: { page: Page; texts: HTMLElement[] } | null = null;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function play(element: HTMLElement, name: string, index: number, onEnd?: () => void) {
  const classes = ['motion-ok', 'text-slide', name];
  element.classList.add(...classes);
  if (index > 0) element.classList.add('text-slide-second');
  const finish = (event: AnimationEvent) => {
    if (event.target !== element) return;
    element.removeEventListener('animationend', finish);
    element.classList.remove(...classes, 'text-slide-second');
    onEnd?.();
  };
  element.addEventListener('animationend', finish);
}

/** A copy of the text at the same place on screen, because its page is about to be removed. */
function copyInPlace(element: HTMLElement): HTMLElement {
  const { left, top, width } = element.getBoundingClientRect();
  const copy = element.cloneNode(true) as HTMLElement;
  copy.setAttribute('aria-hidden', 'true');
  copy.removeAttribute('data-slide');
  Object.assign(copy.style, {
    position: 'fixed',
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    maxWidth: 'none',
    margin: '0',
    zIndex: '50',
    pointerEvents: 'none',
  });
  return copy;
}

/** Call in both pages. The new page is usable at once: only its texts move. */
export function useTextSlide(page: Page) {
  useLayoutEffect(() => {
    const texts = () => [...document.querySelectorAll<HTMLElement>('[data-slide]')];
    const from = leaving;
    leaving = null;

    if (from && from.page !== page && !reducedMotion()) {
      const forward = page === 'signin';
      from.texts.forEach((copy, index) => {
        document.body.append(copy);
        play(copy, forward ? 'text-out-left' : 'text-out-right', index, () => copy.remove());
      });
      texts().forEach((text, index) =>
        play(text, forward ? 'text-in-right' : 'text-in-left', index),
      );
    }

    return () => {
      leaving = { page, texts: texts().map(copyInPlace) };
      // Only for the page that is drawn in this same step: any other page gets no animation.
      queueMicrotask(() => {
        leaving = null;
      });
    };
  }, [page]);
}
