import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import type { Pt } from '../paper/pen';
import { DOODLES, strokeOf } from './doodles';
import { boxOf, dimension, dist, gain, generations, grow, ratios, type Box } from './rule';
import { Show } from './show';
import { LONGEST, MOST, isStroke, reach, read, twins } from './stroke';

const KOCH: Pt[] = [[0, 0], [1 / 3, 0], [1 / 2, Math.sqrt(3) / 6], [2 / 3, 0], [1, 0]];
const lengthOf = (line: Float64Array) => {
  let sum = 0;
  for (let i = 2; i < line.length; i += 2) sum += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
  return sum;
};
const at = (line: Float64Array, i: number): Pt => [line[i * 2], line[i * 2 + 1]];

describe('換的規則', () => {
  it('科赫：每一代 4 倍的段數、4/3 倍的長度，頭尾一步都沒動', () => {
    for (let times = 0; times <= 7; times++) {
      const line = grow(KOCH, { times });
      expect(line.length / 2 - 1).toBe(4 ** times);
      expect(lengthOf(line)).toBeCloseTo((4 / 3) ** times, 9);
      expect(at(line, 0)).toEqual([0, 0]);
      expect(dist(at(line, 4 ** times), [1, 0])).toBeLessThan(1e-12);
    }
  });

  it('換一次就是那一筆自己；歪的、放大的底線也一樣', () => {
    const rule: Pt[] = [[2, 5], [3, 9], [-1, 7], [6, 1]];
    const line = grow(rule, { times: 1 });
    rule.forEach((p, i) => expect(dist(at(line, i), p)).toBeLessThan(1e-12));
    const deep = grow(rule, { times: 5 });
    expect(lengthOf(deep) / lengthOf(line)).toBeCloseTo(gain(ratios(rule)) ** 4, 6);
    expect(dist(at(deep, 3 ** 5), [6, 1])).toBeLessThan(1e-12);
  });

  it('自相似：第 i 份就是整張圖乘 rᵢ', () => {
    const rule: Pt[] = [[0, 0], [2, 3], [4, -1], [9, 1]];
    const whole = grow(rule, { times: 4 });
    const all = grow(rule, { times: 5 });
    ratios(rule).forEach((r, i) => {
      const part = grow(rule, { times: 4, from: [rule[i], rule[i + 1]] });
      expect(lengthOf(part)).toBeCloseTo(lengthOf(whole) * r, 8);
      for (let k = 0; k <= 81; k++) expect(dist(at(part, k), at(all, i * 81 + k))).toBeLessThan(1e-9);
    });
  });

  it('上一代的轉折，下一代都還在', () => {
    const [now, next] = [grow(KOCH, { times: 3 }), grow(KOCH, { times: 4 })];
    for (let i = 0; i <= 64; i++) expect(dist(at(now, i), at(next, i * 4))).toBeLessThan(1e-12);
  });

  it('換到一半：0 是上一代，1 是這一代，頭尾一直接著', () => {
    const [before, after] = [grow(KOCH, { times: 2 }), grow(KOCH, { times: 3 })];
    expect(lengthOf(grow(KOCH, { times: 3, bend: () => 0 }))).toBeCloseTo(lengthOf(before), 9);
    expect([...grow(KOCH, { times: 3, bend: () => 1 })]).toEqual([...after]);
    const half = grow(KOCH, { times: 3, bend: (u) => u });
    expect(half).toHaveLength(after.length);
    expect(dist(at(half, 64), [1, 0])).toBeLessThan(1e-12);
  });

  it('太短的不再換，段數不會超過上限，而且數得和畫的一樣', () => {
    const rule: Pt[] = [[0, 0], [70, 10], [60, -5], [100, 0]];
    const counts = generations(rule, 1.5, 5000);
    counts.forEach((n, times) => expect(grow(rule, { times, tiny: 1.5 }).length / 2 - 1).toBe(n));
    expect(Math.max(...counts)).toBeLessThanOrEqual(5000);
  });
});

describe('維度', () => {
  it('科赫是 log4/log3，直線是 1，直角的 ∧ 是 2', () => {
    expect(dimension(ratios(KOCH))).toBeCloseTo(1.2618595, 6);
    expect(dimension([0.5, 0.5])).toBeCloseTo(1, 9);
    expect(dimension([0.2, 0.3, 0.5])).toBeCloseTo(1, 9);
    expect(dimension([Math.SQRT1_2, Math.SQRT1_2])).toBeCloseTo(2, 9);
    // 方形的凸：5 段都是 1/3
    expect(dimension(Array(5).fill(1 / 3))).toBeCloseTo(Math.log(5) / Math.log(3), 9);
  });
  it('長度不一樣的，代回去也剛好是 1', () => {
    const r = [0.4, 0.35, 0.5, 0.2];
    expect(r.reduce((s, v) => s + v ** dimension(r), 0)).toBeCloseTo(1, 9);
  });
  it('長度是 0 的那一段不算；跟底線一樣長就收不攏', () => {
    expect(dimension([0.5, 0, 0.5])).toBeCloseTo(1, 9);
    expect(dimension([1, 0.3])).toBe(Infinity);
  });
});

