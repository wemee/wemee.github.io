import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fitCanvas } from './canvas';

/** jsdom 沒有排版也沒有 canvas，用假的尺寸與 context 驗換算 */
let box = { width: 400, height: 300 };
let resized: () => void;
let dprChanged: () => void;
const ctx = {
  setTransform: vi.fn(), clearRect: vi.fn(), fillRect: vi.fn(), save: vi.fn(), restore: vi.fn(), fillStyle: '',
};

beforeEach(() => {
  box = { width: 400, height: 300 };
  vi.stubGlobal('devicePixelRatio', 3);
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) {
      resized = callback;
    }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('matchMedia', () => ({
    addEventListener: (_: string, callback: () => void) => (dprChanged = callback),
  }));
  const proto = HTMLCanvasElement.prototype;
  vi.spyOn(proto, 'getContext').mockReturnValue(ctx as never);
  vi.spyOn(proto, 'clientWidth', 'get').mockImplementation(() => box.width);
  vi.spyOn(proto, 'clientHeight', 'get').mockImplementation(() => box.height);
  vi.spyOn(proto, 'offsetWidth', 'get').mockImplementation(() => box.width);
  vi.spyOn(proto, 'offsetHeight', 'get').mockImplementation(() => box.height);
  vi.spyOn(proto, 'getBoundingClientRect').mockImplementation(
    () => ({ left: 10, top: 20, width: box.width, height: box.height }) as DOMRect,
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('fitCanvas', () => {
  it('倍率上限 2，尺寸用 CSS px', () => {
    const view = fitCanvas(document.createElement('div'));
    expect([view.width, view.height]).toEqual([400, 300]);
    expect([view.canvas.width, view.canvas.height]).toEqual([800, 600]);
    expect(ctx.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0);
    expect(view.point({ clientX: 110, clientY: 70 })).toEqual({ x: 100, y: 50 });
  });

  it('固定世界座標：等比置中，座標來回換算正確', () => {
    box = { width: 800, height: 300 };
    const view = fitCanvas(document.createElement('div'), { world: { width: 200, height: 100 } });
    expect(view.scale).toBe(3);
    // 左右各多 100 px，等於 33.3 個世界單位
    expect(view.bounds.x).toBeCloseTo(-100 / 3);
    expect(view.bounds.width).toBeCloseTo(800 / 3);
    const corner = view.point({ clientX: 10 + 100, clientY: 20 });
    expect(corner.x).toBeCloseTo(0);
    expect(corner.y).toBeCloseTo(0);
    const middle = view.point({ clientX: 10 + 400, clientY: 20 + 150 });
    expect(middle.x).toBeCloseTo(100);
    expect(middle.y).toBeCloseTo(50);
  });

  it('只有真的改變才回呼；收合成 0 時保留原尺寸', () => {
    const onResize = vi.fn();
    const view = fitCanvas(document.createElement('div'), { onResize });
    expect(onResize).not.toHaveBeenCalled();
    resized();
    expect(onResize).not.toHaveBeenCalled();
    box = { width: 0, height: 0 };
    resized();
    expect(onResize).not.toHaveBeenCalled();
    expect(view.width).toBe(400);
    box = { width: 390, height: 500 };
    resized();
    expect(onResize).toHaveBeenCalledTimes(1);
    expect([view.width, view.canvas.height]).toEqual([390, 1000]);
  });

  it('視窗換到不同倍率的螢幕會重設解析度', () => {
    const onResize = vi.fn();
    const view = fitCanvas(document.createElement('div'), { onResize });
    vi.stubGlobal('devicePixelRatio', 1);
    dprChanged();
    expect(view.canvas.width).toBe(400);
    expect(onResize).toHaveBeenCalledTimes(1);
  });

  it('給容器時自己建 canvas 並在 destroy 移除；給 canvas 就沿用', () => {
    const container = document.createElement('div');
    container.innerHTML = '<p>分數</p>';
    const view = fitCanvas(container);
    expect(container.firstElementChild).toBe(view.canvas);
    view.destroy();
    expect(container.querySelector('canvas')).toBeNull();

    const canvas = document.createElement('canvas');
    expect(fitCanvas(canvas).canvas).toBe(canvas);
  });
});
