import { afterEach, describe, expect, it, vi } from 'vitest';
import { activeHeading, subscribeReadingProgress } from '../../src/lib/components/public/reading-progress';

type Listener = (event: Event) => void;

describe('shared reading progress subscription', () => {
  const listeners = new Map<string, Set<Listener>>();
  const frames = new Map<number, FrameRequestCallback>();
  let frameId = 0;
  const body = { getBoundingClientRect: () => ({ top: 0, bottom: 1000 }), querySelectorAll: () => [] };
  const documentStub = {
    getElementById: (id: string) => (id === 'reading-body' ? body : null),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  };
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

it('selects the section at the reading line including before the first and after the last heading', () => {
  expect(activeHeading([], 200)).toBeNull();
  const headings = [
    { id: '入门', top: -20 },
    { id: '重复-2', top: 180 },
    { id: '结束', top: 500 }
  ];
  expect(activeHeading(headings, -100)).toBe('入门');
  expect(activeHeading(headings, 200)).toBe('重复-2');
  expect(activeHeading(headings, 600)).toBe('结束');
});
