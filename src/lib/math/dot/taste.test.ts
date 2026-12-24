import { describe, expect, it } from 'vitest';
import { ARM, FIXED, arm, caught, cosOf, ratio, share, tell } from './same';
import { FOODS, RING, WATER, cosine, createStretch, degrees, dot, long, placed, ranking, shadow, square } from './taste';
import type { Pt } from '../paper/pen';

const at = (id: string) => FOODS.findIndex((f) => f.id === id);
const EGG = at('egg');
/** 繞一圈，每 0.5 度一枝 */
const around = (r = 2.5): Pt[] => Array.from({ length: 720 }, (_, i) => [Math.cos((i * Math.PI) / 360) * r, Math.sin((i * Math.PI) / 360) * r]);
/** 畫面上盤子的半徑，兩種尺寸裡大的那個 */
const PLATE = 0.55;

describe('內積', () => {
  it('兩種算法是同一個數：逐項相乘、影子乘箭頭', () => {
    for (const a of around(1.7)) for (const { at: b } of FOODS) {
      expect(shadow(a, b) * long(a)).toBeCloseTo(a[0] * b[0] + a[1] * b[1], 10);
      if (long(b)) expect(long(a) * long(b) * Math.cos((degrees(a, b) * Math.PI) / 180)).toBeCloseTo(dot(a, b), 8);
    }
  });

  it('三角板從外面推進來，盤緣碰到的先後就是內積的名次', () => {
    for (const a of around()) {
      const u: Pt = [a[0] / long(a), a[1] / long(a)];
      // 直接量：邊從 8 格外往裡走，盤緣離原點最遠的先碰到
      const touch = FOODS.map((f, i) => ({ i, d: f.at[0] * u[0] + f.at[1] * u[1] + PLATE })).sort((p, q) => q.d - p.d);
      const order = ranking(a);
      touch.forEach(({ d }, k) => expect(FOODS[order[k]].at[0] * u[0] + FOODS[order[k]].at[1] * u[1] + PLATE).toBeCloseTo(d, 9));
    }
  });

  it('箭頭拉長縮短，分數等比變，名次不變', () => {
    for (const a of around(1)) expect(ranking([a[0] * 3, a[1] * 3])).toEqual(ranking(a));
    expect(dot([3, 1.5], [3, 3.5])).toBeCloseTo(3 * dot([1, 0.5], [3, 3.5]), 12);
  });

  it('白開水永遠 0 分；排在它後面的都不是正的', () => {
    for (const a of around()) {
      expect(dot(a, FOODS[WATER].at)).toBeCloseTo(0, 12);
      const order = ranking(a);
      const cup = order.indexOf(WATER);
      order.slice(0, cup).forEach((i) => expect(dot(a, FOODS[i].at)).toBeGreaterThanOrEqual(-1e-12));
      order.slice(cup + 1).forEach((i) => expect(dot(a, FOODS[i].at)).toBeLessThanOrEqual(1e-12));
    }
  });
});

describe('把箭頭拉長，或縮短', () => {
  const way = (deg: number, r: number): Pt => [Math.cos((deg * Math.PI) / 180) * r, Math.sin((deg * Math.PI) / 180) * r];
  /** 抓起 a，手直直走到 b。回傳路上有沒有打勾 */
  const drag = (s: ReturnType<typeof createStretch>, a: Pt, b: Pt): boolean => {
    s.grab(a);
    return Array.from({ length: 20 }, (_, i): Pt => [a[0] + ((b[0] - a[0]) * (i + 1)) / 20, a[1] + ((b[1] - a[1]) * (i + 1)) / 20]).some((p) => s.move(p));
  };

  it('往外拉、往裡縮都算，手歪一點也算', () => {
    for (const wobble of [-8, 0, 8]) {
      expect(drag(createStretch(way(35, 2.2)), way(35, 2.2), way(35 + wobble, 3))).toBe(true);
      expect(drag(createStretch(way(35, 2.2)), way(35, 2.2), way(35 + wobble, 1.5))).toBe(true);
    }
  });

  it('一次只挪一點，幾次加起來也算', () => {
    const s = createStretch(way(35, 2.8));
    expect(drag(s, way(35, 2.8), way(37, 2.6))).toBe(false);
    expect(drag(s, way(37, 2.6), way(34, 2.4))).toBe(false);
    expect(drag(s, way(34, 2.4), way(36, 2.2))).toBe(true);
  });

  it('只是轉方向不算；轉完在新的方向上再拉，照算', () => {
    const s = createStretch(way(35, 2.2));
    expect(drag(s, way(35, 2.2), way(-45, 4.2))).toBe(false);
    // 箭頭已經頂到最長，手還往外拉
    expect(drag(s, way(-45, 3.3), way(-45, 4.2))).toBe(true);
    const t = createStretch(way(35, 2.2));
    drag(t, way(35, 2.2), way(150, 3.3));
    expect(drag(t, way(150, 3.3), way(150, 2.4))).toBe(true);
  });
});

