import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { best, Crayon, skill, WAX } from './crayon';
import { colorOf, DISTANCE, Film, fringe, HALF, intensity, single, spread, START, stripes, type Setup } from './optics';
import { aside, hint, kindOf, next, verdict, type Kind } from './words';

const both = START;
const watched: Setup = { ...START, watched: true };
const oneSlit: Setup = { ...START, right: false };
const shoot = (setup: Setup, n: number, seed = 3) => {
  const film = new Film(setup);
  const rng = createRng(seed);
  return Array.from({ length: n }, () => film.land(rng)!);
};
/** 條紋可見度：亮紋與暗紋的數量差，除以總和 */
const visibility = (ys: number[], setup: Setup) => {
  const near = (y: number) => ys.filter((v) => Math.abs(v - y) < 0.3).length;
  const light = near(0);
  const dark = near(fringe(setup) / 2);
  return (light - dark) / (light + dark);
};

describe('雙狹縫的光學', () => {
  it('條紋間距是 λL/d，預設剛好 4 mm，底片上 7 條', () => {
    expect(fringe(both)).toBeCloseTo(4, 9);
    expect(intensity(fringe(both), both) / single(fringe(both), both)).toBeCloseTo(4, 9);
    expect(intensity(fringe(both) / 2, both)).toBeCloseTo(0, 9);
    expect(stripes(both)).toBe(7);
    expect(stripes(watched)).toBe(1);
    expect(spread(both)).toBeCloseTo((500e-6 * DISTANCE) / 0.034, 9);
  });

  it('正中央：一條縫 1，記下走哪條 2，沒人知道 4；暗紋：1、2、0', () => {
    const dark = fringe(both) / 2;
    const e = single(dark, both);
    expect([oneSlit, watched, both].map((s) => intensity(0, s))).toEqual([1, 2, 4]);
    expect(intensity(dark, oneSlit)).toBeCloseTo(e, 12);
    expect(intensity(dark, watched)).toBeCloseTo(2 * e, 12);
    // 多開一條縫，反而比較暗
    expect(intensity(dark, both)).toBeLessThan(1e-12);
  });

  it('光沒有變多也沒有變少，只是換地方落：兩縫都開和記下走哪條一樣多，遮一條剩一半', () => {
    const total = new Film(both).light;
    expect(new Film(watched).light / total).toBeCloseTo(1, 1);
    expect(new Film(oneSlit).light / total).toBeCloseTo(0.5, 1);
    expect(new Film({ ...both, left: false, right: false }).land(createRng(1))).toBeNull();
  });

  it('打出來的條紋：不看有、看了沒有、遮一條也沒有', () => {
    expect(visibility(shoot(both, 20000), both)).toBeGreaterThan(0.9);
    expect(Math.abs(visibility(shoot(watched, 20000), both))).toBeLessThan(0.1);
    expect(Math.abs(visibility(shoot(oneSlit, 20000), both))).toBeLessThan(0.1);
  });

  it('單獨一顆猜不到：前十顆看不出條紋，每一格都可能', () => {
    const film = new Film(both);
    expect(Math.max(...film.chance)).toBeLessThan(0.005);
    expect(shoot(both, 2000).every((y) => Math.abs(y) <= HALF)).toBe(true);
  });

  it('縫距管條紋多密，縫寬管整團多寬，互不相干', () => {
    expect(fringe({ ...both, gap: 0.25 })).toBeCloseTo(2, 9);
    expect(spread({ ...both, gap: 0.25 })).toBe(spread(both));
    expect(fringe({ ...both, slit: 0.05 })).toBe(fringe(both));
    expect(fringe({ ...both, wavelength: 650 })).toBeGreaterThan(fringe({ ...both, wavelength: 450 }));
  });

  it('偵測燈左右各半，沒裝就問不出來', () => {
    const rng = createRng(9);
    const film = new Film(watched);
    const left = Array.from({ length: 4000 }, () => film.which(rng)).filter((s) => s === 'left').length;
    expect(Math.abs(left / 4000 - 0.5)).toBeLessThan(0.03);
    expect(new Film(both).which(rng)).toBeNull();
    expect(new Film(oneSlit).which(rng)).toBe('left');
  });

  it('顏色跟著波長走', () => {
    const [r1, , b1] = colorOf(430);
    const [r2, , b2] = colorOf(660);
    expect(b1).toBeGreaterThan(r1);
    expect(r2).toBeGreaterThan(b2);
  });
});

