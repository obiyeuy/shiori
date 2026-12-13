import { afterEach, describe, expect, it, vi } from 'vitest';
import { subscribeReadingProgress } from '../../src/lib/components/public/reading-progress';

type Listener = (event: Event) => void;

describe('shared reading progress subscription', () => {
  const listeners = new Map<string, Set<Listener>>();
  const frames = new Map<number, FrameRequestCallback>();
  let frameId = 0;
  const body = { getBoundingClientRect: () => ({ top: 0, bottom: 1000 }) };
  const documentStub = { getElementById: (id: string) => (id === 'reading-body' ? body : null) };
  const visibleHost = () => ({ isConnected: true, getClientRects: () => [{}] });
  const hiddenHost = () => ({ isConnected: true, getClientRects: () => [] });

  afterEach(() => {
    vi.unstubAllGlobals();
    listeners.clear();
    frames.clear();
  });

  it('shares one scroll/resize pair and ignores hidden outlines', () => {
    const win = {
      scrollY: 0,
      innerHeight: 1000,
      getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
      addEventListener: (type: string, listener: Listener) => {
        const set = listeners.get(type) ?? new Set<Listener>();
        set.add(listener);
        listeners.set(type, set);
      },
      removeEventListener: (type: string, listener: Listener) => {
        listeners.get(type)?.delete(listener);
      },
      requestAnimationFrame: (callback: FrameRequestCallback) => {
        const id = ++frameId;
        frames.set(id, callback);
        return id;
      },
      cancelAnimationFrame: (id: number) => {
        frames.delete(id);
      }
    };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', documentStub);
    const visible: number[] = [];
    const hidden: Array<number | null> = [];
    const stopVisible = subscribeReadingProgress(visibleHost() as unknown as Element, (value) =>
      visible.push(value ?? -1)
    );
    const stopHidden = subscribeReadingProgress(hiddenHost() as unknown as Element, (value) => hidden.push(value));
    expect(listeners.get('scroll')?.size).toBe(1);
    expect(listeners.get('resize')?.size).toBe(1);
    expect(frames.size).toBe(1);
    const [id, callback] = [...frames.entries()][0];
    frames.delete(id);
    callback(0);
    expect(visible).toEqual([35]);
    expect(hidden).toEqual([null]);
    [...(listeners.get('scroll') ?? [])][0](new Event('scroll'));
    [...(listeners.get('scroll') ?? [])][0](new Event('scroll'));
    expect(frames.size).toBe(1);
    stopHidden();
    stopVisible();
    expect(listeners.get('scroll')?.size).toBe(0);
    expect(listeners.get('resize')?.size).toBe(0);
  });
});
