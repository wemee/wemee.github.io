import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit';
import { ALL_RULES, FLOOR, MEAN_LENGTH, POOP, bake, banana, contour, donut, islands, levelFor, patches, poop, reach, shareAbove, step, strokes, within, type Box, type Rules, type Terrain } from './markov';
import { DOORS, OPEN, ROOMS, TALL, WIDE, crowd, degrees, expected, groups, headcount, move, quartered, redraw, settling } from './rooms';
import type { Pt } from '@/lib/math/paper/pen';

const box: Box = { x: [-5, 5], y: [-3.6, 4] };

function walk(land: Terrain, stride: number, n: number, seed: number, rules: Rules = ALL_RULES, from: Pt = [0, 0], room = box) {
  const rng = createRng(seed);
  const prints: Pt[] = [];
  let at = from;
  let back = 0;
  let tries = 0;
  while (prints.length < n && tries < n * 6) {
    tries++;
    const s = step(at, stride, land, room, rng.next, rules);
    if (s.moved) at = s.to;
    else back++;
    if (s.moved || rules.stamp) prints.push(at);
  }
  return { prints, back: back / tries };
}

describe('伸腳', () => {
  it('平均長度就是兩隻鞋的距離，而且往哪個方向都一樣', () => {
    const rng = createRng(1);
    let long = 0;
    const mean = [0, 0];
    const n = 40000;
    for (let i = 0; i < n; i++) {
      const [x, y] = reach([0, 0], 0.7, rng.next);
      long += Math.hypot(x, y) / n;
      mean[0] += x / n;
      mean[1] += y / n;
    }
    expect(long).toBeCloseTo(0.7, 2);
    expect(Math.hypot(mean[0], mean[1])).toBeLessThan(0.01);
    expect(MEAN_LENGTH).toBeCloseTo(1.2533, 4);
  });

  it('踩到紙外一定退回來', () => {
    const rng = createRng(2);
    const tiny: Box = { x: [-0.1, 0.1], y: [-0.1, 0.1] };
    for (let i = 0; i < 300; i++) {
      const s = step([0, 0], 1, () => 1, tiny, rng.next);
      expect(s.moved).toBe(within(s.to, tiny));
    }
  });
});

describe('走久了的比例', () => {
  // 一條四格的地形，可以精確算出每一格該有幾成
  const steps: Terrain = (x) => [1, 3, 2, 4][Math.min(Math.floor(x), 3)];
  const row: Box = { x: [0, 3.9999], y: [0, 1] };
  const shares = (rules: Rules) => {
    const { prints } = walk(steps, 1.3, 60000, 7, rules, [0.5, 0.5], row);
    return [0, 1, 2, 3].map((k) => prints.filter(([x]) => Math.floor(x) === k).length / prints.length);
  };

  it('四條規則都在：剛好照高度的比例 1:3:2:4', () => shares(ALL_RULES).forEach((s, k) => expect(Math.abs(s - [0.1, 0.3, 0.2, 0.4][k])).toBeLessThan(0.012)));

  it('沒走成不算：最高的那一格腳印不夠', () => expect(shares({ gamble: true, stamp: false })[3]).toBeLessThan(0.37));

  it('筆記寫的「只剩四成多」：步子拉大以後，粗線裡的腳印明顯不到一半', () => {
    const land = bake(donut, box);
    const half = levelFor(land, box, 0.5);
    const share = (stamp: boolean) => shareAbove(land, half, walk(land, 2, 20000, 9, { gamble: true, stamp }).prints);
    expect(share(false)).toBeGreaterThan(0.4);
    expect(share(false)).toBeLessThan(0.46);
    expect(Math.abs(share(true) - 0.5)).toBeLessThan(0.03);
  });

  it('絕不往低處走：爬上附近的山頂就不動了', () => {
    const land = bake(donut, box);
    const { prints } = walk(land, 0.7, 3000, 3, { gamble: false, stamp: true });
    expect(new Set(prints.slice(1500).map(String)).size).toBeLessThan(6);
    expect(land(...prints[2999])).toBeGreaterThan(0.95);
  });
});

