import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { K, MEASURE_GLSL, MOST, TINT_GLSL, decode, ember, measure, tint, type Sheet } from './burn';
import { DUST, Fire, mapSheet, reach } from './fire';
import { BAILOUT, PATIENCE, cardioid, escape, fateOf, inCardioid, type C } from './plane';
import { LAP, STOPS, TIMES, tour } from './tour';
import { PLACES, pieces } from './words';

const kind = (x: number, y = 0) => fateOf({ x, y }).kind;
const at = (turn: number, r: number) => cardioid(2 * Math.PI * turn, r);

describe('內外', () => {
  it('已知的點', () => {
    expect(kind(0)).toBe('whole');
    expect(kind(-1)).toBe('whole');
    expect(kind(0.3)).toBe('dust');
    // i 和 −2 在集合裡，但沒有內部
    expect(kind(0, 1)).toBe('thread');
    expect(kind(-2)).toBe('thread');
    // 1/4 是心形的尖端：在集合裡，剛好在邊界，走幾步都不會逃
    expect(kind(0.25)).toBe('unsure');
    expect(escape({ x: 0, y: 0 }, { x: 0.25, y: 0 }, 20000)).toBe(Infinity);
    expect(kind(0.2501)).toBe('dust');
    expect(kind(-2.0001)).toBe('dust');
  });

  it('週期對', () => {
    const period = (x: number, y: number) => (fateOf({ x, y }) as { period: number }).period;
    expect(period(0.1, 0.1)).toBe(1);
    expect(period(-1, 0.1)).toBe(2);
    expect(period(-0.1226, 0.7449)).toBe(3);
    expect(period(-1.7549, 0)).toBe(3);
    expect(period(-1.3, 0)).toBe(4);
  });

  it('家真的是家：繞一圈回到原地，而且會往內收', () => {
    for (const c of [at(0.2, 0.95), at(0.7, 0.6), { x: -1.1, y: 0.1 }, { x: -0.1226, y: 0.7449 }]) {
      const fate = fateOf(c);
      if (fate.kind !== 'whole') throw new Error('應該是連著的');
      let { x, y } = fate.at;
      for (let n = 0; n < fate.period; n++) [x, y] = [x * x - y * y + c.x, 2 * x * y + c.y];
      expect(Math.hypot(x - fate.at.x, y - fate.at.y)).toBeLessThan(1e-6);
      expect(fate.pull).toBeLessThan(1);
    }
  });

  it('主心形的參數式在邊界上：往內一點在裡面，往外一點不在心形裡，不動點的乘數長度是 r', () => {
    for (let i = 1; i < 40; i++) {
      const turn = i / 40;
      expect(inCardioid(at(turn, 0.999))).toBe(true);
      expect(inCardioid(at(turn, 1.001))).toBe(false);
      const { x, y } = at(turn, 1);
      const q = (x - 0.25) ** 2 + y * y;
      expect(q * (q + x - 0.25) - 0.25 * y * y).toBeCloseTo(0, 12);
      expect((fateOf(at(turn, 0.9)) as { pull: number }).pull).toBeCloseTo(0.9, 9);
    }
  });

  it('捷徑公式和真的一步一步走，答案一樣', () => {
    for (let i = 0; i < 400; i++) {
      const c = { x: -2 + ((i * 0.6180339) % 1) * 2.6, y: ((i * 0.7548776) % 1) * 1.2 };
      const fate = fateOf(c);
      expect(escape({ x: 0, y: 0 }, c, PATIENCE) === Infinity).toBe(fate.kind !== 'dust');
    }
  });
});

