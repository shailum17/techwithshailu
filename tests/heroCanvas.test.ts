import { afterEach, expect, it, vi } from 'vitest';
import { startHeroCanvas } from '@/lib/heroCanvas';

afterEach(() => vi.unstubAllGlobals());

function setup(reduced = false) {
  const media = Object.assign(new EventTarget(), { matches: reduced });
  const page = Object.assign(new EventTarget(), { hidden: false });
  const viewport = Object.assign(new EventTarget(), { matchMedia: () => media });
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', viewport);

  let intersect: (visible: boolean) => void;
  const disconnect = vi.fn();
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      intersect = visible => callback([{ isIntersecting: visible }]);
    }
    observe = vi.fn();
    disconnect = disconnect;
  });
  let nextId = 0;
  const frames = new Map<number, () => void>();
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => {
    frames.set(nextId, fn);
    return nextId++;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  const resize = vi.fn();
  const draw = vi.fn();
  const stop = startHeroCanvas({} as HTMLCanvasElement, resize, draw);
  return {
    draw, resize, stop, disconnect, frames,
    view: (visible: boolean) => intersect(visible),
    hide(hidden: boolean) { page.hidden = hidden; page.dispatchEvent(new Event('visibilitychange')); },
    reduce(matches: boolean) { media.matches = matches; media.dispatchEvent(new Event('change')); },
    resizeWindow() { viewport.dispatchEvent(new Event('resize')); },
    tick() {
      expect(frames.size).toBe(1);
      const [[id, callback]] = [...frames];
      frames.delete(id);
      callback();
    },
  };
}

it('pauses outside the viewport and in hidden tabs, resuming a single loop', () => {
  const hero = setup();
  expect(hero.frames.size).toBe(0);
  hero.view(true);
  hero.view(true);
  hero.tick();
  hero.view(false);
  hero.resizeWindow();
  hero.resizeWindow();
  expect(hero.frames.size).toBe(0);
  expect(hero.resize).toHaveBeenCalledTimes(1);
  hero.hide(true);
  hero.view(true);
  expect(hero.frames.size).toBe(0);
  hero.hide(false);
  hero.tick();
  expect(hero.resize).toHaveBeenCalledTimes(2);
  expect(hero.draw).toHaveBeenCalledTimes(2);
  hero.hide(true);
  expect(hero.frames.size).toBe(0);
  hero.stop();
});

it('keeps a still frame for reduced motion and reacts to preference changes', () => {
  const hero = setup(true);
  hero.view(true);
  hero.view(false);
  hero.view(true);
  expect(hero.draw).toHaveBeenCalledTimes(1);
  hero.resizeWindow();
  expect(hero.draw).toHaveBeenCalledTimes(2);
  expect(hero.frames.size).toBe(0);
  hero.reduce(false);
  hero.tick();
  hero.reduce(true);
  expect(hero.frames.size).toBe(0);
  expect(hero.draw).toHaveBeenCalledTimes(3);
  hero.stop();
});

it('cancels frame zero and ignores callbacks after unmount', () => {
  const hero = setup();
  hero.view(true);
  const staleFrame = hero.frames.get(0)!;
  hero.stop();
  expect(hero.disconnect).toHaveBeenCalledOnce();
  staleFrame();
  hero.view(true);
  hero.resizeWindow();
  expect(hero.frames.size).toBe(0);
  expect(hero.draw).not.toHaveBeenCalled();
});
