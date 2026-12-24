/** 手真的碰上去：照瀏覽器送事件的順序，第一下就要有反應。示範演到哪一刻被接走都一樣 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { even } from './riemann';

// jsdom 沒有 canvas、沒有版面：給一張假的紙，畫什麼都不管，只看狀態
const blank: unknown = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : blank), apply: () => blank, set: () => true });
HTMLCanvasElement.prototype.getContext = (() => blank) as never;
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
vi.stubGlobal('Path2D', class { constructor() { return blank as object; } });
for (const name of ['ResizeObserver', 'IntersectionObserver']) vi.stubGlobal(name, class { observe() {} disconnect() {} });
let [W, H] = [1280, 720];
for (const [k, v] of Object.entries({ clientWidth: () => W, clientHeight: () => H, offsetWidth: () => W, offsetHeight: () => H }))
  Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: v });
HTMLElement.prototype.getBoundingClientRect = () => new DOMRect(0, 0, W, H);
HTMLElement.prototype.setPointerCapture = () => {};

const { mountFtc } = await import('./ftc.mount');
const { mountWhale } = await import('./riemann.mount');
const { reveal } = await import('@/lib/math/paper');

/** 剪一刀是一串 await，要讓 Promise 也走 */
const frames = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
const fire = (el: Element, type: string, [x, y]: readonly number[], pointerType = 'mouse') =>
  el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, pointerType, bubbles: true, cancelable: true }));
/** 滑鼠按下去：先 pointerdown，焦點才從舊的抓點移到新的 */
const press = (el: HTMLElement, at: readonly number[]) => {
  fire(el, 'pointerdown', at);
  el.focus();
};
const stage = (inside: string) => {
  document.body.innerHTML = `<div data-quiz="x"><p class="quiz-say"></p><i data-goal><b class="sr"></b></i><i data-goal><b class="sr"></b></i></div><div data-sheet><div data-margin></div><div id="stage"><p data-said></p>${inside}</div></div>`;
  return document.querySelector<HTMLElement>('#stage')!;
};

