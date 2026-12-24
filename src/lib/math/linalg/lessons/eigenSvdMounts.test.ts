import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hasStamp } from '../../paper';
import { slant } from './eigen';
import { fold } from './eigenDraw';

const photo = Uint8ClampedArray.from({ length: 96 * 96 * 4 }, (_, n) => {
  const [i, j] = [Math.floor(n / 384), (n >> 2) % 96];
  return 120 * (i >> 6) + 60 * ((i >> 4) % 2) * ((j >> 5) % 2) + (j >> 3) * 5;
});
/** 不畫的 canvas；減少動態效果打開，動畫直接到終點 */
const ctx = () => new Proxy({}, {
  get: (_, k) => {
    if (k === 'createImageData') return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
    // 96×96 的是照片取樣，給它一張三塊布的圖，拆得快
    return k === 'getImageData' ? (_x: number, _y: number, w: number) => ({ data: w === 96 ? photo : [] }) : () => {};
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

/** 圖載不載得到，由測試決定 */
let online = true;
vi.stubGlobal('Image', class {
  onload = () => {};
  onerror = () => {};
  naturalWidth = 96;
  naturalHeight = 96;
  set src(_: string) {
    const ok = online;
    queueMicrotask(() => (ok ? this.onload() : this.onerror()));
  }
});
beforeEach(() => void (online = true));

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
    // 蓋了章還能繼續撥：手一動、一換鐘，圖上那顆就收
    const stamps = () => document.querySelectorAll('.stage-stamp:not(.away)').length;
    expect(stamps()).toBe(1);
    key(w.tip.el, 'ArrowLeft');
    expect(stamps()).toBe(0);
    document.querySelector('#stage')!.append(Object.assign(document.createElement('canvas'), { className: 'stage-stamp' }));
    shelf[0].click();
    expect(stamps()).toBe(0);
  });
  it('紅筆的話在手機上照標點換行', () => {
    expect(fold('對，就兩條。換咕咕鐘。', 9)).toEqual(['對，就兩條。', '換咕咕鐘。']);
    expect(fold('還有沒轉過的地方，鉛筆線空著的那邊。', 9)).toEqual(['還有沒轉過的地方，', '鉛筆線空著的那邊。']);
    expect(fold('還沒轉幾步就交卷？', 9)).toEqual(['還沒轉幾步就交卷？']);
  });
  /** 躺在 ×3 那條線旁邊 15 度內的有幾個 */
  const lying = (wall: number[]) => wall.filter((t) => Math.abs(slant(t, Math.PI / 4)) < Math.PI / 12).length;
  it('一牆鐘追到全部躺好；方鐘追不完', async () => {
    document.body.innerHTML = `<div data-sheet><div data-margin></div><div id="act2" data-stage>${['swap', 'mess', 'chase'].map((n) => `<button data-do="${n}"></button>`).join('')}</div></div>${note('same', 'stuck', 'nudge', 'never')}`;
    const { mountWall } = await import('./eigenWall');
    const w = mountWall(document.querySelector<HTMLElement>('#act2')!);
    const before = w.state.odd;
    expect(before).toBeGreaterThanOrEqual(0);
    // 示範不能偷跑：第一次按之前，整面牆是亂的
    expect(w.state.count).toBe(0);
    expect(lying(w.state.wall)).toBe(0);
    for (let n = 0; n < 9; n++) {
      press('chase');
      await vi.advanceTimersByTimeAsync(1500);
    }
    expect(w.state.settled).toBe(true);
    expect(w.state.odd).toBe(before);
    expect(shown('stuck')).toBe(true);
    press('mess');
    await vi.advanceTimersByTimeAsync(1500);
    expect(w.state.count).toBe(0);
    expect(w.state.settled).toBe(false);
    expect(lying(w.state.wall)).toBe(0);
    expect(w.state.odd).toBeGreaterThanOrEqual(0);
    // 一直按不等它停，也會響
    const loud = w.state.rang;
    for (let n = 0; n < 9; n++) press('chase');
    expect(w.state.settled).toBe(true);
    expect(w.state.rang).toBe(loud + 1);
    press('swap');
    for (let n = 0; n < 9; n++) press('chase');
    expect(w.state.settled).toBe(false);
    expect(shown('never')).toBe(true);
  });
});

