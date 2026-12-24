import { describe, expect, it } from 'vitest';
import { ampAt, layout, tipY } from './draw';
import { authorship, judgeDraw, judgePull } from './judge';
import { CARDS, COUNT, DICTATION, PASS, SHORT, SQUARE, active, align, analyse, pulled, recipe, repeats, score, shaken, squareness, tucked, type Recipe } from './recipe';

const only = (...heights: number[]) => recipe((n) => heights[n - 1] ?? 0);
const card = (name: string) => CARDS.find((c) => c.name === name)!.recipe;
/** 手畫的一圈 → 紙上的配方，和 organ 的 digest 一樣把最長的拉到底 */
const drawn = (f: (u: number) => number): Recipe => {
  const { recipe: r } = analyse(Array.from({ length: 256 }, (_, i) => f(i / 256)));
  const top = Math.max(...r.amp);
  return { amp: r.amp.map((a) => a / top), phase: r.phase };
};
const path = (points: [number, number][]) => (u: number) => {
  const i = Math.max(points.findIndex(([x]) => x > u), 1);
  const [[a, p], [b, q]] = [points[i - 1], points[i]];
  return p + ((q - p) * (u - a)) / (b - a);
};
/** 兩邊各花 slope 圈才走完、上面佔 duty 圈的方波 */
const boxy = (slope: number, duty = 0.5) => path([[0, 0], [slope / 2, 1], [duty - slope / 2, 1], [duty + slope / 2, -1], [1 - slope / 2, -1], [1.0001, 0]]);
const JAGGED = [
  drawn(path([[0, -0.5], [0.15, 0.7], [0.22, 0.1], [0.35, 1.1], [0.45, -0.2], [0.55, 0.5], [0.62, -0.9], [0.8, -0.3], [0.88, -1], [1.01, -0.4]])),
  drawn(path([[0, 0], [0.05, 1], [0.1, -1], [0.3, 0.9], [0.32, -0.8], [0.6, 1.2], [0.63, -1.2], [1.01, 0.4]])),
  drawn((u) => (u % 0.11 < 0.05 ? 1 : -1)),
];

/** 只有前 8 枝拉得到的手，位置準到整數 px 再抖幾 px。流程和 organ 的 pullHand 一樣：一碰，後排就收起來 */
function phone(start: Recipe, wobble = 0) {
  const l = layout(0, 390, 540, 8);
  const random = mulberry(7);
  let r = start;
  const author = authorship();
  author.copy(start);
  return {
    pull(n: number, to: number) {
      expect(n).toBeLessThanOrEqual(l.front);
      const y = to > 0 ? Math.round(tipY(l, to) + (random() - 0.5) * 2 * wobble) : l.bars.base;
      r = pulled(tucked(r, l.front), n, ampAt(l, y));
      author.pull(r, [n]);
      return judgePull(r, [n], author.mine);
    },
    align: () => (r = align(r)),
    listen: () => (r = tucked(r, SHORT)),
    judge: () => judgePull(r, [], author.mine),
    get r() {
      return r;
    },
  };
}
const STARTS: [string, Recipe][] = [...CARDS.map((c): [string, Recipe] => [c.name, c.recipe]), ...JAGGED.map((r, i): [string, Recipe] => [`有尖角的手繪 ${i + 1}`, r]), ['十六枝全滿', recipe(() => 1)], ['搖過的鋸齒波', shaken(card('鋸齒波'), mulberry(2))]];

describe.each(STARTS)('手機只能動前 8 枝，從「%s」開始，三題都過得了', (_, start) => {
  it('方的', () => {
    const hand = phone(start, 2);
    // 先全部收掉，再照 1/n 拉起來
    for (let n = 1; n <= 8; n++) hand.pull(n, 0);
    for (const n of [1, 3, 5, 7]) hand.pull(n, 1 / n);
    hand.align();
    expect(hand.judge().goal).toBe(0);
  });
  it('高八度：看得到編號的奇數枝收掉，最後一枝一收就打勾', () => {
    const hand = phone(start);
    for (const n of [2, 4]) hand.pull(n, Math.max(hand.r.amp[n - 1], 0.4));
    expect(repeats(hand.r)).toBe(1);
    const said = [1, 3, 5, 7].map((n) => hand.pull(n, 0));
    expect(said.at(-1)!.goal).toBe(1);
    expect(repeats(hand.r)).toBe(2);
  });
  it('聽寫：前 6 枝拉對就過，後面留著什麼都不算', () => {
    for (const d of DICTATION) {
      const hand = phone(start, 2);
      d.forEach((a, i) => hand.pull(i + 1, a));
      hand.listen();
      expect(score(hand.r, only(...d))).toBeGreaterThanOrEqual(PASS);
    }
  });
});

