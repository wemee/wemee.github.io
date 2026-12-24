import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit';
import type { Pt } from '../paper/pen';
import { FULL, Rolls, SUMS, combos, drawMountain, fallAt, layout, remark, ways } from './dice';
import { START, browAt, gripOf, hairAt, mouthAt, pull, type Part } from './faceCurves';
import { WHO, ZOOM_MAX, f, rel, slopeAt, zoomRate } from './flat';
import { times } from './flatMount';
import { pairs, sentence } from './timesTable';
import { TALL, det, keepIn, snapArea, springStep, stateOf, type Tip } from './warp';

describe('用函數畫的臉', () => {
  it('抓點真的在那條函數上，拉完也還在', () => {
    const on: Record<Part, (l: typeof START, p: Pt) => number> = {
      mouth: (l, [x, y]) => mouthAt(l, x) - y,
      brow: (l, [x, y]) => browAt(l, x) - y,
      hair: (l, [x, y]) => hairAt(l, x) - y,
      eye: (l, [x, y]) => Math.hypot(x + 1.7, y - 0.7) - l.r,
    };
    const r = createRng(5);
    for (const part of Object.keys(gripOf) as Part[]) {
      for (let i = 0; i < 60; i++) {
        const look = pull[part](START, [r.range(-6, 6), r.range(-6, 8)]);
        expect(on[part](look, gripOf[part](look))).toBeCloseTo(0, 9);
      }
    }
  });
  it('在拉得動的範圍裡，手拉到哪點就到哪', () => {
    const look = pull.mouth(START, [1.95, -1.4]);
    expect(gripOf.mouth(look)[1]).toBeCloseTo(-1.4, 9);
    const hair = pull.hair(START, [0.7, 5.6]);
    expect(gripOf.hair(hair)[0]).toBeCloseTo(0.7, 9);
    expect(gripOf.hair(hair)[1]).toBeCloseTo(5.6, 9);
  });
});

describe('九九乘法表', () => {
  it('24 有四種寫法，都在表裡', () => {
    expect(pairs(24)).toEqual([[3, 8], [4, 6], [6, 4], [8, 3]]);
    expect(pairs(49)).toEqual([[7, 7]]);
  });
  it('講的數字是對的', () => {
    expect(sentence(6, 4)).toBe('長 6、寬 4，要鋪 24 格，換個方向鋪也一樣。24 還躲在 3×8、8×3。');
    expect(sentence(7, 7)).toBe('長 7、寬 7，要鋪 49 格。');
    expect(sentence(1, 4)).toContain('2×2');
  });
});

describe('被拉歪的簿子', () => {
  it('面積、翻面、壓扁', () => {
    expect(det([1, 0], [0.6, 1])).toBe(1);
    expect(stateOf([1, 0], [0, 1])).toBe('rest');
    expect(stateOf([1, 0], [0.6, 1])).toBe('same');
    expect(stateOf([-0.6, 0.1], [0, 1])).toBe('flipped');
    expect(stateOf([1, 0.3], [0.9, 0.27])).toBe('flat');
    expect(stateOf([1, 0], [0.31, 0.98])).toBe('smaller');
    expect(stateOf([1.4, 0], [0, 1])).toBe('bigger');
  });
  it('快到面積 1 或 0 的時候吸過去，差得遠就不動', () => {
    expect(det([1, 0], snapArea(1, [0.31, 0.98], [1, 0]))).toBeCloseTo(1, 12);
    expect(det(snapArea(0, [0.8, 0.41], [0.94, 0.5]), [0.94, 0.5])).toBeCloseTo(0, 12);
    expect(snapArea(1, [0.4, 0.8], [1, 0])).toEqual([0.4, 0.8]);
    // 另一枝縮到原點，面積怎麼拉都是 0，沒有方向可以吸
    expect(snapArea(1, [0.4, 0.8], [0, 0])).toEqual([0.4, 0.8]);
  });
  it('怎麼拉，四個角都不會壓到左邊的字、上面的問句', () => {
    const room = { x: [-0.7, 1.25], y: [-0.09, 1.67] } as const;
    const r = createRng(8);
    let tips: [Pt, Pt] = [[1, 0], [0, 1]];
    let flipped = 0;
    let [left, top] = [0, 0];
    for (let k = 0; k < 4000; k++) {
      const n = r.int(0, 1) as 0 | 1;
      const at = keepIn(n, [r.range(-2, 1.7), r.range(-1.2, 1.7)], tips[1 - n], room);
      tips = n ? [tips[0], at] : [at, tips[1]];
      const [i, j] = tips;
      const corners: Pt[] = [[0, 0], i, [j[0] * TALL, j[1] * TALL], [i[0] + j[0] * TALL, i[1] + j[1] * TALL]];
      left = Math.min(left, ...corners.map(([x]) => x));
      top = Math.max(top, ...corners.map(([, y]) => y));
      if (det(i, j) < 0) flipped++;
    }
    expect(left).toBeCloseTo(room.x[0], 9);
    expect(top).toBeCloseTo(room.y[1], 9);
    // 擋歸擋，還是要翻得過去
    expect(flipped).toBeGreaterThan(400);
    expect(keepIn(0, [-0.6, 0.1], [0, 1], room)).toEqual([-0.6, 0.1]);
  });
  it('放手會彈過頭再停回原位', () => {
    const tip: Tip = { at: [0.2, 0.3], v: [0, 0] };
    let over = 0;
    for (let i = 0; i < 60 * 4; i++) {
      springStep(tip, [0, 1], 1 / 60);
      over = Math.max(over, tip.at[1]);
    }
    expect(over).toBeGreaterThan(1.2);
    expect(tip.at[0]).toBeCloseTo(0, 2);
    expect(tip.at[1]).toBeCloseTo(1, 2);
  });
});

