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
const { litPart } = await import('./light');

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

describe('方向鍵、磁吸、留白可以自己說了算', () => {
  it('step 給函式：回傳點就過去；自己處理完不回傳，move、end 都不叫', () => {
    const [move, end] = [vi.fn(), vi.fn()];
    let n = 3;
    const dial: Grip = paper.grip({
      at: [0, 0], label: '用幾個', move, end,
      step: ([dx, dy], big) => void (n = Math.min(Math.max(n + (dx || dy) * (big ? 10 : 1), 0), 20)),
    });
    const press = (el: Element, k: string, shiftKey = false) => {
      const e = new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(press(dial.el, 'ArrowUp')).toBe(true);
    expect(n).toBe(4);
    press(dial.el, 'ArrowLeft');
    press(dial.el, 'ArrowRight', true);
    expect(n).toBe(13);
    press(dial.el, 'End');
    expect(n).toBe(20);
    press(dial.el, 'Home');
    expect(n).toBe(0);
    expect(move).not.toHaveBeenCalled();
    expect(end).not.toHaveBeenCalled();
    const row = paper.grip({ at: [0, 0], label: '一格一格', move, end, step: ([dx], _, g) => [g.at[0] + dx * 2, 0] });
    press(row.el, 'ArrowRight');
    expect(row.at).toEqual([2, 0]);
    expect(move).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledTimes(1);
    // 一般的抓點不吃 Home、End，整頁照樣能捲
    expect(press(tip.el, 'End')).toBe(false);
  });
  it('lock 知道是拖、方向鍵，還是程式自己放的：磁鐵只吸拖的，方向鍵走得出去', () => {
    const by: string[] = [];
    const near: Grip = paper.grip({
      at: [0, 0], label: '磁鐵', step: 0.1,
      lock: ([x], how) => {
        by.push(how);
        return [how === 'drag' && Math.abs(x) < 0.3 ? 0 : x, 0];
      },
    });
    near.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(near.at[0]).toBeCloseTo(0.1, 9);
    fire(near.el, 'pointerdown', [410, 300]);
    fire(near.el, 'pointermove', [420, 300]);
    expect(near.at[0]).toBe(0);
    near.put([2, 0]);
    expect(by).toEqual(['put', 'key', 'drag', 'put']);
  });
  it('pad 給函式：每次重排都重問', () => {
    let top = 0;
    const el = document.body.appendChild(document.createElement('div'));
    const p = new Paper(el, { view: { x: [-4, 4], y: [-3, 3] }, pad: ({ w, h }) => ({ top, right: w - 800, bottom: h - 600, left: 0 }), draw() {} });
    const before = p.uy;
    top = 100;
    p.refit();
    expect(p.pad.top).toBe(100);
    expect(p.uy).toBeLessThan(before);
    p.destroy();
  });
});

describe('抓點挨在一起', () => {
  it('按到上面那顆的按鈕，但離另一顆比較近：拿到的是近的；按鍵盤才畫焦點框', () => {
    const over = paper.grip({ at: [-2.7, 0], label: '隔壁' });
    frames(2);
    // tip 在 100px，隔壁在 130px，按鈕各佔 48px，後加的蓋在上面
    const e = fire(over.el, 'pointerdown', [108, 300]);
    expect([tip.held, over.held]).toEqual([true, false]);
    expect(document.activeElement).toBe(tip.el);
    expect(tip.el.dataset.hand).toBe('');
    expect(e.defaultPrevented).toBe(false);
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    over.el.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    fire(tip.el, 'pointermove', [118, 300]);
    expect(tip.at[0]).toBeCloseTo(-2.9, 9);
    fire(tip.el, 'pointerup', [118, 300]);
    key('ArrowLeft');
    expect('hand' in tip.el.dataset).toBe(false);
    fire(over.el, 'pointerdown', [128, 300]);
    expect(over.held).toBe(true);
  });
});

describe('點圖釘住公式', () => {
  it('pins 說不要的時候，釘著的也放掉', () => {
    let pins = true;
    const el = document.body.appendChild(document.createElement('div'));
    const p = new Paper(el, { view: { x: [-4, 4], y: [-3, 3] }, pins: () => pins, draw: (q) => q.dot([0, 0], { part: 'dot', r: 20 }) });
    frames(2);
    const click = () => p.canvas.dispatchEvent(new MouseEvent('click', { clientX: 400, clientY: 300, bubbles: true }));
    click();
    expect(litPart()).toBe('dot');
    pins = false;
    click();
    expect(litPart()).toBeNull();
    p.destroy();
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
