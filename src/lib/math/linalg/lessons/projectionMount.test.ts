import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hasStamp } from '../../paper';

/** 不畫的 canvas；減少動態效果打開，動畫直接到終點。requestAnimationFrame 由假時鐘推著走 */
const ctx = () => new Proxy({}, { get: (_, k) => (k === 'getImageData' ? () => ({ data: [] }) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
HTMLCanvasElement.prototype.getContext = ctx as never;
class Seen {
  constructor(private readonly tell: (e: { isIntersecting: boolean }[]) => void) {}
  observe() {
    this.tell([{ isIntersecting: true }]);
  }
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
vi.stubGlobal('IntersectionObserver', Seen);
vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }));
HTMLElement.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 900, bottom: 700, width: 900, height: 700 }) as DOMRect;
for (const [k, v] of [['clientWidth', 900], ['clientHeight', 700]] as const) Object.defineProperty(HTMLElement.prototype, k, { get: () => v });
HTMLElement.prototype.animate = (() => {}) as never;

const quizHtml = (id: string) => `<section data-quiz="${id}"><ol>${'<li data-goal><span class="sr"></span></li>'.repeat(3)}</ol><p class="quiz-say"></p></section>`;
const done = () => [...document.querySelectorAll('[data-goal]')].map((g) => g.classList.contains('done'));
const press = (name: string) => document.querySelector<HTMLElement>(`[data-do="${name}"]`)!.click();
const key = (el: HTMLElement, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k }));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
});

describe('投影第一幕：整頁接得起來', () => {
  const page = async () => {
    document.body.innerHTML = `<div data-sheet><div data-margin></div><div id="stage" data-stage></div></div><button data-do="start"></button>${quizHtml('linalg-projection')}`;
    const { mountProjection } = await import('./projectionMount');
    return mountProjection(document.querySelector<HTMLElement>('#stage')!);
  };

  it('拉開迴紋針放手，它回到最近的地方', async () => {
    const w = await page();
    for (let k = 0; k < 8; k++) key(w.clip.el, 'ArrowLeft');
    expect(Math.abs(w.bead.at - w.state.foot)).toBeGreaterThan(0.5);
    await vi.advanceTimersByTimeAsync(1500);
    expect(w.bead.at).toBeCloseTo(w.state.foot, 5);
  });

  it('三題只用鍵盤也做得完，答錯會說哪裡錯，最後蓋章', async () => {
    const w = await page();
    press('start');
    await vi.advanceTimersByTimeAsync(300);
    key(w.square.el, 'ArrowRight');
    expect(done()).toEqual([false, false, false]);
    for (let k = 0; k < 80 && !done()[0]; k++) key(w.square.el, w.state.squareAt > w.state.foot ? 'ArrowLeft' : 'ArrowRight');
    expect(done()).toEqual([true, false, false]);
    await vi.advanceTimersByTimeAsync(1200);
    for (let k = 0; k < 80 && !done()[1]; k++) key(w.pin.el, 'ArrowLeft');
    expect(done()).toEqual([true, true, false]);
    await vi.advanceTimersByTimeAsync(1200);
    const { onRuler, TWINS } = await import('./projection');
    for (const h of [2.6, 0.7]) {
      const [x, y] = onRuler(w.state.turn, TWINS.shadow, h);
      w.pin.put([x - 0.1, y]);
      key(w.pin.el, 'ArrowRight');
    }
    expect(done()).toEqual([true, true, true]);
    expect(hasStamp('linalg-projection')).toBe(true);
  });
});

describe('投影第二幕：整頁接得起來', () => {
  it('扳歪放手會停在最小平方線；擦到剩三個點再變回來', async () => {
    document.body.innerHTML = '<div data-sheet><div id="act2" data-stage><button data-do="rub"></button></div></div>';
    const { mountFit } = await import('./projectionFitMount');
    const w = mountFit(document.querySelector<HTMLElement>('#act2')!);
    for (let k = 0; k < 10; k++) key(w.ends[0].el, 'ArrowUp');
    expect(w.state.bill).toBeGreaterThan(w.state.least + 1);
    await vi.advanceTimersByTimeAsync(1500);
    expect(w.state.bill).toBeCloseTo(w.state.least, 6);
    press('rub');
    await vi.advanceTimersByTimeAsync(500);
    expect(w.state.three).toBe(true);
    expect(w.state.bill).toBeCloseTo(6, 6);
    key(w.foot.el, 'ArrowLeft');
    await vi.advanceTimersByTimeAsync(1500);
    expect(w.state.bill).toBeCloseTo(6, 6);
    press('rub');
    await vi.advanceTimersByTimeAsync(500);
    expect(w.state.dots).toHaveLength(13);
  });
});
