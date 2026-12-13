import { readingProgress } from './reading-context';

type ProgressSubscriber = { host: Element; onProgress: (value: number | null) => void };

const subscribers = new Set<ProgressSubscriber>();
let frame: number | null = null;

function isVisible(host: Element) {
  if (!host.isConnected) return false;
  const style = window.getComputedStyle(host);
  return style.display !== 'none' && style.visibility !== 'hidden' && host.getClientRects().length > 0;
}

function update() {
  frame = null;
  const body = document.getElementById('reading-body');
  const rect = body?.getBoundingClientRect();
  for (const subscriber of subscribers) {
    if (!body || !rect || !isVisible(subscriber.host)) {
      subscriber.onProgress(null);
      continue;
    }
    subscriber.onProgress(
      readingProgress(
        window.scrollY + rect.top,
        window.scrollY + rect.bottom,
        window.scrollY + window.innerHeight * 0.35
      )
    );
  }
}

function schedule() {
  if (frame !== null) return;
  frame = window.requestAnimationFrame(update);
}

function onScroll() {
  schedule();
}

export function subscribeReadingProgress(host: Element, onProgress: (value: number | null) => void) {
  const subscriber = { host, onProgress };
  if (subscribers.size === 0) {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
  }
  subscribers.add(subscriber);
  schedule();
  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size === 0) {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame !== null) {
        window.cancelAnimationFrame(frame);
        frame = null;
      }
    }
  };
}