/** 照折線慢慢描，像真的手一樣有很多點 */
const hand = (points: readonly Pt[], per = 25, shake = 0, seed = 1): Pt[] => {
  const rng = createRng(seed);
  return points.slice(1).flatMap((q, i) => Array.from({ length: per }, (_, k): Pt => {
    const t = (k + 1) / per;
    return [points[i][0] + (q[0] - points[i][0]) * t + rng.gauss(0, shake), points[i][1] + (q[1] - points[i][1]) * t + rng.gauss(0, shake)];
  }));
};
const circle = (r: number, turns = 1, n = 90): Pt[] => Array.from({ length: n + 1 }, (_, i) => [Math.sin((i / n) * 2 * Math.PI * turns) * r, Math.cos((i / n) * 2 * Math.PI * turns) * r]);

describe('手畫的一筆', () => {
  it('一個點、抖一下都不算，也不會壞', () => {
    expect(isStroke([])).toBe(false);
    expect(isStroke([[1, 1]])).toBe(false);
    expect(isStroke([[1, 1], [1, 1], [1.1, 1]])).toBe(false);
  });

  it('找得到轉折：一個尖角的線就是三個尖點附近', () => {
    const { rule, kind } = read(hand([[-6, 0], [-2, 0], [0, 3.4], [2, 0], [6, 0]], 25, 0.02));
    expect(kind).toBe('ok');
    expect(rule).toHaveLength(5);
    const tips: Pt[] = [[-2, 0], [0, 3.4], [2, 0]];
    tips.forEach((p, i) => expect(dist(rule[i + 1], p)).toBeLessThan(0.35));
  });

  it('一直線：中間給一個轉折可以抓', () => {
    const { rule, kind } = read([[-5, 0], [0, 0], [5, 0]]);
    expect(kind).toBe('straight');
    expect(rule).toHaveLength(3);
    expect(dimension(ratios(rule))).toBeCloseTo(1, 9);
  });

  it('畫一個圈：頭尾接在一起，兩邊各接一截', () => {
    const { rule, kind, tails } = read(circle(3));
    expect([kind, tails]).toEqual(['closed', true]);
    // 圈還是圈：接回同一點
    expect(dist(rule[1], rule[rule.length - 2])).toBe(0);
    expect(Math.max(...ratios(rule))).toBeLessThanOrEqual(LONGEST);
  });

  it('又高又窄的一筆：有一段比頭尾的距離還長，也接得回來，你畫的那段沒有動', () => {
    const { rule, kind } = read(hand([[0, 0], [0.4, 7], [0.9, 0]]));
    expect(kind).toBe('long');
    expect(Math.max(...ratios(rule))).toBeLessThanOrEqual(LONGEST);
    expect(rule[2][1]).toBeGreaterThan(6.5);
  });

  it('尖角太多：最多留 8 段，剩下的還是最高的那幾個', () => {
    const saw = hand(Array.from({ length: 11 }, (_, i): Pt => [i * 1.2 - 6, i % 2 ? 5 : -3]));
    const { rule, tails } = read(saw);
    expect(rule).toHaveLength(MOST + 1 + (tails ? 2 : 0));
    expect(rule.filter(([, y]) => y > 4)).toHaveLength(4);
  });

  it('來回描的樹枝：回到分岔的地方算同一點', () => {
    const { rule } = read(hand([[0, 0], [0, 3.4], [-2.6, 5.6], [0.15, 3.3], [0.1, 5.3], [2.7, 7.3], [0, 5.2], [0, 10]], 30, 0.02));
    expect(twins(rule, 1)).toHaveLength(2);
  });

  const ROOMS: Box[] = [{ x: [-4, 11], y: [-6, 8] }, { x: [-7, 11], y: [-6, 4] }];
  const DETAIL = { tiny: 1.3 / 36, cap: 30_000 };
  const rng = createRng(20261225);
  const wild = (n: number, size = 8): Pt[] => Array.from({ length: n }, () => [rng.range(-size, size), rng.range(-size, size)]);
  const CASES: [string, Pt[]][] = [
    ['一直線', [[-5, 0], [5, 0]]],
    ['直的一直線', [[0, -5], [0, 5]]],
    ['去了又回來的直線', hand([[-5, 0], [5, 0], [-5, 0]])],
    ['圈', circle(4)],
    ['繞三圈', circle(4, 3, 300)],
    ['一個小圈', circle(0.5)],
    ['又高又窄', hand([[0, 0], [0.1, 8], [0.2, 0]])],
    ['很多很擠的尖角', hand(Array.from({ length: 30 }, (_, i): Pt => [i * 0.3 - 4, i % 2 ? 7 : -7]))],
    ['Z', hand([[-3, 3], [3, 3], [-3, -3], [3, -3]])],
    ['停著不動很久', [...Array(200).fill([0, 0]), [3, 1], ...Array(200).fill([6, 0])]],
    ...Array.from({ length: 40 }, (_, i): [string, Pt[]] => [`亂畫 ${i}`, hand(wild(2 + (i % 14)), 12, 0.05, i + 1)]),
  ];

  it.each(CASES)('%s：收得攏、段數有上限、不會跑出畫面', (_, raw) => {
    expect(isStroke(raw)).toBe(true);
    const stroke = read(raw);
    expect(stroke.rule.length - 1).toBeLessThanOrEqual(MOST + 2);
    expect(stroke.rule.flat().every(Number.isFinite)).toBe(true);
    expect(Math.max(...ratios(stroke.rule))).toBeLessThanOrEqual(LONGEST + 1e-9);
    expect(stroke.goal).toHaveLength(stroke.line.length);
    for (const ring of [false, true]) {
      const show = new Show(stroke, { ring, rooms: ROOMS, detail: DETAIL });
      show.finish();
      const line = show.main();
      expect(line.every(Number.isFinite)).toBe(true);
      expect(line.length / 2 - 1).toBeLessThanOrEqual(DETAIL.cap);
      const { x, y } = show.extent();
      // 容許比空地多出半格：擺的時候看的是粗一點的線
      expect(Math.min(x[0] + 7, 11 - x[1], y[0] + 6, 8 - y[1])).toBeGreaterThan(-0.5);
      expect(Math.max(x[1] - x[0], y[1] - y[0])).toBeGreaterThan(5);
    }
  });
});

