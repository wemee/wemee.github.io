/**
 * 每一格算的東西，都跟真的 matplotlib／numpy／pandas／Pillow 跑出來的答案對過。
 * 標準答案是用 matplotlib 3.10.9、numpy 2.5.5、pandas 3.1.2 跑出來抄過來的。
 */
import { describe, expect, it } from 'vitest';
import { TAB } from '@/lib/lab/colors';
import { gray } from './02-line-styles';
import { boxStats, histogram, howMany, mean, scoresAt } from './03-plot-zoo';
import { cover, HIST, parse, write } from './04-subplots';
import { series, takeOff } from './05-axes-ticks';
import { hasFont, LOOKS, missing } from './06-style-fonts';
import { curve, frames, layout, pickFrame } from './07-animation';
import { AGGS, group, NAMES, ORDERS, stack } from './08-pandas-numpy';

describe('02 印成黑白', () => {
  it('灰階跟 Image.convert("L") 一樣', () => {
    const pillow = { 0: 100, 1: 152, 2: 112, 3: 91, 4: 126, 6: 160 };
    for (const [k, g] of Object.entries(pillow)) expect(gray(TAB[Number(k)])).toBe(g);
    expect([gray('#000000'), gray('#ffffff')]).toEqual([0, 255]);
  });
});

describe('03 一座山還是兩座山', () => {
  const xs = scoresAt(78);

  it('分數跟 np.random.default_rng(42) 抽的一樣', () => {
    expect(xs).toHaveLength(500);
    expect(mean(xs)).toBeCloseTo(66.42, 1);
    expect(Math.min(...xs)).toBeCloseTo(42.12, 1);
    expect(Math.max(...xs)).toBeCloseTo(93.59, 1);
  });

  it('每一格的人數跟 np.histogram 一樣', () => {
    const numpy: Record<number, number[]> = {
      2: [260, 240],
      4: [134, 126, 162, 78],
      5: [85, 143, 69, 159, 44],
      10: [20, 65, 92, 51, 32, 37, 71, 88, 36, 8],
      20: [6, 14, 33, 32, 49, 43, 34, 17, 15, 17, 15, 22, 25, 46, 54, 34, 20, 16, 6, 2],
    };
    for (const [bins, counts] of Object.entries(numpy)) expect(histogram(xs, Number(bins)).counts).toEqual(counts);
    expect(Math.max(...histogram(xs, 100).counts)).toBe(15);
  });

  it('不管怎麼切，500 個人一個都不會少', () => {
    for (const mu of [55, 63, 78, 80]) {
      for (const bins of [2, 7, 33, 100]) expect(histogram(scoresAt(mu), bins).counts.reduce((a, b) => a + b)).toBe(500);
    }
  });

  it('箱型圖的線跟 np.percentile 一樣；考 66 分的真的只有 8 個', () => {
    const box = boxStats(xs);
    expect(box.q1).toBeCloseTo(54.386, 2);
    expect(box.med).toBeCloseTo(66.05, 1);
    expect(box.q3).toBeCloseTo(78.461, 2);
    expect(howMany(xs, 66)).toBe(8);
  });
});

describe('04 GridSpec 的中括號', () => {
  it('切片佔到的格子跟 matplotlib 一樣', () => {
    expect(parse('0, :')).toEqual({ r0: 0, r1: 0, c0: 0, c1: 2 });
    expect(parse('1, 1:')).toEqual({ r0: 1, r1: 1, c0: 1, c1: 2 });
    expect(parse(':, 0')).toEqual({ r0: 0, r1: 1, c0: 0, c1: 0 });
    expect(parse('-1, -1')).toEqual({ r0: 1, r1: 1, c0: 2, c1: 2 });
    expect(parse('5')).toEqual({ r0: 1, r1: 1, c0: 2, c1: 2 });
    expect(parse('0, 0:2')).toEqual({ r0: 0, r1: 0, c0: 0, c1: 1 });
  });

  it('寫錯的時候，訊息跟 matplotlib 丟的一字不差', () => {
    const messages: [string, string][] = [
      ['3, 0', 'index 3 is out of bounds for axis 0 with size 2'],
      ['0, 3', 'index 3 is out of bounds for axis 1 with size 3'],
      ['6', 'index 6 is out of bounds for GridSpec with size 6'],
      ['0, 1:1', 'GridSpec slice would result in no space allocated for subplot'],
      ['0, 1, 2', 'Unrecognized subplot spec'],
    ];
    for (const [src, message] of messages) expect(() => parse(src), src).toThrow(message);
  });

  it('拖出來的每一種大小，寫成切片再讀回來都是同一塊', () => {
    let n = 0;
    for (let r0 = 0; r0 < 2; r0++) for (let r1 = r0; r1 < 2; r1++) for (let c0 = 0; c0 < 3; c0++) for (let c1 = c0; c1 < 3; c1++) {
      const span = { r0, r1, c0, c1 };
      expect(parse(write(span))).toEqual(span);
      n++;
    }
    expect(n).toBe(18);
  });

  it('開場空一格，拉寬 hist 就滿了；疊到會說', () => {
    const at = (...xs: string[]) => cover(xs.map(parse));
    expect(at('0, :', '1, 0', '1, 1')).toMatchObject({ empty: 1, clash: false });
    expect(at('0, :', '1, 0', '1, 1:')).toMatchObject({ empty: 0, clash: false });
    expect(at(':, :', '1, 0', '1, 1:').clash).toBe(true);
  });

  it('直方圖就是 np.histogram(np.sin(x), bins=15)', () => {
    expect(HIST.counts).toEqual([21, 9, 7, 8, 9, 9, 8, 9, 12, 10, 12, 12, 14, 18, 42]);
  });
});

