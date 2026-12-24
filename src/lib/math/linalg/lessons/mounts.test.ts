import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hasStamp } from '../../paper';

/** 不畫的 canvas；減少動態效果打開，動畫直接到終點 */
const ctx = () => new Proxy({}, { get: (_, k) => (k === 'getImageData' ? () => ({ data: [] }) : () => {}), set: () => true });
HTMLCanvasElement.prototype.getContext = ctx as never;
class Watch { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', Watch);
vi.stubGlobal('IntersectionObserver', Watch);
vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }));
HTMLElement.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 900, bottom: 700, width: 900, height: 700 }) as DOMRect;
for (const [k, v] of [['clientWidth', 900], ['clientHeight', 700]] as const) Object.defineProperty(HTMLElement.prototype, k, { get: () => v });
HTMLElement.prototype.animate = (() => {}) as never;

const quizHtml = (id: string) => `<section data-quiz="${id}"><ol>${'<li data-goal><span class="sr"></span></li>'.repeat(3)}</ol><p class="quiz-say"></p></section>`;
const buttons = (...names: string[]) => names.map((n) => `<button data-do="${n}"></button>`).join('');
const done = () => [...document.querySelectorAll('[data-goal]')].map((g) => g.classList.contains('done'));
const say = () => document.querySelector('.quiz-say')!.textContent;
const flush = async (n = 300) => {
  for (let k = 0; k < n; k++) await Promise.resolve();
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});

describe('矩陣變換：整頁接得起來', () => {
  it('三題照順序做完會蓋章；橫著讀的人會被提醒', async () => {
    document.body.innerHTML = `<div data-sheet><div data-margin></div><div id="stage" data-stage></div></div>${buttons('pencil', 'undo', 'fresh', 'start')}${quizHtml('linalg-transform')}`;
    const { mountTransform } = await import('./transformMount');
    const w = mountTransform(document.querySelector<HTMLElement>('#stage')!, []);
    /** 紅的先放在左邊一格，再用方向鍵走到定位：真的經過「放手」 */
    const drop = (i: [number, number], [x, y]: [number, number]) => {
      w.grips[0].put(i);
      w.grips[1].put([x - 0.1, y]);
      w.grips[1].el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    };
    document.querySelector<HTMLElement>('[data-do="start"]')!.click();
    expect(w.state.step).toBe(0);
    drop([-1, 0], [0.5, 1]);
    expect(done()).toEqual([true, false, false]);
    await vi.advanceTimersByTimeAsync(1400);
    expect(w.state.step).toBe(1);
    drop([0.5, -1], [1, 0.5]);
    expect(say()).toContain('橫著讀');
    drop([0.5, 1], [-1, 0.5]);
    expect(done()).toEqual([true, true, false]);
    await vi.advanceTimersByTimeAsync(1400);
    drop([1, 0.5], [-1, -0.5]);
    expect(done()).toEqual([true, true, true]);
    expect(hasStamp('linalg-transform')).toBe(true);
  });
});

describe('矩陣組合：整頁接得起來', () => {
  it('照順序蓋對兩題，再對調一對沒差的章，蓋章', async () => {
    document.body.innerHTML = `<div data-sheet><div id="stage" data-stage></div></div>${buttons('glue', 'fresh', 'start')}${quizHtml('linalg-composition')}`;
    const { mountComposition } = await import('./compositionMount');
    const w = mountComposition(document.querySelector<HTMLElement>('#stage')!);
    const press = async (name: string) => {
      const b = [...document.querySelectorAll<HTMLElement>('.stamp-hands button')].find((el) => el.getAttribute('aria-label')!.startsWith(`印章${name}`))!;
      b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      await flush();
    };
    document.querySelector<HTMLElement>('[data-do="start"]')!.click();
    await press('「壓」');
    await press('「轉」');
    expect(say()).toContain('脖子短了');
    expect(w.state.said).toBe('脖子短了');
    document.querySelector<HTMLElement>('[data-do="fresh"]')!.click();
    await press('「轉」');
    await press('「壓」');
    expect(done()).toEqual([true, false, false]);
    for (const n of ['「翻」', '「轉」', '「壓」']) await press(n);
    expect(done()).toEqual([true, true, false]);
    for (const n of ['「翻」', '「壓」']) await press(n);
    expect(w.state.seq).toEqual(['翻', '壓']);
    const seal = [...document.querySelectorAll<HTMLElement>('.stamp-hands button')].find((el) => el.getAttribute('aria-label')!.startsWith('第 1 顆'))!;
    seal.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await flush();
    expect(w.state.seq).toEqual(['壓', '翻']);
    expect(w.state.said).toContain('一模一樣');
    expect(done()).toEqual([true, true, true]);
    expect(hasStamp('linalg-composition')).toBe(true);
  });
  it('黏完再蓋別的，「一顆抵兩顆」就擦掉；出題的時候黏好的章收起來', async () => {
    document.body.innerHTML = `<div data-sheet><div id="stage" data-stage></div></div>${buttons('glue', 'fresh', 'start')}${quizHtml('linalg-composition')}`;
    const { mountComposition } = await import('./compositionMount');
    const w = mountComposition(document.querySelector<HTMLElement>('#stage')!);
    const find = (name: string) => [...document.querySelectorAll<HTMLElement>('.stamp-hands button')].find((el) => !el.hidden && el.getAttribute('aria-label')!.startsWith(`印章${name}`));
    const press = async (name: string) => {
      find(name)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      await flush();
    };
    await press('「轉」');
    await press('「壓」');
    document.querySelector<HTMLElement>('[data-do="glue"]')!.click();
    await flush();
    expect(w.state).toMatchObject({ seq: ['壓轉'], said: '一顆抵兩顆' });
    await press('「翻」');
    expect(w.state).toMatchObject({ seq: ['壓轉', '翻'], said: '' });
    expect(find('「壓轉」')).toBeTruthy();
    document.querySelector<HTMLElement>('[data-do="start"]')!.click();
    expect(find('「壓轉」')).toBeUndefined();
    expect(find('「轉」')).toBeTruthy();
  });
});