describe('一直放大', () => {
  it('斜率和真的曲線對得起來', () => {
    for (let x = -6; x <= 6; x += 0.37) expect(slopeAt(x)).toBeCloseTo((f(x + 1e-5) - f(x - 1e-5)) / 2e-5, 6);
  });
  it('換成展開式的那一刻，畫面不會跳', () => {
    for (const x of [-3.1, 0.4, 1.9]) for (const u of [-6, 2, 6]) expect(Math.abs(rel(x, u, 300) - rel(x, u, 300.001))).toBeLessThan(0.01);
  });
  it('小人說平的時候，畫面上真的看不出彎：偏離切線不到 1%', () => {
    for (const x of [-2.2, 1.9, 3.6]) for (const { zoom } of WHO) for (const u of [-6, 6]) expect(Math.abs(rel(x, u, zoom) - slopeAt(x) * u)).toBeLessThan(0.13);
  });
  it('按住不放，十秒內會依序遇到人、螞蟻、細菌', () => {
    let [z, t] = [1, 0];
    const met: number[] = [];
    while (z < ZOOM_MAX && t < 20) {
      z *= Math.exp(zoomRate(z) / 60);
      t += 1 / 60;
      WHO.forEach((c, i) => z >= c.zoom && !met.includes(i) && met.push(i));
    }
    expect(met).toEqual([0, 1, 2]);
    expect(t).toBeLessThan(10);
  });
  it('倍數的寫法', () => expect([times(1.2), times(1240), times(15000), times(260000)]).toEqual(['1', '1,240', '1.5 萬', '26 萬']));
});

