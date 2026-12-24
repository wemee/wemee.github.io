import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { light, linkParts, litPart, pin } from './light';
import { STAY, onReveal, quiz, reveal, revealed } from './notes';
import { type Pt, resample, wander } from './pen';
import { Plot, niceStep, num } from './plot';
import { award, hasStamp, rocDate, stamps } from './stamps';

/** 不畫的 canvas context：jsdom 沒有真的 canvas */
const ctx = () => new Proxy({}, { get: (_, k) => (k === 'getImageData' ? () => ({ data: [] }) : () => {}), set: () => true }) as CanvasRenderingContext2D;
HTMLCanvasElement.prototype.getContext = ctx as never;
vi.stubGlobal('matchMedia', () => ({ matches: true }));
const plot = (w = 800, h = 600) => new Plot(ctx()).fit(w, h, { x: [-4, 4], y: [-3, 3] });
const toLine = ([x, y]: Pt, [ax, ay]: Pt, [bx, by]: Pt) => Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / Math.hypot(bx - ax, by - ay);

describe('筆：看起來歪，量起來準', () => {
  it('抖動不會超過 wobble，而且真的有在抖', () => {
    const [a, b]: Pt[] = [[10, 20], [530, 210]];
    for (let seed = 0; seed < 40; seed++) {
      const { path } = wander([a, b], { wobble: 0.8, width: 3, taper: 0.5 }, seed);
      const off = path.map((p) => toLine(p, a, b));
      expect(Math.max(...off)).toBeLessThanOrEqual(0.8 + 1e-9);
      expect(Math.max(...off)).toBeGreaterThan(0.1);
    }
  });
  it('兩端剛好落在點上，箭頭指到的位置才算數', () => {
    const { path } = wander([[3, 4], [203.7, 91.2]], { wobble: 5, width: 3, taper: 0 }, 7);
    expect(path[0]).toEqual([3, 4]);
    expect(path.at(-1)).toEqual([203.7, 91.2]);
  });
  it('重新取樣不會掉頭尾，間隔平均', () => {
    const out = resample([[0, 0], [7, 0], [7, 30]], 5);
    expect(out[0]).toEqual([0, 0]);
    expect(out.at(-1)).toEqual([7, 30]);
    expect(resample([[1, 1]])).toEqual([[1, 1]]);
  });
});

describe('Plot：座標', () => {
  it('px 和 inv 互為反函數，y 向上', () => {
    const p = plot();
    for (const v of [[0, 0], [3.2, -1.7], [-4, 3]] as Pt[]) {
      const back = p.inv(p.px(v));
      expect(back[0]).toBeCloseTo(v[0], 9);
      expect(back[1]).toBeCloseTo(v[1], 9);
    }
    expect(p.px([0, 1])[1]).toBeLessThan(p.px([0, 0])[1]);
  });
  it('預設等比例而且整個 view 都看得到，free 才各自撐滿', () => {
    const p = plot(800, 300);
    expect(p.ux).toBe(p.uy);
    expect(p.box.x[0]).toBeLessThanOrEqual(-4);
    expect(p.box.y[1]).toBeCloseTo(3, 9);
    const f = new Plot(ctx()).fit(800, 300, { x: [0, 1], y: [0, 100], free: true });
    expect([f.ux, f.uy]).toEqual([800, 3]);
  });
  it('pad 會把圖推離紙邊筆記', () => {
    const p = new Plot(ctx()).fit(1000, 600, { x: [-1, 1], y: [-1, 1] }, { left: 400 });
    expect(p.px([0, 0])[0]).toBe(700);
  });
  it('fill 可以寫筆名，也可以寫色碼', () => {
    const used: string[] = [];
    const g = new Proxy({}, { get: () => () => {}, set: (_, k, v) => (k === 'fillStyle' && used.push(v), true) }) as CanvasRenderingContext2D;
    const p = new Plot(g).fit(100, 100, { x: [0, 1], y: [0, 1] });
    p.poly([[0, 0], [1, 0], [1, 1]], { fill: 'red', stroke: false });
    p.poly([[0, 0], [1, 0], [1, 1]], { fill: '#ffc61a', stroke: false });
    expect(used).toContain('#e2321f');
    expect(used).toContain('#ffc61a');
    expect(used).not.toContain('red');
  });
  it('碰得到線，線優先於面', () => {
    const p = plot();
    p.begin();
    p.area(() => 2, -3, 3, { part: '面' });
    p.line([-3, 1], [3, 1], { part: '線' });
    expect(p.hit(p.px([0, 1]))).toBe('線');
    expect(p.hit(p.px([0, 0.4]))).toBe('面');
    expect(p.hit(p.px([0, -2]))).toBe(null);
  });
  it('函數有斷點時不會連成一條直線', () => {
    const p = plot();
    const strokes: Pt[][] = [];
    p.ink = (points) => void strokes.push([...points]);
    p.curve((x) => 1 / x);
    expect(strokes).toHaveLength(2);
    expect(strokes[0].every(([x]) => x <= p.px([0, 0])[0])).toBe(true);
  });
  it('刻度與數字', () => {
    expect(niceStep(40, 26)).toBe(1);
    expect(niceStep(10, 26)).toBe(5);
    expect(niceStep(400, 26)).toBe(0.1);
    expect([num(-0.0001), num(0.1 + 0.2), num(-2.5), num(100), num(3, 0)]).toEqual(['0', '0.3', '−2.5', '100', '3']);
  });
});