describe('四張圖', () => {
  it('對答案的兩圈，走出來真的是五成和九成五', () => {
    for (const [land0, stride] of [[donut, 0.7], [banana, 0.6], [poop, 0.5]] as const) {
      const land = bake(land0, box);
      const { prints } = walk(land, stride, 30000, 11);
      expect(Math.abs(shareAbove(land, levelFor(land, box, 0.5), prints) - 0.5)).toBeLessThan(0.04);
      expect(Math.abs(shareAbove(land, levelFor(land, box, 0.95), prints) - 0.95)).toBeLessThan(0.03);
    }
  });

  it('甜甜圈的圈裡外各一條線，兩座島兩條', () => {
    expect(contour(donut, box, 0.5)).toHaveLength(2);
    const two = contour(islands, box, 0.4);
    expect(two).toHaveLength(2);
    // 描出來的線真的在那個高度上
    for (const p of two.flat()) expect(Math.abs(islands(...p) - 0.4)).toBeLessThan(0.02);
  });

  it('兩座島真的是六比四', () => {
    const [big, small] = patches(islands, box, [], 120);
    expect(big.real).toBeCloseTo(0.6, 1);
    expect(small.real).toBeCloseTo(0.4, 1);
    expect(big.at[0]).toBeLessThan(0);
  });

  it('漏掉一塊會被抓到，腳印算在最近的那一塊，圈外的也算', () => {
    const land = strokes([[[-3, 2], [-2, 2]], [[2, -2], [3, -2]]]);
    const found = patches(land, box, [[-2.5, 2], [-2.4, 2.1], [-2.2, 2], [-4.9, 3.9], [-0.6, 1]]);
    expect(found).toHaveLength(2);
    expect(found.find((p) => p.at[0] < 0)!.walked).toBe(1);
    expect(found.find((p) => p.at[0] > 0)!.walked).toBe(0);
  });

  it('「走出」和「該有」用同一種算法：都加得到 100%，完全照高度抽出來的點，兩邊剛好一樣', () => {
    const rng = createRng(21);
    const apart = strokes([[[-3.5, 2], [-2.5, 2], [-2.5, 3]], [[2.5, -2], [3.5, -2], [3.5, -1]], [[0, 0], [0.6, 0.2]]]);
    for (const [land, parts] of [[bake(islands, box), 2], [bake(apart, box), 3]] as const) {
      const prints: Pt[] = [];
      while (prints.length < 8000) {
        const p: Pt = [rng.range(...box.x), rng.range(...box.y)];
        if (rng.next() < land(...p)) prints.push(p);
      }
      const found = patches(land, box, prints);
      expect(found).toHaveLength(parts);
      expect(found.reduce((n, p) => n + p.real, 0)).toBeCloseTo(1, 9);
      expect(found.reduce((n, p) => n + p.walked, 0)).toBeCloseTo(1, 9);
      for (const p of found) expect(Math.abs(p.walked - p.real)).toBeLessThan(0.02);
    }
  });

  it('查表和原本的地形幾乎一樣，空白處也不是零', () => {
    const land = bake(poop, box, 200);
    const rng = createRng(5);
    for (let i = 0; i < 300; i++) {
      const p: Pt = [rng.range(...box.x), rng.range(...box.y)];
      expect(Math.abs(land(...p) - poop(...p))).toBeLessThan(0.06);
      expect(land(...p)).toBeGreaterThan(FLOOR * 0.999);
    }
    expect(POOP.flat().every((p) => within(p, { x: [-4, 4], y: [-3.6, 3.75] }))).toBe(true);
  });
});

