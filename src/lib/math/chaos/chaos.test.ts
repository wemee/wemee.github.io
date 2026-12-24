import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import {
  Cloud, ENOUGH, PRESSES, cell, cornerOf, dice, facesOf, locate, paths, remark, repeats, roll, rounds, spot, tally, toward, verdict, weigh,
  type Corner, type Pt, type Weights,
} from './chaos';
import { textWidth } from '../paper/plot';
import { shownFace } from './die';
import { SQUARE, TRIANGLE } from './draw';
import { room } from './humanDraw';

const near = (a: Pt, b: Pt, digits = 9) => {
  expect(a[0]).toBeCloseTo(b[0], digits);
  expect(a[1]).toBeCloseTo(b[1], digits);
};
const rng = () => createRng(20261225);

describe('走一步', () => {
  it('往那個角走一半，就是兩點的正中間', () => {
    const p: Pt = [1.3, 2.7];
    TRIANGLE.forEach((c, i) => near(spot(toward(weigh(p, TRIANGLE), i), TRIANGLE), [(p[0] + c[0]) / 2, (p[1] + c[1]) / 2]));
    SQUARE.forEach((c, i) => near(spot(toward(weigh(p, SQUARE), i), SQUARE), [(p[0] + c[0]) / 2, (p[1] + c[1]) / 2]));
  });
  it('座標換成比重再換回來是同一點，三角形外面也是', () => {
    for (const p of [[0, 3], [-7, 1], [4, 12]] as Pt[]) near(spot(weigh(p, TRIANGLE), TRIANGLE), p);
  });
  it('擲完才搬角，和先搬好角再擲，畫出來一樣', () => {
    const r = rng();
    const moved: Pt[] = [[2, 9], [-6, 1], [3, -1]];
    const cloud = new Cloud(weigh([0.4, 3], TRIANGLE), 300);
    let p = spot(cloud.at, moved);
    for (let i = 0; i < 300; i++) {
      const c = r.int(0, 2);
      cloud.step(c);
      p = [(p[0] + moved[c][0]) / 2, (p[1] + moved[c][1]) / 2];
      near(spot(cloud.point(i), moved), p, 4);
    }
  });
});

describe('骰子', () => {
  it('三個角各認兩個點數；四個角時 5、6 不算', () => {
    for (const sides of [3, 4] as const)
      for (let c = 0; c < sides; c++) expect(facesOf(c, sides).map((f) => cornerOf(f, sides))).toEqual(facesOf(c, sides).map(() => c));
    expect([5, 6].map((f) => cornerOf(f, 4))).toEqual([-1, -1]);
  });
  it('重擲之後，每個角的機會還是一樣', () => {
    const r = rng();
    for (const [sides, noRepeat] of [[3, false], [4, false], [4, true]] as const) {
      const n = new Array(sides).fill(0);
      let last = -1;
      for (let i = 0; i < 12000; i++) {
        const { corner } = roll(() => r.int(1, 6), { sides, noRepeat }, last);
        if (noRepeat) expect(corner).not.toBe(last);
        n[(last = corner)]++;
      }
      for (const k of n) expect(Math.abs(k / 12000 - 1 / sides)).toBeLessThan(0.02);
    }
  });
  it('停下來時，朝著人最正的就是擲到的那一面', () => {
    for (let f = 1; f <= 6; f++) expect(shownFace(f)).toBe(f);
  });
});