describe('骰子山', () => {
  const rolls = (seed: number, n: number) => {
    const rng = createRng(seed);
    const r = new Rolls(() => rng.int(1, 6));
    for (let i = 0; i < n; i++) r.roll();
    return r;
  };
  it('36 種丟法一個不漏', () => {
    expect(SUMS.reduce((a, s) => a + ways(s), 0)).toBe(36);
    for (const s of SUMS) {
      expect(combos(s)).toHaveLength(ways(s));
      expect(combos(s).every(([a, b]) => a + b === s)).toBe(true);
    }
  });
  it('疊起來的就是丟過的，一對不多一對不少', () => {
    const r = rolls(1, 500);
    expect([...r.piles.values()].reduce((a, p) => a + p.length, 0)).toBe(500);
    r.piles.forEach((pile, sum) => expect(pile.every(([a, b]) => a + b === sum)).toBe(true));
  });
  it('丟滿一桌，山和算的差不多（卡方檢定，十次最多一次超過 5% 門檻）', () => {
    let odd = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const r = rolls(seed, FULL);
      const chi = SUMS.reduce((a, s) => a + (r.piles.get(s)!.length - (FULL * ways(s)) / 36) ** 2 / ((FULL * ways(s)) / 36), 0);
      if (chi > 18.31) odd++;
    }
    expect(odd).toBeLessThanOrEqual(1);
  });
  it('骰子沒有記憶：連續三次同點之後，下一次同點的機率沒有變', () => {
    const rng = createRng(9);
    const r = new Rolls(() => rng.int(1, 6));
    let [after, again] = [0, 0];
    for (let i = 0; i < 400000; i++) {
      const armed = r.streak >= 3 && r.last[0] + r.last[1] === 7;
      r.roll();
      if (!armed) continue;
      after++;
      if (r.last[0] + r.last[1] === 7) again++;
    }
    expect(after).toBeGreaterThan(1500);
    expect(Math.abs(again / after - 1 / 6)).toBeLessThan(0.03);
  });
  it('旁白說的和桌上看到的一樣', () => {
    const r = new Rolls(() => 3);
    expect(remark(r)).toContain('你猜');
    r.roll(); r.roll(); r.roll();
    expect(remark(r)).toBe('連續 3 次 6。下一次還是 6 的機率，一樣是 5/36。');
    r.clear();
    expect(r.count).toBe(0);
  });
  it('掉下來的骰子從頭到尾都是完整的，左右不會被切；落地剛好在自己那一疊', () => {
    for (const [w, h] of [[360, 330], [390, 480], [534, 600], [676, 700], [845, 734], [1267, 1014]])
      for (const tall of [14, 60, 640]) {
        const m = layout(w, h, tall);
        for (const pair of [[1, 1], [6, 5], [6, 6]] as const)
          for (const spin of [-1, -0.4, 0.3, 1]) {
            const f = { pair, spin, t: 0 };
            let [left, right] = [w, 0];
            for (; f.t <= 1; f.t += 0.02)
              for (const d of fallAt(f, 0, m, w, -40).dice) {
                const half = ((m.size < 13 ? 13 : m.size) / 2) * (Math.abs(Math.cos(d.r)) + Math.abs(Math.sin(d.r)));
                [left, right] = [Math.min(left, d.x - half), Math.max(right, d.x + half)];
              }
            expect(left).toBeGreaterThan(-1e-6);
            expect(right).toBeLessThan(w + 1e-6);
            f.t = 1;
            const { dice } = fallAt(f, 0, m, w, -40);
            expect((dice[0].x + dice[1].x) / 2).toBeCloseTo(m.x(pair[0] + pair[1]), 6);
          }
      }
  });
  it('丟滿的時候每一疊是一整條實心，不留會把顏色弄髒的縫', () => {
    const r = rolls(3, FULL);
    const rects: { color: string; h: number }[] = [];
    let color = '';
    const g = new Proxy({}, {
      get: (_, k) => (k === 'fillRect' ? (_x: number, _y: number, _w: number, h: number) => rects.push({ color, h }) : () => {}),
      set: (_, k, v) => (k === 'fillStyle' && (color = v), true),
    }) as CanvasRenderingContext2D;
    drawMountain(g, 845, 734, r.piles, 0, [], r.tallest * 1.06, 0, { face: '米白', dot: '紫', bg: '紫', mark: '黃', from: -40 });
    expect(rects.every((q) => q.color === '米白')).toBe(true);
    expect(rects).toHaveLength(SUMS.length * 2);
    expect(Math.min(...rects.map((q) => q.h))).toBeGreaterThan(50);
  });
  it('半空中的骰子落在現在的山頂上，不會插進山裡', () => {
    const r = rolls(4, 300);
    const tops: number[] = [];
    const g = new Proxy({}, { get: (_, k) => (k === 'translate' ? (_x: number, y: number) => tops.push(y) : () => {}), set: () => true }) as CanvasRenderingContext2D;
    // 兩對 7 快落地了，後面又有 296 對直接疊上去
    const falling = [0.999999, 0.999998].map((t) => ({ pair: [3, 4] as const, t, spin: 0.5 }));
    drawMountain(g, 845, 734, r.piles, 0, falling, r.tallest, 0, { face: 'a', dot: 'b', bg: 'c', mark: 'd', from: -40 });
    const m = layout(845, 734, r.tallest);
    const n = r.piles.get(7)!.length;
    expect(tops[0]).toBeCloseTo(m.y(n - 2), 1);
    expect(tops[4]).toBeCloseTo(m.y(n - 1), 1);
  });
  it('點到哪裡就是哪一疊', () => {
    const m = layout(845, 734, 14);
    for (const s of SUMS) expect(m.pick(m.x(s))).toBe(s);
    expect([m.pick(0), m.pick(845)]).toEqual([2, 12]);
  });
  it('疊再高也不會超出畫面', () => {
    for (const n of [1, 40, 900]) {
      const m = layout(390, 480, n);
      expect(m.y(n - 1) - m.size / 2).toBeGreaterThan(90);
    }
  });
  it('桌機的山再高也不會碰到上面那行「7 有 6 種丟法」', () => {
    for (const [w, h] of [[676, 702], [845, 734], [676, 522]])
      for (const n of [40, 220, 640]) {
        const m = layout(w, h, n);
        expect(m.y(n - 1) - m.size / 2).toBeGreaterThan(66);
      }
  });
});