describe('五個房間', () => {
  it('人數的比例＝門數的比例，和從哪一間出發無關；每扇門兩邊一樣多', () => {
    for (const [plan, from] of [[WIDE, 2], [TALL, 4]] as const) {
      const rng = createRng(40 + from);
      const people = crowd(plan, 60, from, rng.next);
      const flows = DOORS.map(() => [0, 0]);
      const sums = ROOMS.map(() => 0);
      const warm = 600;
      const n = 14000;
      for (let i = 0; i < warm + n; i++) {
        move(plan, people, OPEN, 1 / 30, rng.next, (d, dir) => i >= warm && flows[d][dir]++);
        if (i >= warm) headcount(people).forEach((c, r) => (sums[r] += c / n));
      }
      expected(OPEN, headcount(people)).forEach((want, r) => expect(Math.abs(sums[r] - want)).toBeLessThan(0.9));
      flows.forEach(([a, b], d) => OPEN[d] && expect(Math.abs(a - b) / (a + b)).toBeLessThan(0.03));
      expect(flows.reduce((s, [a, b]) => s + a + b, 0)).toBeGreaterThan(8000);
    }
  });

  it('一開始是 18、18、12、6、6 人；開對門，廁所剛好四分之一', () => {
    expect(degrees(OPEN)).toEqual([1, 3, 1, 3, 2]);
    expect(expected(OPEN, [60, 0, 0, 0, 0])).toEqual([6, 18, 6, 18, 12]);
    const open = [false, true, false, true, false, true, true];
    expect(degrees(open)[2] / degrees(open).reduce((a, b) => a + b)).toBe(0.25);
  });

  /** 從 from 出發，散開以後數 n 秒：每扇門 [去, 回] */
  const count = (open: boolean[], from: number, n: number, seed: number) => {
    const rng = createRng(seed);
    const people = crowd(WIDE, 60, from, rng.next);
    const flows = DOORS.map(() => [0, 0]);
    let left = settling(open, headcount(people));
    for (; left > -n; left -= 1 / 20) move(WIDE, people, open, 1 / 20, rng.next, (d, dir) => left <= 0 && flows[d][dir]++);
    return flows;
  };

  it('散開才開始數：不管從哪一間衝出來，門邊兩個數字都差不多', () => {
    // 從門還沒散開就數的話，廁所門光是出來的那一批就差 54 次
    for (const from of [2, 4]) {
      const diff = DOORS.map(() => 0);
      const all = DOORS.map(() => 0);
      const runs = 10;
      for (let k = 0; k < runs; k++) count(OPEN, from, 20, 100 + k).forEach(([a, b], d) => ((diff[d] += (a - b) / runs), (all[d] += (a + b) / runs)));
      DOORS.forEach((_, d) => OPEN[d] && expect(Math.abs(diff[d]) / all[d], `從${ROOMS[from]}，第 ${d} 扇門`).toBeLessThan(0.07));
    }
  });

  it('多久才散開：從廁所出來要幾秒，已經散好了就不用等，門全關也不會等到天荒地老', () => {
    const wait = settling(OPEN, [0, 0, 60, 0, 0]);
    expect(wait).toBeGreaterThan(6);
    expect(wait).toBeLessThan(12);
    expect(settling(OPEN, [6, 18, 6, 18, 12])).toBe(0);
    expect(settling(OPEN.map(() => false), [0, 0, 60, 0, 0])).toBe(0);
    // 任何一種開法、從哪一間出發，都等得到
    for (let m = 0; m < 128; m++) for (let r = 0; r < 5; r++) expect(settling(DOORS.map((_, i) => !!((m >> i) & 1)), ROOMS.map((_, q) => (q === r ? 60 : 0)))).toBeLessThan(20);
  });

  it('「全部八個門邊，剛好四分之一」：只有廁所兩扇都開、總共開四扇、沒有人被關住，才會說', () => {
    let yes = 0;
    for (let m = 0; m < 128; m++) {
      const open = DOORS.map((_, i) => !!((m >> i) & 1));
      const now = [12, 12, 12, 12, 12];
      if (!quartered(open, now)) continue;
      yes++;
      expect(open[1] && open[5]).toBe(true);
      expect(open.filter(Boolean)).toHaveLength(4);
      expect(expected(open, now)[2]).toBe(15);
    }
    expect(yes).toBeGreaterThan(4);
    expect(quartered(DOORS.map(() => false), [0, 0, 60, 0, 0])).toBe(false);
    // 廁所、廚房、走廊自己一圈，客廳和房間在外面：廁所分到的是三分之一
    expect(quartered([false, true, true, false, true, true, false], [0, 0, 60, 0, 0])).toBe(false);
  });

  it('走不通的時候，各塊只分自己那邊的人；門全關的人出不去', () => {
    const open = [true, true, true, true, false, true, false];
    expect(groups(open)[4]).toBe(4);
    expect(expected(open, [10, 10, 10, 10, 20])[4]).toBe(20);
    expect(expected(open, [10, 10, 10, 10, 20]).reduce((a, b) => a + b)).toBeCloseTo(60, 9);
  });

  it.each([['橫的', WIDE], ['直的', TALL]] as const)('%s平面圖：每扇門真的開在那兩間共用的牆上，房間剛好鋪滿', (_, plan) => {
    const { rooms, doors, size, walls } = plan;
    expect(rooms.reduce((n, { x, y }) => n + (x[1] - x[0]) * (y[1] - y[0]), 0)).toBeCloseTo(size[0] * size[1], 9);
    doors.forEach(({ at: [x, y], wall }, i) => {
      const [a, b] = DOORS[i].map((r) => rooms[r]);
      if (wall === 'v') expect([a.x[1], b.x[0]]).toEqual([x, x]);
      else expect([a.y[0], b.y[1]]).toEqual([y, y]);
      // 門洞（寬 0.92）整個落在兩間都碰得到的那一段
      const k = wall === 'v' ? 'y' : 'x';
      const c = wall === 'v' ? y : x;
      for (const { [k]: [lo, hi] } of [a, b]) expect(c - 0.46 > lo && c + 0.46 < hi).toBe(true);
      expect(walls.some(([w, fixed, from, to]) => w === wall && fixed === (wall === 'v' ? x : y) && c > from && c < to)).toBe(true);
    });
  });

  it('換平面圖的時候，每一間的人數不變', () => {
    const rng = createRng(3);
    const people = crowd(WIDE, 60, 2, rng.next);
    for (let i = 0; i < 300; i++) move(WIDE, people, OPEN, 1 / 30, rng.next);
    expect(headcount(redraw(TALL, people, rng.next))).toEqual(headcount(people));
  });
});