describe('蠟筆', () => {
  const column = (c: Crayon, x: number, rx = 0.02) => c.stroke(x, 0, x, 1, rx, 0.1);
  const score = (centers: number[], rx: number, setup = both) => {
    const c = new Crayon();
    for (const x of centers) column(c, 0.5 + x / (HALF * 2), rx);
    const ys = shoot(setup, 5000);
    const hit = ys.filter((y) => c.has((y + HALF) / (HALF * 2), 0.5)).length / ys.length;
    return { hit, area: c.area, skill: skill(hit, c.area, new Film(setup).chance), bands: c.bands() };
  };

  it('一枝只夠塗三分之一張，塗滿就畫不上去', () => {
    const c = new Crayon();
    let painted = true;
    for (let x = 0; x < 1; x += 0.01) painted = column(c, x);
    expect(painted).toBe(false);
    expect(c.area).toBeGreaterThan(WAX - 0.01);
    expect(c.area).toBeLessThanOrEqual(WAX + 0.001);
    c.clear();
    expect(c.left).toBe(1);
  });

  it('塗兩條（多數人會這樣猜）和閉著眼睛塗差不多，塗在條紋上才會高分', () => {
    const two = score([-6, 6], 0.08);
    expect(two.bands).toBe(2);
    expect(two.skill).toBeLessThan(0.35);
    const right = score([-8, -4, 0, 4, 8], 0.03);
    expect(right.bands).toBe(5);
    expect(right.skill).toBeGreaterThan(0.85);
    // 同樣塗五條，換成有偵測器的底片就不準了
    expect(score([-8, -4, 0, 4, 8], 0.03, watched).skill).toBeLessThan(0.6);
  });

  it('同一枝蠟塗得最巧能接到的光，永遠不輸亂塗', () => {
    for (const s of [both, watched, oneSlit]) for (const a of [0.1, 0.2, WAX]) expect(best(new Film(s).chance, a)).toBeGreaterThan(a);
  });
});

describe('講的話', () => {
  it('每一種擺法都有話講，而且條數是算出來的', () => {
    const kinds = new Map<Kind, Setup>([['both', both], ['watched', watched], ['single', oneSlit], ['none', { ...both, left: false, right: false }]]);
    for (const [kind, setup] of kinds) {
      expect(kindOf(setup)).toBe(kind);
      for (const bands of [0, 1, 2, 5]) expect(verdict({ setup, hit: bands ? 0.4 : null, area: 0.3, bands, skill: 0.2, seen: new Set() })).not.toMatch(/undefined|NaN/);
    }
    expect(verdict({ setup: { ...both, gap: 0.06 }, hit: 0.4, area: 0.3, bands: 2, skill: 0, seen: new Set() })).toContain(`${stripes({ ...both, gap: 0.06 })} 條`);
    expect(next(new Set(), 'single')).toContain('打開');
    expect(next(new Set<Kind>(['both']), 'both')).toContain('走哪條縫');
    expect(next(new Set<Kind>(['both', 'watched']), 'both')).toContain('鐵片');
    expect(next(new Set<Kind>(['both']), 'single')).toMatch(/鐵片拉開.*走哪條縫/);
    expect(next(new Set<Kind>(['both']), 'none')).not.toContain('走哪條縫');
    for (const n of [1, 30, 200, 3000]) expect(aside(n, both).length).toBeLessThan(28);
  });

  it('沒打過的底片不拿來比：先遮縫或先記下的人，不會讀到「剛才全黑的地方」', () => {
    const say = (setup: Setup, seen: Kind[]) => verdict({ setup, hit: null, area: 0, bands: 0, skill: 0, seen: new Set(seen) });
    for (const seen of [[], ['watched'], ['single']] as Kind[][]) {
      expect(say(oneSlit, seen)).not.toMatch(/剛才|全黑|反而/);
      expect(say(watched, seen)).not.toMatch(/剛才|不見/);
    }
    expect(say(oneSlit, ['both'])).toContain('反而比較暗');
    expect(say(watched, ['both'])).toContain('條紋不見了');
    // 倒過來走的人，等兩條都開的那張出來才講
    expect(say(both, [])).not.toMatch(/比較暗|這次/);
    expect(say(both, ['single'])).toContain('反而比較暗');
    expect(say(both, ['watched'])).toContain('沒有記下');
  });

  it('機器上亮的，就是紙條叫你去動的那個', () => {
    const all: Kind[] = ['both', 'watched', 'single'];
    for (let mask = 0; mask < 8; mask++) for (const now of all) {
      const hung = new Set(all.filter((_, i) => mask & (1 << i)));
      if (!hung.has(now)) continue;
      const lit = hint(hung, now);
      if (lit) expect(next(hung, now)).toMatch(lit === 'watch' ? /走哪條縫/ : /鐵片|縫都打開/);
      else expect(hung.size).toBe(3);
    }
  });
});