describe('05 失控的那一天', () => {
  it('每天乘 2：看 10 天說第 7 天，多看幾天就往後跑', () => {
    expect(series(11, 2).at(-1)).toEqual({ x: 10, y: 1024 });
    expect(takeOff(series(11, 2))).toBe(7);
    // 2 的次方：最後三次加倍就佔了一成以上，所以永遠是倒數第 4 天
    for (let stop = 6; stop <= 31; stop++) expect(takeOff(series(stop, 2))).toBe(stop - 1 - 3);
  });
});

describe('06 豆腐', () => {
  it('預設字型沒有中文，換了就有；表情符號兩邊都沒有', () => {
    expect([...'每月a1'].map((c) => missing(c, false))).toEqual([true, true, false, false]);
    expect([...'每月a1'].some((c) => missing(c, true))).toBe(false);
    expect(missing('\u{1f600}', true)).toBe(true);
  });

  it('六套樣式裡，只有 seaborn-v0_8 會蓋掉你設的字型', () => {
    expect(Object.keys(LOOKS).filter((s) => !hasFont(true, s))).toEqual(['seaborn-v0_8']);
  });
});

describe('07 一張一張翻', () => {
  it('張數跟 len(range(1, 300, step)) 一樣，最後一張不會超過最後一點', () => {
    const python = { 1: 299, 2: 150, 4: 75, 15: 20, 50: 6 };
    for (const [step, n] of Object.entries(python)) {
      const all = frames(Number(step));
      expect(all).toHaveLength(n);
      expect(all[0]).toBe(1);
      expect(all.at(-1)).toBeLessThan(300);
    }
  });

  it('曲線頭尾接得起來', () => {
    for (let a = 1; a <= 9; a++) {
      const { xs, ys } = curve(a);
      expect(xs.at(-1)).toBeCloseTo(xs[0], 9);
      expect(ys.at(-1)).toBeCloseTo(ys[0], 9);
    }
  });

  it('點哪一張小圖就是哪一張，桌機手機、每一種張數都對', () => {
    for (const [w, h] of [[846, 300], [358, 215]]) {
      for (const step of [1, 4, 15, 50]) {
        const { x, cw, ch, cols, n } = layout(w, h, step);
        for (const k of [0, cols - 1, Math.floor(n / 2), n - 1]) {
          const p = { x: x + ((k % cols) + 0.4) * cw, y: (Math.floor(k / cols) + 0.4) * ch };
          expect(p.x).toBeLessThan(w);
          expect(p.y).toBeLessThan(h);
          expect(pickFrame(p, w, h, step)).toBe(k);
        }
      }
    }
  });
});

describe('08 四種算法', () => {
  const answer = (agg: (typeof AGGS)[number], low = 0) => Object.fromEntries(group(agg, low).map((g) => [g.name, Math.round(g.value * 100) / 100]));

  it('跟 pandas 的 groupby 一樣，連順序都一樣', () => {
    expect(ORDERS).toHaveLength(500);
    const pandas = {
      sum: { Toy: 54995.86, Food: 47958.32, Book: 44804.51, '3C': 44447.5 },
      mean: { '3C': 393.34, Toy: 390.04, Book: 382.94, Food: 371.77 },
      count: { Toy: 141, Food: 129, Book: 117, '3C': 113 },
      max: { Book: 1762.66, '3C': 1660.76, Food: 1476, Toy: 1334.96 },
    };
    for (const agg of AGGS) {
      const mine = answer(agg);
      expect(Object.keys(mine)).toEqual(expect.arrayContaining(Object.keys(pandas[agg])));
      expect(group(agg).map((g) => g.name)).toEqual(Object.entries(pandas[agg]).sort((a, b) => b[1] - a[1]).map(([k]) => k));
      // 資料存的時候四捨五入到小數兩位，加起來會差一點點
      for (const [k, v] of Object.entries(pandas[agg])) expect(Math.abs(mine[k] - v)).toBeLessThan(0.6);
    }
  });

  it('3C 看總額最後一名，看平均第一名', () => {
    expect(group('sum').at(-1)!.name).toBe('3C');
    expect(group('mean')[0].name).toBe('3C');
  });

  it('門檻從 0 拉到 1000，平均的冠軍四類都當過；四類一直都在', () => {
    const champions = new Set<string>();
    for (let low = 0; low <= 1000; low += 50) {
      champions.add(group('mean', low)[0].name);
      expect(group('mean', low)).toHaveLength(4);
    }
    expect([...champions].sort()).toEqual([...NAMES].sort());
  });

  it('積木疊起來的高度就是長條的高度', () => {
    for (const agg of AGGS) {
      for (const low of [0, 400]) {
        const groups = group(agg, low);
        const top = groups[0].value * 1.05;
        const blocks = stack(agg, low, top);
        groups.forEach((g, i) => {
          const mine = blocks.filter((b) => b.h && b.x === i);
          expect(mine).toHaveLength(g.n);
          expect(Math.max(...mine.map((b) => b.y + b.h)) * top).toBeCloseTo(g.value, 6);
        });
      }
    }
  });
});