describe('最後幾次擲的，決定在哪個小三角', () => {
  it('從第三步開始，locate 找到的地址就是倒著唸的最後三次', () => {
    const r = rng();
    // 起點在三角形裡、但不在洞裡，locate 才不會停在洞口
    let at: Weights = [0.61, 0.27, 0.12, 0];
    const rolls: Corner[] = [];
    for (let k = 1; k <= 3000; k++) {
      const c = r.int(0, 2);
      rolls.push(c);
      at = toward(at, c);
      if (k >= 3) expect(locate(at, 3)).toEqual({ path: rolls.slice(-3).reverse(), hole: false });
    }
  });
  it('不管原本在三角形的哪裡，同樣三次一定進同一塊', () => {
    const r = rng();
    for (const path of paths(3)) {
      const corners = cell(path);
      for (let i = 0; i < 20; i++) {
        const [a, b] = [r.next(), r.next()].sort();
        const end = [...path].reverse().reduce(toward, [a, b - a, 1 - b, 0] as Weights);
        // 在那一塊的三個頂點圍起來的範圍裡
        const inside = weigh(spot(end, TRIANGLE), corners.map((w) => spot(w, TRIANGLE)));
        expect(Math.min(inside[0], inside[1], inside[2])).toBeGreaterThan(-1e-9);
      }
    }
  });
  it('27 塊不重疊，加起來是整個三角形的 27/64', () => {
    expect(new Set(paths(3).map(String)).size).toBe(27);
    const area = ([a, b, c]: Pt[]) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    const sum = paths(3).reduce((t, p) => t + area(cell(p).map((w) => spot(w, TRIANGLE))), 0);
    expect(sum / area(TRIANGLE)).toBeCloseTo(27 / 64, 9);
  });
  it('不從洞裡出發就走不進洞；從洞裡出發，下一步的洞小一半，十步內離圖形不到半個 px', () => {
    expect(locate([1 / 3, 1 / 3, 1 / 3, 0], 5)).toEqual({ path: [], hole: true });
    const r = rng();
    let at: Weights = [0.4, 0.33, 0.27, 0];
    const rolls: Corner[] = [];
    for (let k = 1; k <= 8; k++) {
      const c = r.int(0, 2);
      rolls.push(c);
      at = toward(at, c);
      // 在第 k 層的洞裡：地址長度就是走了幾步
      expect(locate(at, 20)).toEqual({ path: rolls.slice().reverse(), hole: true });
    }
    // 三角形邊長 720 px，離圖形最遠的地方是大洞的中心
    const far = 720 / 2 / (2 * Math.sqrt(3));
    expect(far / 2 ** 10).toBeLessThan(0.5);
  });
  it('四個角填得滿正方形；不准連續就有走不到的地方', () => {
    const boxes = (noRepeat: boolean) => {
      const r = rng();
      let [x, y, last] = [0.3, 0.4, -1];
      const hit = new Set<number>();
      for (let i = 0; i < 12000; i++) {
        const { corner } = roll(() => r.int(1, 6), { sides: 4, noRepeat }, last);
        last = corner;
        x = (x + (corner > 1 ? 1 : 0)) / 2;
        y = (y + (corner === 0 || corner === 3 ? 1 : 0)) / 2;
        if (i > 12) hit.add(Math.floor(x * 32) * 32 + Math.floor(y * 32));
      }
      return hit.size / 1024;
    };
    expect(boxes(false)).toBeGreaterThan(0.99);
    expect(boxes(true)).toBeLessThan(0.55);
  });
});

describe('一片點', () => {
  it('紅點搬走之後接著擲，舊的點都留著；擲滿就不再加', () => {
    const cloud = new Cloud([1 / 3, 1 / 3, 1 / 3, 0], 5);
    [0, 1, 2].forEach((c) => cloud.step(c));
    cloud.drop([0.2, 0.3, 0.5, 0]);
    expect(cloud.start.count).toBe(3);
    [0, 0, 0].forEach((c) => cloud.step(c));
    expect(cloud.count).toBe(5);
    expect(cloud.point(3)[0]).toBeCloseTo(0.6, 6);
  });
});