describe('公式 ↔ 圖', () => {
  beforeEach(() => {
    document.body.innerHTML = '<b data-part="h">h</b><i data-part="h">高</i><u data-part="w">w</u>';
    linkParts();
  });
  const lit = () => [...document.querySelectorAll('.lit')].map((e) => e.tagName).join('');
  it('同名的一起亮，點了會釘住，Esc 放掉', () => {
    light('h');
    expect(lit()).toBe('BI');
    light(null);
    expect(lit()).toBe('');
    pin('w');
    light('h');
    expect(lit()).toBe('BI');
    light(null);
    expect(litPart()).toBe('w');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(litPart()).toBe(null);
  });
});

describe('甲上', () => {
  beforeEach(() => localStorage.clear());
  it('記第一次做出來的那天，存檔格式不能變', () => {
    expect(award('linalg-eigen', new Date(2026, 11, 24))).toBe(true);
    expect(award('linalg-eigen', new Date(2027, 0, 1))).toBe(false);
    expect(localStorage.getItem('wemee:math:stamps')).toBe('{"linalg-eigen":"2026-12-24"}');
    expect(hasStamp('linalg-eigen')).toBe(true);
  });
  it('存檔壞掉就當作沒有', () => {
    localStorage.setItem('wemee:math:stamps', '[1,2]');
    expect(stamps()).toEqual({});
  });
  it('日期用民國年', () => expect(rocDate('2026-12-24')).toBe('115.12.24'));
});

