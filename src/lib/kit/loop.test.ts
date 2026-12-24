import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLoop as create, type Loop, type LoopOptions } from './loop';

/** 手動推進的 rAF */
let frames: Map<number, FrameRequestCallback>;
let clock: number;
let hidden: boolean;
let intersect: (visible: boolean) => void;
let loops: Loop[] = [];

/** 每個測試結束都要收掉，不然會繼續聽 document 的事件，干擾下一個 */
function createLoop(options: LoopOptions): Loop {
  const loop = create(options);
  loops.push(loop);
  return loop;
}

function advance(ms: number) {
  clock += ms;
  const due = [...frames.values()];
  frames.clear();
  for (const callback of due) callback(clock);
}
const run = (count: number, ms = 1000 / 60) => {
  for (let i = 0; i < count; i++) advance(ms);
};
const setHidden = (value: boolean) => {
  hidden = value;
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  frames = new Map();
  clock = 1000;
  hidden = false;
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++id, callback);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => frames.delete(handle));
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        intersect = (visible) => callback([{ isIntersecting: visible }]);
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
});
afterEach(() => {
  for (const loop of loops) loop.destroy();
  loops = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function make(options: Partial<LoopOptions> = {}) {
  const steps: number[] = [];
  const loop = createLoop({ update: (dt) => steps.push(dt), ...options });
  return { loop, steps };
}

describe('createLoop', () => {
  it('不管螢幕幾 Hz，一秒都跑 60 步，dt 固定', () => {
    for (const rate of [30, 60, 90, 120, 144, 240]) {
      const { loop, steps } = make();
      loop.start();
      advance(0);
      run(rate, 1000 / rate);
      expect(Math.abs(steps.length - 60), `${rate}Hz`).toBeLessThanOrEqual(1);
      expect(new Set(steps)).toEqual(new Set([1 / 60]));
      loop.destroy();
    }
  });

  it('60Hz 螢幕的時間戳在 16～17ms 抖動時，每一幀剛好一步', () => {
    const { loop, steps } = make();
    loop.start();
    advance(0);
    for (const ms of [16, 17, 17, 16, 17, 17]) {
      const before = steps.length;
      advance(ms);
      expect(steps.length - before).toBe(1);
    }
  });

  it('alpha 介於 0～1，120Hz 時落在兩步的中間', () => {
    const alphas: number[] = [];
    const { loop } = make({ render: (alpha) => alphas.push(alpha) });
    loop.start();
    advance(0);
    advance(1000 / 120);
    expect(alphas[1]).toBeCloseTo(0.5, 5);
    run(100, 7);
    expect(Math.min(...alphas)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...alphas)).toBeLessThanOrEqual(1);
  });

  it('分頁切走就停，回來不補跑，也不重複通知', () => {
    const onVisible = vi.fn();
    const { loop, steps } = make({ onVisible });
    loop.start();
    advance(0);
    run(3);
    setHidden(true);
    expect(frames.size).toBe(0);
    clock += 60_000;
    const before = steps.length;
    setHidden(false);
    advance(16);
    expect(steps.length).toBe(before);
    run(1);
    expect(steps.length).toBe(before + 1);
    expect(onVisible.mock.calls).toEqual([[false], [true]]);
  });

  it('主執行緒卡住 5 秒，回來一幀最多補 0.1 秒', () => {
    const { loop, steps } = make();
    loop.start();
    advance(0);
    advance(5000);
    expect(steps.length).toBeLessThanOrEqual(6);
  });

  it('元素離開畫面就停；暫停中回到畫面不會自己跑起來', () => {
    const { loop } = make({ element: document.body });
    loop.start();
    intersect(false);
    expect(frames.size).toBe(0);
    intersect(true);
    expect(frames.size).toBe(1);
    loop.pause();
    intersect(false);
    intersect(true);
    expect(frames.size).toBe(0);
    expect(loop.paused).toBe(true);
  });

  it('慢動作與快轉', () => {
    const { loop, steps } = make();
    loop.start();
    advance(0);
    loop.timeScale = 0.5;
    run(60);
    expect(steps.length).toBe(30);
    loop.timeScale = 4;
    run(10);
    expect(steps.length).toBe(70);
  });

  it('頓格：邏輯停住但畫面照畫，連續命中不累加', () => {
    const render = vi.fn();
    const { loop, steps } = make({ render });
    loop.start();
    advance(0);
    loop.freeze(100);
    loop.freeze(50);
    run(6);
    expect(steps.length).toBe(0);
    expect(render).toHaveBeenCalledTimes(7);
    run(2);
    expect(steps.length).toBeGreaterThanOrEqual(1);
  });

  it('暫停時單步；step(0) 只重畫', () => {
    const render = vi.fn();
    const { loop, steps } = make({ render });
    loop.step();
    loop.step(10);
    expect(steps.length).toBe(11);
    loop.step(0);
    expect(steps.length).toBe(11);
    expect(render).toHaveBeenLastCalledWith(1, 0);
  });

  it('在 update 裡暫停：同一幀剩下的步數不跑，也不留下多餘的迴圈', () => {
    let count = 0;
    const loop = createLoop({
      update() {
        count++;
        loop.pause();
      },
    });
    loop.start();
    advance(0);
    advance(100);
    expect(count).toBe(1);
    expect(frames.size).toBe(0);
  });

  it('在 update 裡重新開始，仍然只有一條迴圈', () => {
    const loop = createLoop({
      update() {
        loop.pause();
        loop.start();
      },
    });
    loop.start();
    advance(0);
    run(5);
    expect(frames.size).toBe(1);
  });

  it('某一幀拋錯，錯誤照樣丟出來，但下一幀繼續跑', () => {
    for (const where of ['update', 'render'] as const) {
      let steps = 0;
      let drawn = 0;
      let broken = false;
      const once = () => {
        if (broken) return;
        broken = true;
        throw new Error('壞了一幀');
      };
      const loop = createLoop({
        update: () => { steps++; if (where === 'update') once(); },
        render: () => { drawn++; if (where === 'render' && steps) once(); },
      });
      loop.start();
      advance(0);
      expect(() => advance(1000 / 60), where).toThrow('壞了一幀');
      expect(frames.size, where).toBe(1);
      run(30);
      expect(steps, where).toBe(31);
      expect(drawn, where).toBeGreaterThanOrEqual(31);
      loop.destroy();
    }
  });

  it('destroy 之後什麼事件都叫不動', () => {
    const { loop } = make();
    loop.start();
    loop.destroy();
    setHidden(true);
    setHidden(false);
    expect(frames.size).toBe(0);
  });
});
