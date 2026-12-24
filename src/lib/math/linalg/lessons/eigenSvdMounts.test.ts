import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hasStamp } from '../../paper';

/** 不畫的 canvas；減少動態效果打開，動畫直接到終點 */
const ctx = () => new Proxy({}, {
  get: (_, k) => {
    if (k === 'createImageData') return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
    return k === 'getImageData' ? () => ({ data: [] }) : () => {};
  },
  set: () => true,
});
HTMLCanvasElement.prototype.getContext = ctx as never;
class Watch { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', Watch);
vi.stubGlobal('IntersectionObserver', Watch);
vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }));
HTMLElement.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 900, bottom: 700, width: 900, height: 700 }) as DOMRect;
for (const [k, v] of [['clientWidth', 900], ['clientHeight', 700]] as const) Object.defineProperty(HTMLElement.prototype, k, { get: () => v });
HTMLElement.prototype.animate = HTMLElement.prototype.scrollIntoView = (() => {}) as never;

const quizHtml = (id: string, n: number) => `<section data-quiz="${id}"><ol>${'<li data-goal><span></span><span class="sr"></span></li>'.repeat(n)}</ol><p class="quiz-say"></p></section>`;
const note = (...ids: string[]) => ids.map((id) => `<div data-note="${id}"></div>`).join('');
const press = (name: string) => document.querySelector<HTMLElement>(`[data-do="${name}"]`)!.click();
const done = () => [...document.querySelectorAll('[data-goal]')].map((g) => g.classList.contains('done'));
const say = () => document.querySelector('.quiz-say')!.textContent;
const shown = (id: string) => document.querySelector(`[data-note="${id}"]`)!.classList.contains('shown');
const key = (el: HTMLElement, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k }));

beforeEach(() => {
  localStorage.removeItem('wemee:math:stamps');
  vi.useFakeTimers();
});

describe('特徵向量：整頁接得起來', () => {
  it('四個鐘都只用方向鍵轉完、找完，蓋章', async () => {
    document.body.innerHTML = `<div data-sheet><div data-margin></div><div id="stage" data-stage><div class="shelf">${'<button><canvas></canvas></button>'.repeat(4)}</div><button data-do="done"></button></div></div>${note('turn', 'first', 'both', 'back', 'one', 'none')}${quizHtml('linalg-eigen', 4)}`;
    const { mountEigen } = await import('./eigenMount');
    const w = mountEigen(document.querySelector<HTMLElement>('#stage')!);
    const shelf = [...document.querySelectorAll<HTMLElement>('.shelf button')];
    press('done');
    expect(say()).toContain('還沒轉幾步');
    for (let n = 0; n < 4; n++) {
      shelf[n].click();
      await vi.advanceTimersByTimeAsync(600);
      for (let i = 0; i < 73; i++) key(w.tip.el, 'ArrowLeft');
      press('done');
      expect(done()[n]).toBe(true);
    }
    expect(shelf.map((b) => b.dataset.count)).toEqual(['2', '2', '1', '0']);
    for (const id of ['turn', 'first', 'both', 'back', 'one', 'none']) expect(shown(id)).toBe(true);
    expect(hasStamp('linalg-eigen')).toBe(true);
  });
  it('一牆鐘追到全部躺好；方鐘追不完', async () => {
    document.body.innerHTML = `<div data-sheet><div data-margin></div><div id="act2" data-stage><button data-do="swap"></button><button data-do="chase"></button></div></div>${note('same', 'stuck', 'nudge', 'never')}`;
    const { mountWall } = await import('./eigenWall');
    const w = mountWall(document.querySelector<HTMLElement>('#act2')!);
    const before = w.state.odd;
    expect(before).toBeGreaterThanOrEqual(0);
    for (let n = 0; n < 9; n++) {
      press('chase');
      await vi.advanceTimersByTimeAsync(1500);
    }
    expect(w.state.settled).toBe(true);
    expect(w.state.odd).toBe(before);
    expect(shown('stuck')).toBe(true);
    press('swap');
    for (let n = 0; n < 9; n++) press('chase');
    expect(w.state.settled).toBe(false);
    expect(shown('never')).toBe(true);
  });
});

describe('奇異值分解：整頁接得起來', () => {
  it('格子紙三題做完蓋章，畫不對會說為什麼', async () => {
    document.body.innerHTML = `<div data-sheet><div data-margin></div><div id="stage" data-stage><div class="stage-tools">${['main', 'photo', 'mode'].map((n) => `<button data-do="${n}"></button>`).join('')}<input type="file" data-do="file"></div></div></div><button data-do="start"></button><span data-out="tally"></span>${note('one', 'guess', 'all', 'rank', 'full')}${quizHtml('linalg-svd', 3)}`;
    const { mountSvd } = await import('./svdMount');
    const w = mountSvd(document.querySelector<HTMLElement>('#stage')!);
    /** 一筆畫完，和真的放手一樣會批改 */
    const stroke = (cells: [number, number][]) => { w.dab(cells); w.grade(); };
    const row = (i: number, from: number, to: number) => Array.from({ length: to - from }, (_, j): [number, number] => [i, from + j]);
    press('start');
    expect(w.state.board).toBe(true);
    stroke(row(3, 0, 5));
    expect(say()).toContain('至少塗 12 格');
    stroke(row(3, 5, 13));
    expect(done()).toEqual([true, false, false]);
    expect(shown('rank')).toBe(true);
    stroke(row(6, 2, 9));
    expect(done()).toEqual([true, true, false]);
    stroke(row(9, 4, 16));
    expect(say()).toContain('3 塊');
    stroke(row(12, 1, 3));
    expect(say()).toMatch(/圈起來的.*空的/);
    press('main');
    expect(w.state.filled).toBe(0);
    stroke(Array.from({ length: 16 }, (_, i): [number, number] => [i, i]));
    expect(w.state.total).toBe(16);
    expect(done()).toEqual([true, true, true]);
    expect(hasStamp('linalg-svd')).toBe(true);
    // 夾子用方向鍵一次走一塊
    expect(w.state.k).toBe(16);
    key(w.pin.el, 'ArrowLeft');
    expect(w.state.k).toBe(15);
  });
  it('十字用方向鍵也找得到，三步走到底', async () => {
    document.body.innerHTML = `<div data-sheet><div data-margin></div><div id="act2" data-stage></div></div>${note('cross', 'walk')}`;
    const { mountTurn } = await import('./svdTurn');
    const w = mountTurn(document.querySelector<HTMLElement>('#act2')!);
    expect(w.state.found).toBe(false);
    for (let n = 0; n < 18 && !w.state.found; n++) key(w.hands[0].el, 'ArrowLeft');
    expect(w.state.found).toBe(true);
    expect(w.state.angle).toBeCloseTo(90, 6);
    expect(shown('cross')).toBe(true);
    for (let n = 0; n < 40; n++) key(w.slide.el, 'ArrowRight');
    expect(w.state.at).toBe(3);
    expect(shown('walk')).toBe(true);
  });
});