describe('餘弦相似度', () => {
  it('只看方向，長度怎麼變都一樣', () => {
    expect(cosine([1, 2], [3, 1])).toBeCloseTo(cosine([10, 20], [0.3, 0.1])!, 12);
    expect(cosine([1, 1], [2, 2])).toBeCloseTo(1, 12);
    expect(cosine([1, 0], [0, 5])).toBeCloseTo(0, 12);
    expect(cosine([1, 0], [-4, 0])).toBeCloseTo(-1, 12);
  });

  it('零向量沒有方向，也就沒有這個分數', () => {
    expect(cosine([1, 2], FOODS[WATER].at)).toBeNull();
    expect(placed(FOODS[WATER].at, 1)).toEqual([0, 0]);
    expect(ranking([1, 2], 1)).not.toContain(WATER);
    expect(ranking([1, 2], 0)).toContain(WATER);
  });

  it('拉到同一個圓上再推三角板，名次就是餘弦的名次', () => {
    for (const a of around()) {
      const order = ranking(a, 1);
      for (let k = 1; k < order.length; k++) expect(cosine(a, FOODS[order[k - 1]].at)!).toBeGreaterThanOrEqual(cosine(a, FOODS[order[k]].at)! - 1e-9);
    }
  });

  it('滑到圓上的路上，每一盤的方向都沒變', () => {
    for (const f of FOODS.slice(1)) for (const k of [0.3, 0.7, 1]) expect(degrees(placed(f.at, k), f.at)).toBeCloseTo(0, 5);
    for (const f of FOODS.slice(1)) expect(long(placed(f.at, 1))).toBeCloseTo(RING, 10);
  });
});

describe('菜單的擺法', () => {
  it('茶葉蛋用內積轉一整圈都拿不到第一，拉到圓上就可以', () => {
    const firsts = new Set(around().map((a) => ranking(a)[0]));
    expect(firsts).not.toContain(EGG);
    expect(ranking(FOODS[EGG].at, 1)[0]).toBe(EGG);
  });

  it('轉一圈至少有八盤輪流當第一，每一盤都要有自己的一段', () => {
    const count = new Map<number, number>();
    for (const a of around()) count.set(ranking(a)[0], (count.get(ranking(a)[0]) ?? 0) + 1);
    expect(count.size).toBeGreaterThanOrEqual(8);
    // 半度一格，最窄的也有 5 度，轉過去看得到它跳出來
    for (const [i, n] of count) expect(n, FOODS[i].name).toBeGreaterThanOrEqual(10);
  });

  it('在圓上每一盤都當得到第一', () => {
    for (const f of FOODS.slice(1)) expect(FOODS[ranking(f.at, 1)[0]].id).toBe(f.id);
  });

  it('兩盤不會疊在一起，散著和站到圓上都一樣', () => {
    for (const pull of [0, 1]) for (let i = 0; i < FOODS.length; i++) for (let j = 0; j < i; j++) {
      const [p, q] = [placed(FOODS[i].at, pull), placed(FOODS[j].at, pull)];
      expect(Math.hypot(p[0] - q[0], p[1] - q[1]), `${FOODS[i].name}、${FOODS[j].name}`).toBeGreaterThan(PLATE * 2);
    }
  });

  it('挑戰做得到：臭豆腐第一；箭頭垂直時臭豆腐剛好 0 分', () => {
    const tofu = FOODS[at('tofu')];
    expect(FOODS[ranking([2, 2])[0]].id).toBe('tofu');
    for (const a of around()) {
      const s = square(a, tofu.at);
      expect(dot(s, tofu.at)).toBeCloseTo(0, 10);
      expect(long(s)).toBeCloseTo(long(a), 10);
    }
  });
});

describe('第二幕：同一個動作', () => {
  const turned = (deg: number): Pt => {
    const t = Math.atan2(FIXED[1], FIXED[0]) + (deg * Math.PI) / 180;
    return arm([Math.cos(t), Math.sin(t)]);
  };

  it('會動的那枝長度固定，夾角留在 0～180 度', () => {
    for (let d = -180; d <= 180; d += 7) {
      const tip = turned(d);
      expect(long(tip)).toBeCloseTo(ARM, 10);
      if (d >= 0) expect(degrees(tip, FIXED)).toBeCloseTo(d, -0.6);
    }
    expect(degrees(turned(-40), FIXED)).toBeCloseTo(0, 5);
    expect(degrees(turned(-140), FIXED)).toBeCloseTo(180, 5);
  });

  it('兩枝一樣長：影子佔箭頭的比例就是 cos', () => {
    for (let d = 0; d <= 180; d += 5) expect(ratio(turned(d))).toBeCloseTo(cosOf(turned(d)), 10);
    expect(tell('pull', turned(60)).big).toBe('50%');
    expect(tell('sun', turned(60)).big).toBe('50%');
  });

  it('太陽能板迎光的寬度，用投影直接量出來也一樣；背面是 0 不是負的', () => {
    for (let d = 0; d <= 180; d += 5) {
      const tip = turned(d);
      // 板子和箭頭垂直、寬 1，兩端投影到和光垂直的方向上，中間就是迎光的寬度
      const board: Pt = [-tip[1] / ARM, tip[0] / ARM];
      const across: Pt = [-FIXED[1] / ARM, FIXED[0] / ARM];
      const width = Math.abs(dot(board, across));
      expect(caught(tip)).toBeCloseTo(d <= 90 ? width : 0, 10);
    }
    expect(tell('sun', turned(130)).big).toBe('0%');
    expect(tell('pull', turned(120)).big).toBe('倒退 50%');
  });

  it('垂直時三張圖都說沒有；相反時加起來是零，只能喝水', () => {
    expect(tell('pull', turned(90)).big).toBe('0%');
    expect(tell('sun', turned(90)).big).toBe('0%');
    expect(tell('pal', turned(90)).big).toBe('各吃各的');
    expect(share(turned(180))).toBe(WATER);
    expect(share(turned(0))).toBe(ranking(FIXED)[0]);
  });
});
