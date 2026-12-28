import { readingProgress } from './reading-context';

type ProgressSubscriber = {
  host: Element;
  onProgress: (value: number | null) => void;
  onHeading?: (id: string | null) => void;
};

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
  const headings = body ? Array.from(body.querySelectorAll<HTMLElement>('h2[id], h3[id]')) : [];
  const active = activeHeading(
    headings.map((heading) => ({ id: heading.id, top: heading.getBoundingClientRect().top })),
    window.innerHeight * 0.25
  );
  for (const subscriber of subscribers) {
    if (!body || !rect || !isVisible(subscriber.host)) {
      subscriber.onProgress(null);
      subscriber.onHeading?.(null);
      continue;
    }
    subscriber.onProgress(
      readingProgress(
        window.scrollY + rect.top,
        window.scrollY + rect.bottom,
        window.scrollY + window.innerHeight * 0.35
      )
    );
    subscriber.onHeading?.(active);
  }
}

function schedule() {
  if (frame !== null) return;
  frame = window.requestAnimationFrame(update);
}

function onScroll() {
  schedule();
}

export function activeHeading(headings: readonly { id: string; top: number }[], threshold: number): string | null {
  let current = headings[0]?.id ?? null;
  for (const heading of headings) {
    if (heading.top > threshold) break;
    current = heading.id;
  }
  return current;
}

export function subscribeReadingProgress(
  host: Element,
  onProgress: (value: number | null) => void,
  onHeading?: (id: string | null) => void
) {
  const subscriber = { host, onProgress, onHeading };
  if (subscribers.size === 0) {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    document.addEventListener('load', onScroll, true);
  }
  subscribers.add(subscriber);
  schedule();
  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size === 0) {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('load', onScroll, true);
      if (frame !== null) {
        window.cancelAnimationFrame(frame);
        frame = null;
      }
    }
  };
}
