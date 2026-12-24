/** 兩張紙真的動手：甲上跟著那一張走；示範先走過的格子，自己走到照樣算 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pt } from '../paper/pen';

// jsdom 沒有 canvas、沒有版面：給一張 900×700 的紙
const ctx = new Proxy({}, { get: () => () => ({ data: [], width: 10 }), set: () => true });
HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
for (const name of ['ResizeObserver', 'IntersectionObserver']) vi.stubGlobal(name, class { observe() {} disconnect() {} });
for (const [k, v] of Object.entries({ clientWidth: 900, clientHeight: 700 })) Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: () => v });
HTMLElement.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 900, 700);
/** 動畫：時間到就結束，和 setTimeout 用同一個時鐘 */
Element.prototype.animate = function (_: unknown, { duration }: { duration: number }) {
  const animation = { onfinish: null as null | (() => void) };
  setTimeout(() => animation.onfinish?.(), duration);
  return animation;
} as never;
const heard = vi.hoisted(() => [] as (string | undefined)[]);
vi.mock('@/lib/kit', async (real) => {
  const kit = await real<typeof import('@/lib/kit')>();
  return { ...kit, sound: { ...kit.sound, pluck: (_: unknown, o?: { id?: string }) => void heard.push(o?.id) } };
});
// 只看接線，不看畫面：每一幀都真的畫的話要跑四十秒
vi.mock('./draw', async (real) => ({ ...(await real<typeof import('./draw')>()), drawShow() {}, drawStrokes() {} }));
vi.mock('./wind', async (real) => ({ ...(await real<typeof import('./wind')>()), drawWind() {} }));

const frames = (seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) vi.advanceTimersByTime(1000 / 60);
};
const fire = (el: Element, type: string, [x, y]: Pt) =>
  el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'mouse', bubbles: true, cancelable: true }));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date'] });
  localStorage.clear();
  history.replaceState(null, '', '?debug');
  heard.length = 0;
});
afterEach(() => vi.useRealTimers());

describe('甲上', () => {
  const round = (rx: number, ry: number): Pt[] => Array.from({ length: 91 }, (_, i) => [450 + rx * Math.cos((i / 90) * 2 * Math.PI), 300 + ry * Math.sin((i / 90) * 2 * Math.PI)]);
  const zigzag: Pt[] = Array.from({ length: 36 }, (_, i) => [200 + i * 14, i % 2 ? 180 : 420]);
  const stamps = () => document.querySelectorAll('.stage-stamp:not(.away)').length;

  async function pass() {
    document.body.innerHTML = `<div class="score" data-stamp-for="fourier"></div>
      <div id="stage" data-stage>${['hint', 'label', 'wipe', 'film', 'send', 'know'].map((n) => `<button data-fx="${n}"></button>`).join('')}</div>
      <section data-quiz="fourier">${'<p data-goal><span class="sr"></span></p>'.repeat(3)}<p class="quiz-say"></p></section>`;
    const { mountDrawing } = await import('./mount');
    const { hasStamp } = await import('../paper');
    const { canvas } = mountDrawing(document.querySelector<HTMLElement>('#stage')!);
    /** 畫一筆，快轉到描完 */
    const draw = (line: Pt[]) => {
      fire(canvas, 'pointerdown', line[0]);
      line.slice(1).forEach((p) => fire(canvas, 'pointermove', p));
      fire(canvas, 'pointerup', line[line.length - 1]);
      (window.__work as { skip(): void }).skip();
      frames(0.3);
    };
    for (const line of [round(180, 180), round(230, 160), zigzag]) {
      expect(stamps()).toBe(0);
      draw(line);
    }
    expect(stamps()).toBe(1);
    /** 大章收掉，其他的都還在 */
    const gone = () => {
      frames(0.4);
      expect(stamps()).toBe(0);
      expect(document.querySelectorAll('[data-goal].done')).toHaveLength(3);
      expect(document.querySelector('.score canvas')).toBeTruthy();
      expect(hasStamp('fourier')).toBe(true);
    };
    return { canvas, draw, gone };
  }

  it('再動筆，大章就跟上一張一起淡掉，畫完也不會再冒出來', async () => {
    const { canvas, draw, gone } = await pass();
    fire(canvas, 'pointerdown', [300, 300]);
    fire(canvas, 'pointermove', [360, 300]);
    gone();
    fire(canvas, 'pointerup', [360, 300]);
    draw(round(180, 180));
    gone();
  });

  it('按「擦掉」也一樣', async () => {
    const { gone } = await pass();
    document.querySelector<HTMLElement>('[data-fx="wipe"]')!.click();
    gone();
  });
});

describe('第二張紙：找重心跑最遠的那一格', () => {
  const shown = () => document.querySelector('[data-note="found"]')!.classList.contains('shown');

  async function wind() {
    document.body.innerHTML = '<div id="wind"></div><p data-note="found"></p>';
    const { chainOf } = await import('./circles');
    const { DOODLES, fitInto } = await import('./doodles');
    const { loopOf } = await import('./path');
    const { mountWind } = await import('./windMount');
    const cat = chainOf(loopOf(fitInto(DOODLES[0], { x: [-8, 9.5], y: [-7.9, 7.9] })));
    mountWind(document.querySelector<HTMLElement>('#wind')!, cat);
    const grip = document.querySelector<HTMLElement>('.paper-grip')!;
    return { cat, grip, at: () => Number(grip.style.translate.split('px')[0]) };
  }
  /** 看示範走完整輪（6 段，每段 1.7 秒），停在 0 */
  const watch = () => {
    frames(6 * 1.7 + 0.3);
    expect(shown()).toBe(false);
    expect(heard).toEqual([]);
  };

  it('看完示範才拖：從 −10 拖到 10，說明出現也有聲音', async () => {
    const { grip, at } = await wind();
    watch();
    const y = 630;
    let x = at();
    fire(grip, 'pointerdown', [x, y]);
    for (const to of [-60, 960]) while (Math.abs(x - to) > 5) fire(grip, 'pointermove', [(x += Math.sign(to - x) * 5), y]);
    expect(shown()).toBe(true);
    expect(heard).toContain('found');
    fire(grip, 'pointerup', [x, y]);
  });

  it('看完示範才按方向鍵：走到最大的那一格就算', async () => {
    const { cat, grip } = await wind();
    watch();
    const { f } = cat.circles[0];
    for (let i = 0; i < Math.abs(f); i++) {
      expect(shown()).toBe(false);
      grip.dispatchEvent(new KeyboardEvent('keydown', { key: f > 0 ? 'ArrowRight' : 'ArrowLeft', bubbles: true, cancelable: true }));
      frames(0.3);
    }
    expect(shown()).toBe(true);
    expect(heard).toEqual(['found']);
  });

  it('只點一下紙讓示範停住，不算自己找到的', async () => {
    const { at } = await wind();
    frames(1.7 * 1.6);
    const before = at();
    document.querySelector('#wind canvas')!.dispatchEvent(new MouseEvent('click', { clientX: 5, clientY: 5, bubbles: true }));
    frames(0.5);
    expect(at()).not.toBe(before);
    expect(shown()).toBe(false);
    expect(heard).toEqual([]);
  });
});
