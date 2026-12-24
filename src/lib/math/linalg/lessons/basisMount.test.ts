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

describe('換基底：整頁接得起來', () => {
  const wheel = '<span data-wheel><button data-by="-1"></button><output></output><button data-by="1"></button></span>';
  const page = async () => {
    document.body.innerHTML = `<div data-sheet><div id="stage" data-stage><button data-do="another" hidden></button><div class="writer" hidden>${wheel}${wheel}<button data-do="send"></button></div></div></div><button data-do="start"></button>${quizHtml('linalg-change-of-basis')}`;
    const { mountBasis } = await import('./basisMount');
    return mountBasis(document.querySelector<HTMLElement>('#stage')!);
  };
  const dial = (i: number, n: number) => {
    const b = document.querySelectorAll('[data-wheel]')[i].querySelector<HTMLElement>(`[data-by="${Math.sign(n)}"]`)!;
    for (let k = 0; k < Math.abs(n); k++) b.click();
  };

  it('只用鍵盤：照紙條戳是空的，她數完再戳才有糖', async () => {
    const w = await page();
    // 減少動態效果打開時一開頁就停在謎底，再傳一張才輪到你戳
    expect(w.state.phase).toBe('free');
    w.paper.touch();
    w.round(0);
    await vi.advanceTimersByTimeAsync(100);
    w.finger.put([1, 1]);
    key(w.finger.el, 'ArrowRight');
    key(w.finger.el, 'Enter');
    expect(w.state.words).toBe('空的');
    expect(w.state.candy).toBeNull();
    await vi.advanceTimersByTimeAsync(4000);
    expect(w.state.phase).toBe('again');
    key(w.finger.el, 'Enter');
    expect(w.state.candy).toEqual([1, 3]);
    await vi.advanceTimersByTimeAsync(1500);
    expect(w.state.phase).toBe('free');
  });

  it('三題：寫成自己的數字會被說；第三題要放手才算；最後蓋章', async () => {
    const w = await page();
    press('start');
    w.poke([2, -1]);
    expect(w.state.words).toContain('你的');
    w.poke([3, 3]);
    expect(done()).toEqual([true, false, false]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(w.state.phase).toBe('tell');
    dial(0, -1);
    dial(1, 2);
    press('send');
    await vi.advanceTimersByTimeAsync(1000);
    expect(w.state.words).toContain('你的數字');
    dial(1, -1);
    press('send');
    await vi.advanceTimersByTimeAsync(300);
    expect(done()).toEqual([true, true, false]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(w.state.phase).toBe('row');
    w.one.put([1.9, 1]);
    key(w.one.el, 'ArrowRight');
    expect(w.state.basis.b1).toEqual([2, 1]);
    expect(done()).toEqual([true, true, true]);
    expect(hasStamp('linalg-change-of-basis')).toBe(true);
  });

  it('第三題拉成第一個數字是 0：說清楚要的是第二個', async () => {
    const w = await page();
    w.paper.touch();
    w.askRow();
    w.two.put([1.9, 1]);
    key(w.two.el, 'ArrowRight');
    expect(w.state.words).toContain('第一個');
    expect(done()).toEqual([false, false, false]);
  });
});
