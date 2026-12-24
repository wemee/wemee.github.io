import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TRIOS } from './trios';

/** 畫布什麼都不畫，只求每個呼叫都不會炸 */
const fakeContext = (canvas: HTMLCanvasElement) => new Proxy({ canvas } as Record<string, unknown>, {
  get: (own, key: string) => own[key] ?? (() => ({ width: 10, addColorStop() {}, setTransform() {} })),
  set: (own, key: string, value) => ((own[key] = value), true),
});

function page() {
  document.body.innerHTML = `
    <section id="opening"><div class="op-field"><div class="op-behind" inert><a><img><b></b></a><a><img><b></b></a><a><img><b></b></a></div>
      <svg class="op-name wide"></svg><svg class="op-name tall"></svg></div>
      <p class="op-say"></p><button class="op-again" hidden></button><button class="op-pause"></button><button class="op-sound"></button></section>`;
  return document.getElementById('opening')!;
}

beforeEach(() => {
  // reducedMotion() 只問一次就記住，不重載模組的話第二個案例會沿用前一個的答案
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) { return fakeContext(this) as never; });
  const box = { left: 0, top: 0, right: 1280, bottom: 610, width: 1280, height: 610, x: 0, y: 0 };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ ...box, toJSON: () => box });
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1280);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(610);
  class Watch { observe() {} disconnect() {} unobserve() {} }
  vi.stubGlobal('ResizeObserver', Watch);
  vi.stubGlobal('IntersectionObserver', Watch);
  history.replaceState(null, '', '/?debug');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
});

/** 整個開場接起來跑一次：開「減少動態」的人以前打完會卡在沒有門牌、沒有「再打一次」 */
it.each([false, true])('減少動態=%s：打到牆倒，門牌、再打一次、門都會出來，再打一次也走得通', async (reduced) => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduced-motion'), addEventListener() {} }));
  const { mountOpening } = await import('./stage');
  const root = page();
  mountOpening(root, Object.fromEntries(TRIOS.flat().map(({ id }) => [id, { title: id, href: `/${id}/` }])));
  const work = (window as never as { __work: { game: { mode: string }; almost(n: number): void } }).__work;
  const again = root.querySelector<HTMLButtonElement>('.op-again')!;
  const behind = root.querySelector<HTMLElement>('.op-behind')!;
  const run = (ms: number) => vi.advanceTimersByTime(ms);

  for (const round of [1, 2]) {
    work.almost(2);
    for (let i = 0; i < 200 && work.game.mode !== 'down'; i++) run(100);
    expect(work.game.mode, `第 ${round} 局`).toBe('down');
    run(1700);
    expect(root.dataset.mode).toBe('down');
    expect(again.hidden).toBe(false);
    expect(root.querySelector('.op-say')!.textContent).toMatch(/秒拆完/);
    run(1500);
    expect(behind.inert).toBe(false);
    again.click();
    expect(behind.inert).toBe(true);
    run(1200);
    expect(root.dataset.mode).toBe('auto');
  }
});