describe('奇異值分解：整頁接得起來', () => {
  const page = () => {
    document.body.innerHTML = `<div data-sheet><div data-margin></div><div id="stage" data-stage><div class="stage-tools">${['main', 'photo', 'mode'].map((n) => `<button data-do="${n}"></button>`).join('')}<input type="file" data-do="file"></div></div></div><button data-do="start"></button><span data-out="tally"></span>${note('one', 'guess', 'all', 'rank', 'full')}${quizHtml('linalg-svd', 3)}`;
  };
  const mount = async () => {
    page();
    const { mountSvd } = await import('./svdMount');
    const w = mountSvd(document.querySelector<HTMLElement>('#stage')!);
    await vi.advanceTimersByTimeAsync(0);
    return w;
  };
  type Page = Awaited<ReturnType<typeof mount>>;
  /** 用滑鼠從第一格拖到最後一格 */
  const pull = (w: Page, cells: [number, number][]) => {
    const { art } = w.layout;
    const go = (type: string, [i, j]: [number, number]) => w.paper.canvas.dispatchEvent(new PointerEvent(type, { clientX: art.x + ((j + 0.5) * art.w) / 16, clientY: art.y + ((i + 0.5) * art.h) / 16, pointerId: 1, button: 0, bubbles: true }));
    go('pointerdown', cells[0]);
    for (const c of cells) go('pointermove', c);
    go('pointerup', cells[cells.length - 1]);
  };

  it('格子紙三題做完蓋章，畫不對會說為什麼', async () => {
    const w = await mount();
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
    expect(document.querySelectorAll('.stage-stamp:not(.away)')).toHaveLength(1);
    key(w.pin.el, 'ArrowLeft');
    expect(w.state.k).toBe(15);
    expect(document.querySelectorAll('.stage-stamp:not(.away)')).toHaveLength(0);
  });
  it('甲上蓋在空的那個角；換成看圖就收掉', async () => {
    const w = await mount();
    const { style } = document.querySelector<HTMLElement>('#stage')!;
    for (const down of [true, false]) {
      press('start');
      w.dab([[3, 3], [3, 4], [6, 4]]);
      w.dab(Array.from({ length: 16 }, (_, i): [number, number] => [i, down ? i : 15 - i]));
      press('main');
      w.dab(Array.from({ length: 16 }, (_, i): [number, number] => [i, down ? i : 15 - i]));
      w.grade();
      const { art } = w.layout;
      expect(parseFloat(style.getPropertyValue('--stamp-left')) > art.x + 1).toBe(!down);
    }
    w.dab([]);
    const stamp = Object.assign(document.createElement('canvas'), { className: 'stage-stamp' });
    document.querySelector('#stage')!.append(stamp);
    press('mode');
    expect(stamp.classList.contains('away') || !stamp.isConnected).toBe(true);
  });
  it('從黑格拖到白格是接著塗；點一下、或整筆都在黑格上才擦', async () => {
    const w = await mount();
    press('start');
    const row = (from: number, to: number) => Array.from({ length: to - from }, (_, j): [number, number] => [7, from + j]);
    pull(w, row(2, 6));
    expect(w.state.filled).toBe(4);
    pull(w, row(5, 9));
    expect(w.state.filled).toBe(7);
    pull(w, row(3, 11));
    expect(w.state.filled).toBe(9);
    pull(w, [[7, 10]]);
    expect(w.state.filled).toBe(8);
    pull(w, row(4, 8));
    expect(w.state.filled).toBe(4);
  });
  it('去畫格子再回來，還是剛才那張、那一塊，格子紙也還在', async () => {
    const w = await mount();
    w.setK(2);
    press('mode');
    w.dab([[0, 0]]);
    const { filled } = w.state;
    online = false;
    press('mode');
    expect(w.state).toMatchObject({ board: false, k: 2, title: '挫屎勇' });
    press('main');
    expect(w.state.caption).toBe('挫屎勇，站長本人');
    press('mode');
    expect(w.state.filled).toBe(filled);
  });
  it('圖沒載到就清空，不會拿舊圖配新答案', async () => {
    const w = await mount();
    w.setK(2);
    press('main');
    online = false;
    press('main');
    await vi.advanceTimersByTimeAsync(0);
    expect(w.state).toMatchObject({ title: null, total: 0, caption: '圖沒載到，按換一張' });
    const { record } = w.state;
    key(w.pin.el, 'ArrowRight');
    expect(w.state.caption).toBe('圖沒載到，按換一張');
    online = true;
    press('main');
    await vi.advanceTimersByTimeAsync(0);
    expect(w.state).toMatchObject({ title: '蛋糕', caption: '', record });
  });
  it('十字用方向鍵也找得到，三步走到底', async () => {
    document.body.innerHTML = `<div data-sheet><div data-margin></div><div id="act2" data-stage></div></div>${note('cross', 'walk')}`;
    const { mountTurn } = await import('./svdTurn');
    const w = mountTurn(document.querySelector<HTMLElement>('#act2')!);
    expect(w.state.found).toBe(false);
    // 按住方向鍵掃過去不算
    for (let n = 0; n < 18; n++) w.hands[0].el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', repeat: true }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(w.state.on).toBe(false);
    expect(w.state.found).toBe(false);
    expect(shown('cross')).toBe(false);
    for (let n = 0; n < 18 && !w.state.found; n++) key(w.hands[0].el, 'ArrowLeft');
    expect(w.state.found).toBe(true);
    expect(w.state.angle).toBeCloseTo(90, 6);
    expect(shown('cross')).toBe(true);
    for (let n = 0; n < 40; n++) key(w.slide.el, 'ArrowRight');
    expect(w.state.at).toBe(3);
    expect(shown('walk')).toBe(true);
  });
});