beforeEach(() => vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date'] }));
afterEach(() => vi.useRealTimers());

describe('基本定理：把手和鴨子互換', () => {
  let page: ReturnType<typeof mountFtc>;
  const said = () => document.querySelector('[data-said]')!.textContent;
  const grips = () => [...document.querySelectorAll<HTMLElement>('.paper-grip')];
  const at = (who: 0 | 1) => {
    const r = page.rig();
    const { flow, level } = page.look.tank;
    return [r.tank, who ? r.floor - level * r.unit - 12 : r.zero - flow * r.unit];
  };
  /** 抓住、往上（負的是往下）拖 px、握著 seconds 秒 */
  const drag = async (who: 0 | 1, px: number, seconds: number) => {
    const [x, y] = at(who);
    press(grips()[who], [x, y]);
    fire(grips()[who], 'pointermove', [x, y - px]);
    await frames(seconds);
    return () => fire(grips()[who], 'pointerup', [x, y - px]);
  };
  beforeEach(async () => {
    [W, H] = [1280, 720];
    page = mountFtc(stage('<button data-mode="free">隨便玩</button><button data-mode="valve">考水龍頭</button><button data-mode="duck">考鴨子</button>'));
    await frames(0.1);
  });
  afterEach(() => page.paper.destroy());

  it.each([[0, 1], [1, 0]] as const)('先抓 %d 再抓 %d，來回換，每次第一下就動，放手就停', async (a, b) => {
    (await drag(a, 40, 0.1))();
    for (const [who, px] of [[b, 50], [a, -50], [b, -50], [a, 50]] as const) {
      const before = page.look.tank.time;
      const up = await drag(who, px, 0.3);
      expect(page.look.tank.time).toBeGreaterThan(before + 0.2);
      expect(said()).not.toContain('手放開');
      up();
      const stopped = page.look.tank.time;
      await frames(0.05);
      expect(page.look.tank.time).toBe(stopped);
      expect(said()).toContain('手放開');
    }
  });
  it('手還抓著，焦點卻跑掉了（切去別的視窗）：時間要停', async () => {
    await drag(0, 40, 0.1);
    grips()[0].blur();
    const stopped = page.look.tank.time;
    await frames(0.1);
    expect(page.look.tank.time).toBe(stopped);
  });
  it('滿了還一直推，會說怎麼繼續；玩夠把手放開，會叫他換抓鴨子', async () => {
    for (let i = 0; i < 270; i++) page.look.tank.valve(1.6);
    const up = await drag(0, 200, 2.3);
    expect(said()).toContain('往下推');
    up();
    expect(said()).toContain('換抓鴨子');
    (await drag(1, -60, 0.2))();
    expect(said()).toContain('再抓住');
  });
});

describe('基本定理：手機的把手推回「關」', () => {
  it('差 4px 就吸住，差 8px 還開著', async () => {
    [W, H] = [390, 472];
    const page = mountFtc(stage('<button data-mode="free">隨便玩</button>'));
    await frames(0.1);
    page.paper.touch();
    const r = page.rig();
    const grip = document.querySelector<HTMLElement>('.paper-grip')!;
    for (const [off, shut] of [[4, true], [-4, true], [8, false]] as const) {
      const from = [r.tank, r.zero - page.look.tank.flow * r.unit];
      press(grip, from);
      fire(grip, 'pointermove', [r.tank, r.zero - off]);
      await frames(0.3);
      expect(page.look.tank.flow === 0).toBe(shut);
      fire(grip, 'pointerup', [r.tank, r.zero - off]);
    }
    page.paper.destroy();
  });
});

describe('黎曼和：點鯨魚身上任何地方，剪一刀', () => {
  let page: ReturnType<typeof mountWhale>;
  const said = () => document.querySelector('[data-said]')!.textContent;
  const desk = () => document.querySelector('.desk')!;
  /** 手指點一下會滑個幾 px */
  const tap = async (x: number) => {
    fire(desk(), 'pointerdown', [x, 300], 'touch');
    fire(desk(), 'pointermove', [x + 6, 300], 'touch');
    fire(desk(), 'pointerup', [x + 6, 300], 'touch');
    await frames(0.35);
  };
  const open = async () => {
    [W, H] = [390, 472];
    page = mountWhale(stage(`<div class="tally"></div>${['count', 'gap', 'sign', 'ledger', 'over', 'under'].map((n) => `<b data-${n}></b>`).join('')}<button data-halve></button><button data-mend></button><button data-fresh></button>`));
    await frames(0.05);
  };
  const px = (x: number) => page.paper.px([x, 0])[0];
  beforeEach(open);
  afterEach(() => page.paper.destroy());

  it('示範演到任何一刻接手，第一下都是剪開，還會說接下來玩什麼', async () => {
    const seen = new Set<number>();
    for (const t of [0.5, 2.3, 3.9, 5, 7.2]) {
      page.paper.destroy();
      await open();
      await frames(t);
      const n = page.sheets().length;
      seen.add(n);
      // 剛好點在刀口上，是最容易弄錯的地方
      const cut = page.s.cuts[Math.floor(n / 3)] ?? page.s.cuts[0];
      await tap(px(cut));
      expect(page.sheets()).toHaveLength(n + 1);
      expect(said()).toMatch(n < 8 ? /還能剪|圖釘/ : /黃色圖釘/);
    }
    expect([...seen]).toEqual(expect.arrayContaining([2, 4, 8, 16]));
  });
  it('對半剪一次、兩次：先叫他再剪一次，看過誤差剩一半，才叫他推圖釘', async () => {
    const press = async () => {
      document.querySelector<HTMLElement>('[data-halve]')!.click();
      await frames(1.5);
    };
    page.paper.touch();
    page.s.cuts = even(8);
    page.lay();
    await press();
    expect(said()).toContain('再對半剪一次');
    await press();
    expect(page.sheets()).toHaveLength(32);
    expect(said()).toContain('黃色圖釘');
  });
  it('示範剪到一半去按「紅的剪去補」：剪刀自己回到尾巴後面，不會停在半路', async () => {
    await frames(1.7);
    const halfway = page.cutter.x;
    document.querySelector<HTMLElement>('[data-mend]')!.click();
    await frames(2);
    expect(halfway).toBeGreaterThan(3);
    expect(page.cutter.x).toBeCloseTo(2.35, 6);
  });
  it('拖刀口是搬；拖到撞上隔壁才黏回去，沒放手還拉得回來', () => {
    page.paper.touch();
    page.s.cuts = [3, 6, 9];
    page.lay();
    const drag = (type: string, x: number) => fire(desk(), type, [px(x), 300], 'touch');
    drag('pointerdown', 6);
    drag('pointermove', 7);
    expect(page.s.cuts[1]).toBeCloseTo(7, 6);
    drag('pointermove', 9.2);
    expect(page.s.cuts).toEqual([3, 9]);
    drag('pointermove', 8);
    expect(page.s.cuts).toHaveLength(3);
    drag('pointermove', 2.8);
    drag('pointerup', 2.8);
    expect(page.s.cuts).toEqual([3, 9]);
    expect(said()).toContain('還能剪 5 刀');
  });
  it('按著刀口慢慢挪 8px 是微調，不會多剪一刀', async () => {
    page.paper.touch();
    page.s.cuts = [3, 6, 9];
    page.lay();
    const at = px(6);
    fire(desk(), 'pointerdown', [at, 300], 'touch');
    await frames(0.25);
    fire(desk(), 'pointermove', [at + 5, 300], 'touch');
    fire(desk(), 'pointermove', [at + 8, 300], 'touch');
    fire(desk(), 'pointerup', [at + 8, 300], 'touch');
    await frames(0.35);
    expect(page.s.cuts).toHaveLength(3);
    expect(page.paper.px([page.s.cuts[1], 0])[0]).toBeCloseTo(at + 8, 6);
  });
  it('圖釘推過了還剪到第 9 張：會說拖刀口可以黏回去', async () => {
    page.paper.touch();
    reveal('pin');
    page.s.pin = 0.5;
    page.s.cuts = [0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4];
    page.lay();
    await tap(px(8));
    expect(page.sheets()).toHaveLength(9);
    expect(said()).toContain('黏回去');
  });
  it('窄到剪不下去的時候會說，不是沒反應', async () => {
    page.paper.touch();
    page.s.cuts = even(64);
    page.lay();
    await tap(200);
    expect(page.sheets()).toHaveLength(64);
    expect(said()).toContain('太窄');
  });
});
