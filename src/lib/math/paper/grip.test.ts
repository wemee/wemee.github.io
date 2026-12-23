/** 手和抓點：示範不能躲開手，按在旁邊也要抓得到，方向鍵第一下就算數 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Paper as PaperType, Grip } from './paper';
import type { Pt } from './pen';

// jsdom 沒有 canvas、沒有版面：給一張 800×600 的紙，1 單位 = 100 px，原點在 (400, 300)
const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
for (const name of ['ResizeObserver', 'IntersectionObserver']) vi.stubGlobal(name, class { observe() {} disconnect() {} });
for (const [k, v] of Object.entries({ clientWidth: 800, clientHeight: 600, offsetWidth: 800, offsetHeight: 600 }))
  Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: () => v });
HTMLElement.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);

const { Paper, Trail } = await import('./paper');

let now = 0;
let paper: PaperType;
let tip: Grip;
/** 示範：每秒往右 3 單位（300 px），比手快 */
const run = (t: number) => tip.put([-3 + 3 * t, 0]);
const frames = (n: number) => {
  for (let i = 0; i < n; i++) vi.advanceTimersByTime(1000 / 60);
};
const canvas = () => paper.canvas;
const fire = (el: Element, type: string, [x, y]: Pt, init: PointerEventInit = {}) => {
  const e = new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'mouse', bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(e);
  return e;
};
const key = (k: string) => tip.el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const px = (): Pt => paper.px(tip.at);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date'] });
  document.body.innerHTML = '<div id="stage"></div>';
  paper = new Paper('#stage', { view: { x: [-4, 4], y: [-3, 3] }, pad: { top: 0, right: 0, bottom: 0, left: 0 }, draw() {} });
  tip = paper.grip({ at: [-3, 0], label: '點', step: 0.5 });
  now = performance.now();
});
afterEach(() => {
  paper.destroy();
  vi.useRealTimers();
});

describe('示範不躲開手', () => {
  it('滑鼠靠近就定住，離開再接著演', () => {
    paper.attract(run);
    frames(40);
    const [x, y] = px();
    fire(canvas(), 'pointermove', [x - 30, y], { buttons: 0 });
    const parked = tip.at[0];
    frames(30);
    expect(tip.at[0]).toBe(parked);
    fire(canvas(), 'pointermove', [x, y + 200], { buttons: 0 });
    frames(10);
    expect(tip.at[0]).toBeGreaterThan(parked + 0.3);
  });

  it('滑鼠慢半拍才到，再等一秒才按：還是抓得到', () => {
    paper.attract(run);
    frames(40);
    const seen = px();
    frames(15);
    fire(canvas(), 'pointermove', seen, { buttons: 0 });
    frames(60);
    fire(canvas(), 'pointerdown', seen);
    expect(tip.held).toBe(true);
    expect(px()[0]).toBeCloseTo(seen[0], 6);
  });

  it('鍵盤停在抓點上也定住', () => {
    paper.attract(run);
    frames(20);
    tip.el.focus();
    const parked = tip.at[0];
    frames(30);
    expect(tip.at[0]).toBe(parked);
  });

  it('手指慢了 0.25 秒：按在它剛剛的位置還是抓得到，點回到手指底下', () => {
    paper.attract(run);
    frames(40);
    const seen = px();
    frames(15);
    expect(px()[0] - seen[0]).toBeGreaterThan(60);
    fire(canvas(), 'pointerdown', seen, { pointerType: 'touch' });
    expect(tip.held).toBe(true);
    expect(px()[0]).toBeCloseTo(seen[0], 6);
    fire(tip.el, 'pointermove', [seen[0] + 50, seen[1] - 40]);
    expect(px()[0]).toBeCloseTo(seen[0] + 50, 6);
    expect(px()[1]).toBeCloseTo(seen[1] - 40, 6);
    fire(tip.el, 'pointerup', [seen[0] + 50, seen[1] - 40]);
    expect(tip.held).toBe(false);
  });

  it('停著的點，按在旁邊 30px 也抓得到，而且不會跳；50px 就不算，手機照常捲頁', () => {
    frames(2);
    const [x, y] = px();
    const touch = () => {
      const e = new Event('touchstart', { cancelable: true });
      canvas().dispatchEvent(e);
      return e.defaultPrevented;
    };
    fire(canvas(), 'pointerdown', [x + 50, y]);
    expect(tip.held).toBe(false);
    expect(touch()).toBe(false);
    fire(canvas(), 'pointerdown', [x + 30, y]);
    expect(tip.held).toBe(true);
    expect(touch()).toBe(true);
    expect(tip.at).toEqual([-3, 0]);
    fire(tip.el, 'pointermove', [x + 40, y]);
    expect(tip.at[0]).toBeCloseTo(-2.9, 9);
  });

  it('藏起來的點抓不到', () => {
    tip.show(false);
    frames(2);
    fire(canvas(), 'pointerdown', px());
    expect(tip.held).toBe(false);
  });
});

describe('建立抓點', () => {
  it('say 裡用到這個抓點自己也沒關係，下一幀才唸', () => {
    const b: Grip = paper.grip({ at: [1, 2], label: '另一個點', say: () => `高 ${b.at[1]}` });
    frames(2);
    expect(b.el.getAttribute('aria-valuetext')).toBe('高 2');
    expect(b.el.style.translate).toBe('500px 100px');
  });
});

describe('方向鍵', () => {
  it('第一下就算數，回彈看到 held 就讓開，焦點離開才放手', () => {
    // 和線代封面一樣：一有人碰就把沒被抓著的點拉回原位
    paper.onTouch(() => paper.play(() => void (tip.held || tip.put([0, 0]))));
    paper.attract(run);
    tip.el.focus();
    key('ArrowUp');
    frames(20);
    expect(tip.at[1]).toBe(0.5);
    for (let i = 0; i < 5; i++) key('ArrowUp');
    frames(20);
    expect(tip.at[1]).toBe(3);
    tip.el.blur();
    expect(tip.held).toBe(false);
    frames(2);
    expect(tip.at).toEqual([0, 0]);
  });
});

describe('Trail', () => {
  it('記得離開沒多久的地方，久了就忘', () => {
    const trail = new Trail();
    trail.add([0, 0], now);
    trail.add([100, 0], now + 1000);
    // 停在 (0,0) 一整秒才走，剛離開 0.3 秒
    expect(trail.distance([0, 0], now + 1300)).toBe(0);
    expect(trail.distance([0, 0], now + 1700)).toBe(100);
  });
});