describe('拖轉折', () => {
  it('拉得到的地方照著走，拉不到的停在剛好的地方', () => {
    expect(reach(KOCH, 2, [0.5, 0.1], 0.86)).toEqual([0.5, 0.1]);
    const far = reach(KOCH, 2, [0.5, 9], 0.86);
    expect(far[0]).toBeCloseTo(0.5, 6);
    // 離兩個鄰居剛好 0.86
    expect(dist(far, KOCH[1])).toBeCloseTo(0.86, 4);
  });

  it('怎麼拖、拖哪一個，每一段都不會超過上限', () => {
    const rng = createRng(7);
    for (const doodle of DOODLES) {
      let rule = [...doodle.rule];
      for (let k = 0; k < 150; k++) {
        const j = rng.int(0, rule.length - 1);
        const mine = twins(rule, j);
        const to = reach(rule, j, [rng.range(-3, 3), rng.range(-3, 3)], 0.86);
        rule = rule.map((p, i) => (mine.includes(i) ? to : p));
        expect(Math.max(...ratios(rule))).toBeLessThanOrEqual(0.86 + 1e-6);
        expect(dimension(ratios(rule))).toBeGreaterThanOrEqual(1 - 1e-6);
      }
    }
  });
});

describe('從畫完到長好', () => {
  const rooms: Box[] = [{ x: [-7, 11], y: [-6, 8] }];
  const make = (i: number) => new Show(strokeOf(DOODLES[i]), { ring: DOODLES[i].ring, rooms, detail: { tiny: 1.3 / 36, cap: 60_000 / (DOODLES[i].ring ? 3 : 1) }, draw: true });

  it.each(DOODLES.map((d, i) => [d.name, i] as const))('%s：7.5 秒內長好', (_, i) => {
    const show = make(i);
    let t = 0;
    while (show.phase !== 'done' && t < 20) {
      show.step(1 / 60);
      t += 1 / 60;
    }
    expect(t).toBeLessThan(7.5);
    expect(show.times).toBeGreaterThan(4);
  });

  it('飛過去的那一份：出發時是整條，到的時候剛好在第 i 段上', () => {
    const show = make(1);
    for (let i = 0; i < show.pieces; i++) {
      show.copy(i, 0).forEach((p, k) => expect(dist(p, show.rule[k])).toBeLessThan(1e-9));
      const there = show.copy(i, 1);
      expect(dist(there[0], show.rule[i])).toBeLessThan(1e-9);
      expect(dist(there[show.pieces], show.rule[i + 1])).toBeLessThan(1e-9);
    }
  });

  it('圍成一圈：三條頭尾相接，凸的朝外', () => {
    const show = make(0);
    show.finish();
    const [a, b] = [show.rule[0], show.rule[show.pieces]];
    const turns = show.sides(1);
    turns.forEach((turn, i) => expect(dist(turn(b), turns[(i + 1) % 3](a))).toBeLessThan(1e-9));
    // 完整的雪花比那個三角形大：高是邊長的 2/√3 倍
    const { y } = boxOf(...turns.map((turn) => Float64Array.from(show.rule.flatMap((p) => [...turn(p)]))));
    expect((y[1] - y[0]) / dist(a, b)).toBeCloseTo(2 / Math.sqrt(3), 6);
  });
});
