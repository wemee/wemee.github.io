/** 點公式的 R，三根樹枝、紙轉過來前後，圖上都要有回應 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YELLOW, type Paper, type Pt } from '../../paper';
import type { BranchId } from './taylor';
import { place } from './taylor.draw';

// jsdom 沒有 canvas、沒有版面：記下這一格寫了哪些字、哪些筆畫是螢光筆
let screen = { w: 1280, h: 748, margin: 371 };
let frame: { texts: string[]; yellow: number } = { texts: [], yellow: 0 };
const ctx = new Proxy({} as Record<string | symbol, unknown>, {
  get: (o, k) =>
    k in o ? o[k]
    : k === 'clearRect' ? () => (frame = { texts: [], yellow: 0 })
    : k === 'fillText' ? (t: string) => frame.texts.push(t)
    : k === 'stroke' ? () => o.strokeStyle === YELLOW && frame.yellow++
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
    : () => {},
  set: (o, k, v) => ((o[k] = v), true),
});
HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
for (const name of ['ResizeObserver', 'IntersectionObserver']) vi.stubGlobal(name, class { observe() {} disconnect() {} });
vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }));
for (const [k, v] of [['clientWidth', () => screen.w], ['clientHeight', () => screen.h], ['offsetLeft', () => screen.w - 250]] as const)
  Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: v });
HTMLElement.prototype.getBoundingClientRect = function () {
  return this.matches('[data-margin]') ? new DOMRect(0, 0, screen.margin || screen.w, screen.h) : new DOMRect(0, 0, screen.w, screen.h);
};

const { mountTaylor } = await import('./taylor.mount');
const { linkParts } = await import('../../paper');

interface Work {
  paper: Paper;
  climb(id: BranchId): void;
  setN(n: number): void;
  moveTo(a: number): void;
  turn(t: number): void;
}
const work = () => (window as unknown as { __work: Work }).__work;
const run = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
/** 點一下公式的 R，看圖上多了什麼 */
const clickR = async () => {
  await run(0.04);
  const before = frame;
  document.querySelector<HTMLElement>('figure [data-part="R"]')!.click();
  await run(0.04);
  return {
    texts: frame.texts.filter((t) => !before.texts.includes(t)),
    yellow: frame.yellow - before.yellow,
    line: work().paper.hits.find((h) => h.part === 'R')?.points,
  };
};

let unlink = () => {};
beforeEach(() => {
  history.replaceState(null, '', '?debug');
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date'] });
  unlink = linkParts();
});
afterEach(() => (document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), unlink(), work().paper.destroy(), vi.useRealTimers()));

function open(size: typeof screen): void {
  screen = size;
  document.body.innerHTML = `
    <div data-sheet><div data-margin></div><div id="stage" data-stage>
      ${['wave', 'hill', 'flat'].map((id) => `<button data-branch="${id}"></button>`).join('')}
      <p data-read></p><div><button data-less></button><button data-more><b></b></button></div>
    </div></div>
    <figure><span data-part="R" role="button"></span></figure>
    <section data-quiz="x">${'<i data-goal><b class="sr"></b></i>'.repeat(2)}<p class="quiz-say"></p></section>`;
  mountTaylor(document.querySelector<HTMLElement>('#stage')!);
}

describe.each([['桌機', { w: 1280, h: 748, margin: 371 }], ['手機', { w: 390, h: 473, margin: 0 }]] as const)('點公式的 R（%s）', (_, size) => {
  beforeEach(() => open(size));

  // [樹枝, 肚子在哪, 貼幾張, 轉了多少, 圖上多出來的字]
  it.each([
    ['wave', 0, 5, 0, ['沒有柱子，R 無限大']],
    ['wave', 0, 5, 1, ['沒有柱子，R 無限大']],
    ['hill', 0, 5, 0, ['貼到最後，手就停在這兩條線', 'R＝1', 'R＝1']],
    ['hill', 0, 13, 0, ['柱子在紙的後面，抓黃點往下拉', 'R＝1', 'R＝1']],
    ['hill', 0, 13, 1, ['R＝1']],
    ['hill', 1, 13, 1, ['R＝1.41']],
    ['flat', 0, 9, 0, ['柱子就在腳下，R＝0']],
    ['flat', 0, 9, 1, ['柱子就在腳下，R＝0']],
    ['flat', 0.7, 9, 1, ['R＝0.7']],
  ] as const)('%s，掛在 %f，貼 %i 張，轉 %i', async (id, a, n, tilt, says) => {
    // 第一次碰到紙，示範會收掉、牠爬回 0，等牠爬完
    work().climb(id);
    work().setN(1);
    await run(0.04);
    work().setN(n);
    work().moveTo(a);
    work().turn(tilt);
    const { texts, yellow, line } = await clickR();
    expect(texts).toEqual(says);
    if (says[0] !== '柱子就在腳下，R＝0') expect(yellow).toBeGreaterThan(0);
    if (id === 'hill' && tilt) {
      // 線的另一頭在柱子上：x＝i 在畫面上的哪一條直線
      const [x] = place(work().paper, 1, 0, 0, 1);
      expect(line!.at(-1)![0]).toBeCloseTo(x, 6);
    }
    if (id === 'hill' && !tilt) expect(line!.map(([x]: Pt) => work().paper.inv([x, 0])[0])).toEqual([expect.closeTo(-1, 6), expect.closeTo(1, 6)]);
    // 再點一下就收起來
    document.querySelector<HTMLElement>('figure [data-part="R"]')!.click();
    await run(0.04);
    expect(frame.texts.filter((t) => t.includes('R'))).toEqual([]);
  });

  it.each([['hill', -0.76, 13], ['hill', 0.3, 13], ['flat', 0.8, 9], ['flat', -0.4, 9]] as const)('%s 掛在 %f，兩邊再擠，R 的數字也寫得出來', async (id, a, n) => {
    work().climb(id);
    work().setN(1);
    await run(0.04);
    work().setN(n);
    work().moveTo(a);
    work().turn(0);
    expect((await clickR()).texts).toContain(`R＝${id === 'hill' ? Math.hypot(a, 1).toFixed(2) : Math.abs(a)}`);
  });

  it('示範還在演、樹枝正在換、紙轉到一半，點下去也有', async () => {
    expect((await clickR()).texts).toEqual(['沒有柱子，R 無限大']);
    work().climb('hill');
    await run(0.1);
    expect(frame.texts).toContain('R＝1');
    work().setN(13);
    for (const t of [0.2, 0.49, 0.5, 0.8]) {
      work().turn(t);
      await run(0.04);
      expect(frame.texts, `轉到 ${t}`).toContain('R＝1');
    }
  });
});