describe('裂開', () => {
  /** 「ν 比 ν(0) + k 大」的地方有幾塊 */
  const count = (c: C, k: number) => {
    const nu = escape({ x: 0, y: 0 }, c, 500);
    const [w, h, r] = [600, 600, reach(c)];
    const solid = Array.from({ length: w * h }, (_, i) => escape({ x: (((i % w) + 0.5) / w - 0.5) * 2 * r, y: ((Math.floor(i / w) + 0.5) / h - 0.5) * 2 * r }, c, Math.ceil(nu + k) + 12) > nu + k);
    let islands = 0;
    for (let i = 0; i < solid.length; i++) {
      if (!solid[i]) continue;
      islands++;
      const stack = [i];
      solid[i] = false;
      while (stack.length) {
        const p = stack.pop()!;
        // 斜著碰到也算連著：快掐斷的地方只剩一個像素寬
        for (const q of [p - 1, p + 1, p - w, p + w, p - w - 1, p - w + 1, p + w - 1, p + w + 1]) {
          if (!solid[q]) continue;
          solid[q] = false;
          stack.push(q);
        }
      }
    }
    return islands;
  };

  it('第一刀在 0，之後每一層都剛好變兩倍，和右下角寫的一樣', () => {
    for (const c of [at(0.298, 1.2), { x: 0.4, y: 0.4 }, { x: -0.6, y: 0.75 }]) {
      for (const k of [-0.4, 0.4, 1.4, 2.4]) expect([k, String(count(c, k))]).toEqual([k, pieces(k)]);
    }
  });

  it('跨出去就裂、回來就長好，溫度跟著走', () => {
    const fire = new Fire(at(0.3, 0.95));
    expect(fire.step(1 / 60, at(0.3, 0.96))).toBe(null);
    expect(fire.sheet(3, 500).edge).toBe(Infinity);
    const out = at(0.3, 1.07);
    expect(fire.step(1 / 60, out)).toBe('crack');
    expect(fire.sheet(3, 500).edge).toBeLessThan((fire.fate as { nu: number }).nu);
    for (let i = 0; i < 60 * 6; i++) expect(fire.step(1 / 60, out)).toBe(null);
    expect(fire.k).toBeGreaterThanOrEqual(DUST);
    expect(fire.sheet(3, 500).edge).toBe(Infinity);
    expect(fire.mood.heat).toBeLessThan(0.2);
    expect(fire.step(1 / 60, at(0.3, 0.95))).toBe('heal');
    for (let i = 0; i < 60 * 3; i++) fire.step(1 / 60, at(0.3, 0.95));
    expect(fire.grown).toBeGreaterThan(1000);
    expect(fire.mood.heat).toBeCloseTo(1, 2);
  });
});

it('外面拿著同一個 c 一直改，火也要發現', () => {
  const c = at(0.3, 0.95);
  const fire = new Fire(c);
  Object.assign(c, at(0.3, 1.07));
  expect(fire.step(1 / 60, c)).toBe('crack');
});

describe('自己走的路線', () => {
  it('每一站該連著的連著、該碎的碎', () => {
    STOPS.forEach(([, turn, r, dust], i) => {
      const { x, y } = tour(TIMES[i]);
      expect([turn, r, kind(x, y) === 'dust']).toEqual([turn, r, dust]);
    });
  });
  it('打開十秒內就碎一次、再長回來一次', () => {
    const seen: string[] = [];
    for (let t = 0; t < 10; t += 0.02) {
      const now = kind(tour(t).x, tour(t).y) === 'dust' ? 'dust' : 'whole';
      if (seen.at(-1) !== now) seen.push(now);
    }
    expect(seen).toEqual(['whole', 'dust', 'whole']);
  });
  it('接得起來，也不會忽然跳', () => {
    for (let t = 0; t < LAP + 1; t += 1 / 60) {
      const [a, b] = [tour(t), tour(t + 1 / 60)];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.012);
    }
  });
});

describe('地名', () => {
  it('兔子和飛機是連著的，樹枝只剩線', () => {
    const of = (name: string) => {
      const p = PLACES.find((place) => place.name === name)!;
      return kind(p.x, p.y);
    };
    expect([of('兔子'), of('飛機'), of('樹枝')]).toEqual(['whole', 'whole', 'thread']);
  });
});

