/** 整頁接起來玩：一輪一輪起霧、手亂碰、步子亂調，字和斗笠都要在看得到的地方 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pt } from '../../paper/pen';
import type { Rect } from './gradient.draw';
import { NOSE, inPlace, placeOf, type Place } from './gradient';

// jsdom 沒有 canvas、沒有版面：量字就當一個字一格寬
let screen = { w: 1280, h: 748, margin: 371 };
const small = () => screen.w < 600;
const ctx = new Proxy({} as Record<string | symbol, unknown>, {
  get: (o, k) =>
    k in o ? o[k]
    : k === 'measureText' ? (t: string) => ({ width: [...t].length * parseFloat(String(o.font ?? '20')) })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
    : k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
    : k === 'createRadialGradient' ? () => ({ addColorStop() {} })
    : () => {},
  set: (o, k, v) => ((o[k] = v), true),
});
HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
HTMLElement.prototype.animate = (() => {}) as never;
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
let still = false;
vi.stubGlobal('matchMedia', () => ({ get matches() { return still; }, addEventListener() {} }));
for (const [k, v] of [['clientWidth', () => screen.w], ['offsetWidth', () => screen.w], ['clientHeight', () => screen.h], ['offsetHeight', () => screen.h]] as const)
  Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: v });
HTMLElement.prototype.getBoundingClientRect = function () {
  if (this.matches('[data-margin]')) return new DOMRect(screen.w - screen.margin, 0, screen.margin || screen.w, screen.h);
  if (this.matches('.stage-tools')) return small() ? new DOMRect(8, screen.h - 55, 168, 44) : new DOMRect(18, screen.h - 60, 202, 44);
  return new DOMRect(0, 0, screen.w, screen.h);
};

// 只驗接線和版面，畫的東西全部跳過，才跑得快
vi.mock('./gradient.draw', async (load) => {
  const real = await load<typeof import('./gradient.draw')>();
  const skip = Object.keys(real).filter((k) => k.startsWith('draw')).map((k) => [k, () => {}]);
  return { ...real, ...Object.fromEntries(skip), hatchAll: () => [] };
});

interface Work {
  paper: { px(at: Pt): Pt };
  drop(x: number, y: number, eta?: number): void;
  stand(x: number, y: number): void;
  readonly state: { phase: string; pos: Pt; tag: string; down: number; scale: number; labels: { text: string; box: Rect }[]; hat: Rect; panels: Rect[] };
}
const { mountGradient } = await import('./gradient.mount');
const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const work = () => (window as unknown as { __work: Work }).__work;
const st = () => work().state;
const red = () => $('.quiz-say').textContent!;
const run = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
const fire = (type: string, [x, y]: Pt) => $('.paper-grip').dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'touch', bubbles: true, cancelable: true }));
/** 抓著斗笠，往角度 t 拉 far 單位再放手 */
const pull = (t: number, far: number) => {
  const { pos, scale } = st();
  const [x, y] = work().paper.px(pos);
  fire('pointerdown', [x, y]);
  fire('pointermove', [x + far * scale * Math.cos(t), y - far * scale * Math.sin(t)]);
  fire('pointerup', [x + far * scale * Math.cos(t), y - far * scale * Math.sin(t)]);
};
/** 每一步都往最陡的下坡踩，走到底 */
const downhill = async (far: number) => {
  let n = 0;
  for (; !st().tag.includes('到底了') && n < 20; n++) {
    pull(st().down, far);
    await run(0.7);
  }
  return n;
};

function open(size: typeof screen, reduced: boolean): void {
  [screen, still] = [size, reduced];
  document.body.innerHTML = `
    <div data-sheet><div id="stage" data-stage><div class="stage-tools"><button data-crowd hidden></button><button data-fog></button></div></div>
    <aside data-margin><p data-fell>還沒寫</p></aside></div>
    <section data-quiz="calculus-gradient"><ol>${'<li data-goal><span class="sr"></span></li>'.repeat(3)}</ol><p class="quiz-say"></p></section>`;
  mountGradient($('#stage'));
}
const DESK = { w: 1280, h: 748, margin: 371 };
const PHONE = { w: 390, h: 473, margin: 0 };