describe('拉的：差在哪裡講得出來', () => {
  const pull = (r: Recipe, touched = [3]) => judgePull(r, touched, true);
  it('收掉第 1 枝，音高還在；只剩一枝奇數，說得出是哪一枝', () => {
    expect(pull(only(0, 1, 0.6, 0.5), [1])).toMatchObject({ first: true, say: expect.stringContaining('音高還在') });
    expect(pull(only(0, 1, 0, 0.5, 0, 0.3, 0.2), [5]).hint).toContain('第 7 枝還留著');
    expect(pull(only(0.5, 1, 0, 0.5), [3]).hint).toContain('第 1 枝還留著');
  });
  it('偶數只剩一枝、衝過頭，都有話說，不打勾', () => {
    expect(pull(only(0, 1))).toEqual({ hint: expect.stringContaining('只剩一枝') });
    expect(pull(only(0, 0, 0, 1, 0, 0, 0, 1))).toEqual({ hint: expect.stringContaining('兩個八度') });
    expect(pull(only(0, 0, 1, 0, 0, 1))).toEqual({ hint: expect.stringContaining('3 次') });
  });
  it('快方了：少一枝叫他補，長短不對指得出哪一枝，沒對齊叫他整隊', () => {
    expect(pull(only(1, 0, 1 / 3, 0, 1 / 5)).hint).toContain('第 7 枝也拉');
    expect(pull(only(1, 0, 0.55, 0, 1 / 5, 0, 1 / 7)).hint).toContain('第 3 枝太長');
    expect(pull(only(1, 0, 1 / 3, 0, 0, 0, 0.2)).hint).toContain('第 5 枝太短');
    expect(pull(shaken(card('方波'), mulberry(4))).hint).toContain('整隊');
  });
  it('手機一行寫得下', () => {
    const all = [only(0, 1), only(0, 0, 1, 0, 0, 1), only(0, 1, 0, 0.5, 0, 0.3, 0.2), only(1, 0, 0.55, 0, 1 / 5, 0, 1 / 7), only(1, 0, 1 / 3, 0, 1 / 5), card('方波'), only(0, 1, 0, 1)];
    for (const r of all) for (const mine of [true, false]) {
      const { say, hint } = judgePull(r, [5], mine);
      const text = say ?? hint!;
      const width = [...text].reduce((w, c) => w + (c.charCodeAt(0) < 256 ? 0.5 : 1), 0);
      expect(width, text).toBeLessThanOrEqual(21);
    }
  });
});

describe('畫的：畫得接近也要有回應', () => {
  it('夠直就過，太斜說邊再直一點', () => {
    expect(judgeDraw(drawn(boxy(0.05)), true).goal).toBe(0);
    for (const slope of [0.1, 0.14, 0.18]) expect(judgeDraw(drawn(boxy(slope)), true).hint, `${slope}`).toContain('直一點');
  });
  it('一邊寬一邊窄、上面抖來抖去，講的是別的', () => {
    for (const duty of [0.43, 0.45, 0.57]) expect(judgeDraw(drawn(boxy(0.03, duty)), true).hint, `${duty}`).toContain('一樣寬');
    expect(judgeDraw(drawn((u) => boxy(0.03)(u) + 0.34 * Math.sin(u * 41)), true).hint).toContain('平一點');
  });
  it('根本不是在畫方波就不要插嘴', () => {
    for (const r of [...JAGGED, only(1), card('笛子'), card('小提琴'), card('咿'), drawn((u) => 1 - 2 * u), drawn((u) => 1 - 4 * Math.abs(((u + 0.75) % 1) - 0.5))]) expect(judgeDraw(r, true)).toEqual({});
  });
});

describe('抄來的方波不算', () => {
  const square = card('方波');
  it('抄完碰一下別枝、搖一搖再整隊，都不打勾，而且會說為什麼', () => {
    const author = authorship();
    author.copy(square);
    for (const [n, to] of [[15, 0.07], [9, 0.1], [3, 0.35], [2, 0]]) {
      const r = pulled(square, n, to);
      expect(squareness(r)).toBeGreaterThan(SQUARE);
      author.pull(r, [n]);
      expect(judgePull(r, [n], author.mine)).toEqual({ hint: expect.stringContaining('抄來的不算') });
    }
    author.draw(0.4, 0.5);
    expect(author.mine).toBe(false);
  });
  it('拆掉自己重疊、整圈自己畫，就算', () => {
    const author = authorship();
    author.copy(square);
    let r = square;
    const go = (n: number, to: number) => author.pull((r = pulled(r, n, to)), [n]);
    for (const n of [3, 5, 7]) go(n, 0);
    for (const n of [3, 5, 7]) go(n, 1 / n);
    expect(judgePull(r, [7], author.mine).goal).toBe(0);
    author.copy(square);
    author.draw(0, 0.5);
    expect(author.mine).toBe(false);
    author.draw(0.5, 0.97);
    expect(author.mine).toBe(true);
  });
  it('從別的卡片改成方波，是自己的本事', () => {
    const author = authorship();
    for (const { name, recipe: r } of CARDS) {
      author.copy(r);
      expect(author.mine, name).toBe(name !== '方波');
    }
  });
});

it('收起來：前面的一枝都不動，後面的一點都不剩', () => {
  const r = tucked(recipe(() => 0.7), 8);
  expect(active(r)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(r.amp).toHaveLength(COUNT);
});

/** 固定的亂數，測試才不會偶爾失敗 */
function mulberry(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