describe('換你當骰子', () => {
  it('三個尖角裡的點數，就是連按的次數', () => {
    const rolls = dice(PRESSES, rng().next);
    const n = tally(rolls);
    expect(n[0][0] + n[1][1] + n[2][2]).toBe(repeats(rolls));
    expect(n.flat().reduce((a, b) => a + b)).toBe(PRESSES - 1);
    // 真的落在畫面上那三塊黃色裡
    let at: Weights = [1 / 3, 1 / 3, 1 / 3, 0];
    const tips = rolls.filter((c) => {
      const where = locate((at = toward(at, c)), 2)!;
      return !where.hole && where.path[0] === where.path[1];
    }).length;
    expect(tips).toBe(repeats(rolls));
  });
  it('真骰子一百次，平均 33 次跟上一次一樣，和二項分布對得上', () => {
    const real = rounds(PRESSES, rng().next);
    const mean = real.reduce((a, b) => a + b) / real.length;
    const sd = Math.sqrt(real.reduce((a, b) => a + (b - mean) ** 2, 0) / real.length);
    expect(Math.abs(mean - 33)).toBeLessThan(0.6);
    expect(Math.abs(sd - Math.sqrt((99 * 2) / 9))).toBeLessThan(0.4);
  });
  it('真骰子自己下場，很少被說「很少這樣」', () => {
    const r = rng();
    const real = rounds(PRESSES, r.next);
    const flagged = rounds(PRESSES, r.next, 600).filter((n) => verdict(n, real).as <= 25).length;
    expect(flagged / 600).toBeLessThan(0.07);
  });
  it('怕重複的人（五次只有一次連按），大多看得出來', () => {
    const r = rng();
    const real = rounds(PRESSES, r.next);
    const shy = () => {
      const out: Corner[] = [r.int(0, 2)];
      while (out.length < PRESSES) out.push(r.chance(0.2) ? out[out.length - 1] : (out[out.length - 1] + r.int(1, 2)) % 3);
      return repeats(out);
    };
    const caught = Array.from({ length: 300 }, shy).filter((n) => verdict(n, real).as <= 25).length;
    expect(caught / 300).toBeGreaterThan(0.75);
  });
  it('話說得準：每一種結果都講那一千輪裡真的有幾輪', () => {
    const real = rounds(PRESSES, rng().next);
    for (let mine = 0; mine < PRESSES; mine++) {
      const v = verdict(mine, real);
      const less = real.filter((n) => n <= mine).length;
      const more = real.filter((n) => n >= mine).length;
      expect(v.as).toBe(Math.min(less, more));
      if (v.side === 'few') expect(mine).toBeLessThan(33);
      if (v.side === 'many') expect(mine).toBeGreaterThan(33);
      if (v.side === 'same') expect(v.as).toBeGreaterThan(150);
      else expect(v.text).toContain(v.as ? `有 ${v.as} 輪` : '沒有一輪');
    }
    expect(verdict(33, real).side).toBe('same');
  });
  it('只按 40 下也比得起來', () => expect(verdict(0, rounds(ENOUGH, rng().next)).side).toBe('few'));
});

describe('紙上的話與版面', () => {
  it('有洞才說有洞，四個角填滿的時候不說', () => {
    expect(remark(3000, { sides: 3, noRepeat: false })).toContain('洞');
    expect(remark(3000, { sides: 4, noRepeat: false })).toContain('塗滿');
    expect(remark(3000, { sides: 4, noRepeat: false }, false)).not.toContain('塗滿');
    // 手機一行 8 個字，四個角的時候只放得下兩行
    for (let n = 0; n <= 13000; n += n < 100 ? 1 : 50)
      for (const noRepeat of [false, true]) for (const square of [false, true])
        expect(textWidth(remark(n, { sides: 4, noRepeat }, square), 16.5)).toBeLessThan(136 * 2 - 16.5);
  });
  it('第二張紙的每一塊由上往下排，不互相壓到，也不壓到按鈕', () => {
    for (const [w, h] of [[909, 748], [1040, 848], [704, 716], [390, 490], [360, 440], [375, 440], [515, 460]]) {
      const r = room(0, w, h, 66);
      const base = r.mine.y + (r.mine.size * Math.sqrt(3)) / 2;
      expect(r.mine.size, `${w}×${h}`).toBeGreaterThan(60);
      expect(r.say.y).toBeGreaterThan(base + 30);
      expect(r.hill.y).toBeGreaterThan(r.say.y);
      expect(r.hill.y + r.hill.h).toBeLessThanOrEqual(h - 56);
      expect(r.mine.x + r.mine.size / 2).toBeLessThan(r.theirs.x - r.theirs.size / 2);
      expect(r.play.x - r.play.size / 2 - 34).toBeGreaterThanOrEqual(0);
    }
  });
});