beforeEach(() => {
  history.replaceState(null, '', '?debug');
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('一輪一輪玩', () => {
  it('連玩五輪都走得到底、霧都會散，筆記寫的是這一輪掉在哪', async () => {
    open(DESK, false);
    const been: Place[] = [];
    for (let round = 0; round < 5; round++) {
      expect(await downhill([0.6, 0.35][round % 2]), `第 ${round + 1} 輪`).toBeLessThan(12);
      await run(4.5);
      const place = placeOf(st().pos);
      been.push(place);
      expect(st()).toMatchObject({ phase: 'map', tag: `你在${inPlace(place)}` });
      expect($('[data-fell]').textContent).toContain(place === '嘴巴' ? '掉進嘴巴' : `你只是掉在${inPlace(place)}而已`);
      expect($<HTMLButtonElement>('[data-crowd]').hidden).toBe(false);
      const fog = $<HTMLButtonElement>('[data-fog]');
      expect([fog.textContent, fog.disabled]).toEqual(['再起霧', false]);
      fog.click();
      await run(1.5);
      expect(st()).toMatchObject({ phase: 'fog', tag: '' });
      expect(fog.textContent).toBe('吹散霧');
    }
    expect(new Set(been)).toEqual(new Set(['眼窩', '嘴巴', '枕頭']));
  });

  it('到底之後手再去拉斗笠，霧照樣散', async () => {
    open(PHONE, false);
    await downhill(0.5);
    for (let i = 0; i < 4; i++) {
      pull(i, 0.5);
      await run(0.2);
    }
    await run(5);
    expect(st()).toMatchObject({ phase: 'map', tag: '你在眼窩裡' });
  });

  it('跨到一半就去抓斗笠，那一步照樣算數', async () => {
    open(DESK, false);
    for (let i = 0; i < 12 && !st().tag; i++) {
      pull(st().down, 0.45);
      await run(0.1);
      pull(0, 0);
      await run(0.6);
    }
    expect(st().tag).toContain('到底了');
  });

  it('照最陡的下坡走卻在谷底兩邊跳來跳去：會說步子太大，再跨就滑下去', async () => {
    open(DESK, false);
    work().stand(-3.62, 0.19);
    for (let i = 0; i < 4; i++) {
      pull(st().down, 0.3);
      await run(0.5);
    }
    expect(st().tag).toContain('一步太大');
    for (let i = 0; i < 3; i++) {
      pull(st().down, 0.3);
      await run(0.5);
    }
    await run(6);
    expect(st()).toMatchObject({ phase: 'map', tag: '你在枕頭上' });
  });
});

describe('放手讓他走', () => {
  const SCREENS = { 桌機: DESK, 大螢幕: { w: 1920, h: 1028, margin: 400 }, 小筆電: { w: 1024, h: 716, margin: 320 }, 手機: PHONE, 小手機: { w: 360, h: 360, margin: 0 }, 平板: { w: 820, h: 660, margin: 0 } };
  const meet = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;

  for (const [name, size] of Object.entries(SCREENS))
    it(`${name}：停在哪裡斗笠都看得到，字不蓋斗笠、不進面板`, async () => {
      open(size, true);
      $<HTMLButtonElement>('[data-fog]').click();
      await run(0.1);
      const said = new Set<string>();
      const bad: string[] = [];
      for (const eta of [0.03, 0.14, 0.5])
        for (let x = -3.6; x <= 3.61; x += 0.9)
          for (let y = -4.6; y <= 4.41; y += 0.6) {
            work().drop(x, y, eta);
            const { hat, labels, panels, pos } = st();
            const boxes = labels.map((l) => l.box);
            const all = [hat, ...boxes];
            const out = all.some((r) => r.x < 0 || r.y < 0 || r.x + r.w > size.w - size.margin || r.y + r.h > size.h);
            if (out || all.some((r, i) => [...panels, ...all.slice(i + 1)].some((q) => meet(r, q)))) bad.push(`${x.toFixed(1)}, ${y.toFixed(1)} η=${eta} → ${pos.map((v) => v.toFixed(2))} ${st().tag}`);
            said.add(st().tag);
          }
      expect(bad).toEqual([]);
      expect([...said].join()).toContain('滾到枕頭上了');
    });

  it('蓋了章還在玩，章會讓開', async () => {
    open(DESK, true);
    for (let i = 0; i < 3; i++) pull(st().down + Math.PI / 2, 0.4);
    $<HTMLButtonElement>('[data-fog]').click();
    await run(0.1);
    work().drop(0, 2.79);
    work().drop(NOSE[0] + 0.1, NOSE[1] - 0.4, 0.13);
    await run(0.5);
    expect($('[data-quiz]').classList.contains('passed')).toBe(true);
    expect($('.stage-stamp')).not.toBeNull();
    work().drop(2.4, -3.6, 0.03);
    await run(0.5);
    expect($('.stage-stamp')).toBeNull();
  });

  it('第三題：每走一次紅筆都重說，步子太大不會再叫人拉大', async () => {
    open(DESK, true);
    $<HTMLButtonElement>('[data-fog]').click();
    await run(0.1);
    const from: Pt = [NOSE[0] + 0.1, NOSE[1] - 0.4];
    work().drop(...from, 0.03);
    expect(red()).toBe('掉進鼻孔了。步子再大一點');
    work().drop(...from, 0.5);
    expect(red()).toContain('步子太大，跳過頭了');
    work().drop(1.6, 1.4, 0.03);
    expect(red()).toBe('');
    work().drop(...from, 0.03);
    work().drop(...from, 0.13);
    expect(st().tag).toBe('嘴巴，全臉最低');
    expect(red()).toBe('');
    expect([...document.querySelectorAll('[data-goal]')].map((g) => g.classList.contains('done'))).toEqual([false, false, true]);
  });
});