describe('筆記與挑戰', () => {
  it('筆記只寫一次，等它的人也只叫一次', () => {
    document.body.innerHTML = '<div data-note="k"><button class="note-hint"></button></div>';
    const fn = vi.fn();
    onReveal('k', fn);
    expect(revealed('k')).toBe(false);
    reveal('k');
    reveal('k');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.shown .note-hint')!.hasAttribute('hidden')).toBe(true);
  });
  it('全部打勾才蓋章；擦掉重來，紀錄還在', () => {
    localStorage.clear();
    document.body.innerHTML = `<section data-quiz="calculus-ftc">${'<p data-goal><span class="sr"></span></p>'.repeat(2)}<p class="quiz-say"></p></section>`;
    const q = quiz();
    q.check(0);
    expect(q.passed).toBe(false);
    q.check(0, false);
    q.check(1);
    expect(hasStamp('calculus-ftc')).toBe(false);
    q.check(0);
    expect(q.passed).toBe(true);
    expect(hasStamp('calculus-ftc')).toBe(true);
    q.reset();
    expect(q.passed).toBe(false);
    expect(hasStamp('calculus-ftc')).toBe(true);
  });
  describe('圖上的大章', () => {
    const page = `<div data-sheet><div id="one" data-stage></div></div>
      <div data-sheet><div id="two" data-stage></div><section data-quiz="calculus-ftc"><p data-goal><span class="sr"></span></p><p class="quiz-say"></p></section></div>`;
    const up = (at = document as ParentNode) => at.querySelectorAll('.stage-stamp:not(.away)').length;
    const two = () => document.querySelector<HTMLElement>('#two')!;
    const pass = () => {
      document.body.innerHTML = page;
      const q = quiz();
      q.check(0);
      return q;
    };
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it('蓋在題目那張紙的圖上，不是第一張；過一會兒自己讓開，紅勾和紀錄還在', () => {
      pass();
      expect(up(two())).toBe(1);
      expect(up(document.querySelector('#one')!)).toBe(0);
      vi.advanceTimersByTime(STAY - 50);
      expect(up()).toBe(1);
      vi.advanceTimersByTime(50);
      expect(up()).toBe(0);
      vi.advanceTimersByTime(300);
      expect(document.querySelector('.stage-stamp')).toBeNull();
      expect(document.querySelectorAll('.done')).toHaveLength(1);
      expect(hasStamp('calculus-ftc')).toBe(true);
    });
    it('手再碰到圖就提早讓開，但先讓人看清楚；方向鍵按著不放不算', () => {
      pass();
      two().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', repeat: true }));
      vi.advanceTimersByTime(1000);
      expect(up()).toBe(1);
      two().dispatchEvent(new Event('pointerdown'));
      vi.advanceTimersByTime(0);
      expect(up()).toBe(0);
      pass();
      two().dispatchEvent(new Event('pointerdown'));
      vi.advanceTimersByTime(300);
      expect(up()).toBe(1);
      vi.advanceTimersByTime(500);
      expect(up()).toBe(0);
    });
    it('換題自己叫 lift()；上一顆的計時不會收走下一顆', () => {
      const q = pass();
      vi.advanceTimersByTime(STAY - 100);
      q.lift();
      expect(up()).toBe(0);
      expect(q.passed).toBe(true);
      q.reset();
      q.check(0);
      vi.advanceTimersByTime(1000);
      expect(up()).toBe(1);
      q.stampAt([120, 80], 0.8);
      const { style } = document.querySelector<HTMLElement>('.stage-stamp:not(.away)')!;
      expect([style.left, style.top, style.scale]).toEqual(['120px', '80px', '0.8']);
    });
  });
  describe('老師的話捲出畫面，就在圖旁邊再寫一次', () => {
    let see: () => void;
    const slip = () => document.querySelector('.quiz-slip.on')?.textContent ?? '';
    const open = (options?: { echo: boolean }) => {
      document.body.innerHTML = `<div data-sheet><div data-stage></div><section data-quiz="calculus-ftc"><p data-goal><span class="sr"></span></p><p class="quiz-say"></p></section></div>`;
      return quiz(options);
    };
    /** 紙邊那一行在畫面上的哪裡 */
    const line = (top: number) => void (document.querySelector('.quiz-say')!.getBoundingClientRect = () => ({ top, bottom: top + 30 }) as DOMRect);
    beforeEach(() => {
      vi.useFakeTimers();
      vi.stubGlobal('IntersectionObserver', class {
        constructor(fn: (e: { isIntersecting: boolean }[]) => void) { see = () => fn([{ isIntersecting: true }]); }
        observe() {}
        disconnect() {}
      });
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    it('看過題目才寫；寫五秒，做到了馬上擦', () => {
      const q = open();
      line(-200);
      q.say('差一個');
      expect(slip()).toBe('');
      see();
      q.say('差兩個');
      expect(slip()).toBe('差兩個');
      vi.advanceTimersByTime(5000);
      expect(slip()).toBe('');
      q.say('差三個');
      q.check(0);
      expect(slip()).toBe('');
    });
    it('紙邊那一行看得到就不寫；課自己寫在圖上的也不寫', () => {
      const q = open();
      see();
      line(innerHeight - 100);
      q.say('差一個');
      expect(slip()).toBe('');
      line(innerHeight + 5);
      q.say('差兩個');
      expect(slip()).toBe('差兩個');
      open({ echo: false }).say('差一個');
      expect(document.querySelector('.quiz-slip')).toBeNull();
    });
  });
  it('紅筆的話：做到了就擦掉，蓋了甲上就不再寫，重來才恢復', () => {
    document.body.innerHTML = `<section data-quiz="calculus-ftc">${'<p data-goal><span class="sr"></span></p>'.repeat(2)}<p class="quiz-say"></p></section>`;
    const note = document.querySelector('.quiz-say')!;
    const q = quiz();
    q.say('還沒，再推');
    expect(note.textContent).toBe('還沒，再推');
    q.check(0);
    expect(note.textContent).toBe('');
    // 已經打勾的題目：沒做到又寫一句，再做到就擦掉，勾還在
    q.say('太多了');
    q.check(0);
    expect(note.textContent).toBe('');
    expect(document.querySelectorAll('.done')).toHaveLength(1);
    // 先 check 再 say，講另一題的話留著
    q.check(0);
    q.say('第二題還差一點');
    expect(note.textContent).toBe('第二題還差一點');
    q.check(1);
    expect(q.passed).toBe(true);
    q.say('還沒，再推');
    expect(note.textContent).toBe('');
    q.reset();
    q.say('還沒，再推');
    expect(note.textContent).toBe('還沒，再推');
    q.reset();
    expect(note.textContent).toBe('');
  });
});