describe('量和上色', () => {
  const plain: Sheet = { c: { x: 0, y: 0 }, center: { x: 0, y: 0 }, high: 3, tall: 600, limit: 300, edge: Infinity, hollow: false, home: { x: 0, y: 0 }, period: 1, pull: 0, grown: 1e4 };

  it('c = 0 的 Julia 是單位圓，距離估計要對得上', () => {
    for (const r of [1.02, 1.1, 1.4]) {
      const d = decode(measure(r * Math.cos(1), r * Math.sin(1), plain, 0.001)[1]) * plain.high;
      // 位勢估出來的距離 r·ln r，靠近時就是真的距離
      expect(d).toBeCloseTo(r * Math.log(r), 2);
    }
    expect(measure(0.7, 0.2, plain, 0.001)[0]).toBe(1);
  });

  it('碎完之後沒有剩下整塊的炭，還在裂的時候才有', () => {
    for (const c of [PLACES[2], at(0.3, 1.045), at(0.44, 1.045)]) {
      const fire = new Fire(c);
      fire.settle();
      const coal = () => {
        const s = fire.sheet(3, 60);
        let n = 0;
        for (let i = 0; i < 3600; i++) n += measure(((i % 60) / 60 - 0.5) * 3, (Math.floor(i / 60) / 60 - 0.5) * 3, s, 0.01)[0];
        return n;
      };
      expect(coal()).toBe(0);
      fire.k = 1;
      expect(coal()).toBeGreaterThan(10);
    }
  });

  it('地圖上黑的就是連著的', () => {
    const map = mapSheet(500, 500);
    for (const [x, y] of [[0, 0], [-1, 0], [0.3, 0.6], [-0.1226, 0.7449], [0.4, 0.4], [-1.5, 0.3]]) {
      expect([x, y, measure(x, y, map, 0.0001)[0] === 1]).toEqual([x, y, kind(x, y) === 'whole']);
    }
  });

  it('顏色都在範圍裡，透明度不會比顏色小（已乘透明度）', () => {
    for (let i = 0; i < 300; i++) {
      const mark = [i % 2, (i * 0.37) % 1, (i * 0.61) % 1, (i * 0.23) % 1] as [number, number, number, number];
      const out = tint(mark, { heat: (i % 7) / 5, ash: (i % 5) / 4 }, ember(i, i * 3, i / 9), 500);
      for (const v of out) expect(v >= 0 && v <= 1).toBe(true);
    }
  });
});

describe('著色器', () => {
  it('和 TypeScript 用同一組常數', () => {
    const has = (source: string, value: number) => expect(source).toContain(String(value));
    expect(K.bailout).toBe(BAILOUT);
    has(MEASURE_GLSL, K.bailout ** 2);
    has(MEASURE_GLSL, K.trap ** 2);
    has(MEASURE_GLSL, K.crowded);
    has(MEASURE_GLSL, Math.log2(Math.log(K.bailout)));
    has(MEASURE_GLSL, MOST);
    for (const source of [MEASURE_GLSL, TINT_GLSL]) for (const v of [K.near, K.span]) has(source, v);
    for (const v of [K.scorch, K.haze, K.char]) has(TINT_GLSL, v);
  });
  it('沒有漏填的東西，整數都補了小數點', () => {
    for (const source of [MEASURE_GLSL, TINT_GLSL]) {
      expect(source).not.toMatch(/undefined|NaN|Infinity|\$\{/);
      expect(source.match(/(?<![\w.\[-]|e-)\d+(?![\w.\]])/g)?.filter((n) => !['0', '2', String(MOST)].includes(n)) ?? []).toEqual([]);
    }
  });
  it('頁面底色就是紙的顏色', () => {
    const page = readFileSync('src/pages/math/julia.astro', 'utf8');
    // 離圖很遠的地方疊一層完全透明的，露出來的就是頁面底色；紙黃的底色寫在著色器裡
    const hex = page.match(/--shell-bg: #(\w{6})/)![1];
    const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const paper = TINT_GLSL.match(/vec4\(vec3\(([\d., ]+)\) \* \(keep/)![1].split(',').map(Number);
    rgb.forEach((v, i) => expect(v).toBeCloseTo(paper[i], 2));
  });
});
