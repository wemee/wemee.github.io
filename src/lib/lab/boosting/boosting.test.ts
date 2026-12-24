import { describe, expect, it } from 'vitest';
import { bestOf, height, PEAK, picksOf, wins } from '../cells/ml/boosting/05-tuning';
import { boost, mean } from '../cells/ml/boosting/02-gradient-boosting';
import { FORESTS, KINDS, lonely, QUEUE, tally, TREES, TRUTH, verdict } from '../cells/ml/boosting/01-ensembles';
import { fit, ghosts, volume } from '../cells/ml/boosting/03-xgboost';
import { earlyStop, valley } from '../cells/ml/boosting/04-overfitting';
import { autoCut, leavesOf, remaining, ROOTS, type Bud } from '../cells/ml/boosting/06-lightgbm';
import { nodesOf } from '../cells/ml/boosting/07-shap';
import { BY_CV, CROWNS, CV_RANK, examRank, rank, TEAMS } from '../cells/ml/boosting/08-kaggle';
import answers from './data/answers.json';
import curve from './data/curve.json';
import kaggle from './data/kaggle.json';
import leafwise from './data/leafwise.json';
import terrain from './data/terrain.json';
import { weight, type Tree } from './gbdt';
import { ORDERS, shapley, walk } from './treeshap';

const off = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.max(...Array.from(a, (v, i) => Math.abs(v - b[i])));

describe('01 兩座森林', () => {
  it('200 棵的五折準確率跟 notebook 印的一樣是 0.960', () => {
    expect(tally(FORESTS.mixed, TREES).score).toBeCloseTo(0.96, 3);
  });
  it('看一樣的東西：單獨一棵差不多，合起來卻沒有進步', () => {
    const [mixed, copied] = [FORESTS.mixed, FORESTS.copied].map((f) => ({ alone: lonely(f), all: tally(f, TREES).wrong.length }));
    expect(Math.abs(mixed.alone - copied.alone)).toBeLessThan(4);
    expect(mixed).toMatchObject({ all: 23 });
    expect(copied).toMatchObject({ all: 40 });
  });
  it('票數是一棵一棵加起來的，病人標籤照 sklearn：212 惡性、357 良性', () => {
    expect([...TRUTH].filter((v) => v === 0)).toHaveLength(212);
    expect(KINDS).toEqual(['惡性', '良性']);
    const i = QUEUE[0];
    let yes = 0;
    for (let t = 0; t < 50; t++) yes += FORESTS.mixed.vote(t, i);
    expect(FORESTS.mixed.ones[50][i]).toBe(yes);
    // 輪流上場的都是「各看各的對、看一樣的錯」
    for (const q of QUEUE) expect([verdict(FORESTS.mixed, TREES, q), verdict(FORESTS.copied, TREES, q)]).toEqual([TRUTH[q], 1 - TRUTH[q]]);
  });
});

describe('02 逐步補上殘差', () => {
  it('每一種設定的 MSE 都跟 sklearn 的 DecisionTreeRegressor 一樣', () => {
    for (const [key, want] of Object.entries(curve.mse)) {
      const [lr, depth] = key.split(',').map(Number);
      [1, 2, 3, 10, 60].forEach((n, i) => expect(boost(curve.y, n, lr, depth).mse, `${key} ${n} 棵`).toBeCloseTo(want[i], 4));
    }
  });
  it('一棵都沒有就是全部猜平均', () => {
    const { pred } = boost(curve.y, 0, 0.5, 2);
    expect(pred[0]).toBeCloseTo(mean(curve.y));
  });
});

/** 走訪順序跟 gen_data.py 的 tree() 一樣：先自己、再左、再右 */
const flatten = (tree: Tree, eta: number, lambda: number) => {
  const out: Record<string, number>[] = [];
  const go = (k: number) => {
    const n = tree[k];
    if (n.feature < 0) return void out.push({ leaf: eta * weight(n.g, n.h, lambda), cover: n.h });
    out.push({ f: n.feature, cut: n.cut, gain: n.gain, cover: n.h });
    go(n.left);
    go(n.right);
  };
  go(0);
  return out;
};
describe('03 手刻的 XGBoost', () => {
  it.each(Object.entries(answers.lambda))('λ=%s：第一棵樹跟真的 xgboost 同樣的切點、葉子值', (key, want) => {
    const lambda = Number(key);
    const f = fit(lambda);
    const mine = flatten(f.tree, 0.1, lambda);
    expect(mine.map((n) => n.f)).toEqual(want.first.map((n) => (n as { f?: number }).f));
    mine.forEach((n, i) => {
      const w = want.first[i] as Record<string, number>;
      expect(n.cover).toBeCloseTo(w.cover, 2);
      if ('leaf' in w) expect(n.leaf).toBeCloseTo(w.leaf, 4);
      else expect(n.cut).toBe(w.cut);
    });
    // 種滿 300 棵很慢，只種預設的那個；其他的在 boosting.sim.test.ts
    if (lambda === 1) expect(f.grow().score).toBeCloseTo(want.acc, 6);
  });
  it('人少的格子被 λ 壓得比較多；影子數就是 λ ÷ p(1−p)', () => {
    const f = fit(8);
    const few = f.leaves.reduce((a, b) => (b.rows.length < a.rows.length ? b : a));
    const many = f.leaves.reduce((a, b) => (b.rows.length > a.rows.length ? b : a));
    expect(volume(8, few)).toBeLessThan(0.2);
    expect(volume(8, many)).toBeGreaterThan(0.85);
    expect(ghosts(1, many)).toBe(4);
  });
});

describe('04 early stopping', () => {
  const c = valley(0.1, 3).reach();
  it('驗證曲線跟 xgboost 一路對得上，耐心 20 停在同一棵', () => {
    expect(off(answers.val4, c.val)).toBeLessThan(0.0001);
    const { best } = earlyStop(c.val, 20);
    expect(best).toBe(answers.best4);
    expect(best).toBe(96);
    expect(c.test(best)).toBeCloseTo(answers.acc4, 6);
  });
  it('耐心 1 停得太早，訓練誤差一路都在掉', () => {
    const { best, stop } = earlyStop(c.val, 1);
    expect(best).toBeLessThan(c.bottom / 2);
    expect(stop).toBe(best + 1);
    for (let i = 1; i < 300; i++) expect(c.train[i]).toBeLessThan(c.train[i - 1]);
  });
  it('規則本身：連續 patience 棵沒有更低才停', () => {
    const val = [5, 4, 4.5, 4.4, 3, 3.1, 3.2, 3.3, 2];
    expect(earlyStop(val, 1)).toEqual({ best: 1, stop: 2 });
    expect(earlyStop(val, 3)).toEqual({ best: 4, stop: 7 });
    expect(earlyStop(val, 9)).toEqual({ best: 8, stop: 8 });
  });
});

describe('05 九次機會', () => {
  it('方格只試到三個 learning_rate，亂抽試到九個', () => {
    const kinds = (p: number[][]) => new Set(p.map((x) => x[0])).size;
    expect(kinds(picksOf('grid', 42))).toBe(3);
    for (let s = 0; s <= 42; s++) expect(kinds(picksOf('both', s))).toBe(9);
    expect(picksOf('grid', 7)).toHaveLength(9);
  });
  it('內插出來的高度，跟真的拿那組參數去跑差不到 0.006', () => {
    for (const [lr, sub, want] of terrain.check) expect(Math.abs(height(lr, sub) - want)).toBeLessThan(0.006);
    expect(height(terrain.rates[8], terrain.subs[3])).toBeCloseTo(terrain.score[3][8], 6);
  });
  it('換 learning_rate 差很多，換 subsample 差很少；亂抽多半贏過方格', () => {
    const col = terrain.score[0].map((_, i) => terrain.score.map((r) => r[i]));
    const spread = (a: number[]) => Math.max(...a) - Math.min(...a);
    const byRate = spread(terrain.score[4]);
    const bySub = Math.max(...col.map(spread));
    expect(byRate).toBeGreaterThan(bySub * 4);
    // 課文寫了 42 次
    expect([wins('both'), wins('rate')]).toEqual([42, 42]);
    expect(wins('sub')).toBeLessThan(30);
    expect(bestOf(picksOf('both', 42))).toBeLessThanOrEqual(PEAK);
  });
});

describe('06 七刀', () => {
  const left = (info: number, who: 'LGBMClassifier' | 'XGBClassifier', n: number) => remaining(ROOTS[info], autoCut(ROOTS[info], who, n)) * ROOTS[info].left;
  it.each([2, 15] as const)('n_informative=%i：剩下的錯跟真的 LightGBM、XGBoost 差不到 1.5%', (info) => {
    const a: Record<string, number> = leafwise[info].answers;
    for (const n of [2, 4, 6, 8]) {
      expect(left(info, 'LGBMClassifier', n) / a[`leaf${n}`], `leaf ${n}`).toBeCloseTo(1, 1.5);
      expect(left(info, 'XGBClassifier', n) / a[`level${n}`], `level ${n}`).toBeCloseTo(1, 1.5);
    }
  });
  it('有用的欄位少，挑著切才划算；到處都一樣難就沒差', () => {
    const gap = (info: number) => (left(info, 'XGBClassifier', 8) - left(info, 'LGBMClassifier', 8)) / ROOTS[info].left;
    expect(gap(2)).toBeGreaterThan(0.02);
    expect(gap(15)).toBeLessThan(0.005);
  });
  it('每次挑最賺的，在這兩份資料上就是八片葉子能做到的最好', () => {
    /** 用 n 片葉子最少能剩多少錯 */
    const best = (b: Bud, n: number): number => {
      if (n === 1 || !b.kids) return b.left;
      let low = Infinity;
      for (let k = 1; k < n; k++) low = Math.min(low, best(b.kids[0], k) + best(b.kids[1], n - k));
      return low;
    };
    for (const info of [2, 15]) expect(left(info, 'LGBMClassifier', 8)).toBeCloseTo(best(ROOTS[info], 8), 6);
  });
  it('葉子一片不少：切七刀剛好八片，人數加起來是 32000', () => {
    const leaves = leavesOf(ROOTS[2], autoCut(ROOTS[2], 'LGBMClassifier', 8));
    expect(leaves).toHaveLength(8);
    expect(leaves.reduce((s, l) => s + l.n, 0)).toBe(32000);
  });
});

describe('07 六條路', () => {
  it('六條路平均，跟 shap.TreeExplainer 算的一樣', () => {
    for (const row of [0, 1, 17, 60, 113]) {
      const v = nodesOf(row);
      expect(off(shapley(v), answers.shap[row]), `第 ${row} 筆`).toBeLessThan(0.001);
      expect(v[7]).toBeCloseTo(answers.margin[row], 3);
      expect(v[0]).toBeCloseTo(answers.shapBase, 3);
    }
  });
  it('每條路都從同一點走到同一點，但同一個特徵推的量不一樣', () => {
    const v = nodesOf(0);
    const all = ORDERS.map((o) => walk(v, o));
    for (const p of all) expect(p[0] + p[1] + p[2]).toBeCloseTo(v[7] - v[0], 9);
    expect(Math.max(...all.map((p) => p[0])) - Math.min(...all.map((p) => p[0]))).toBeGreaterThan(0.3);
  });
});

describe('08 拆開測試集', () => {
  it('調參與測試結果跟 notebook 印的一樣：CV 0.989、第 186 棵、測試 0.9889', () => {
    expect(kaggle.cv[BY_CV[0]]).toBeCloseTo(0.989, 3);
    expect(kaggle.trees[BY_CV[0]]).toBe(186);
    expect(kaggle.exams[0][BY_CV[0]] / 1e5).toBeCloseTo(0.9889, 4);
  });
  it('名次是一到二十各一個', () => {
    expect([...rank(kaggle.cv)].sort((a, b) => a - b)).toEqual(Array.from({ length: TEAMS }, (_, i) => i));
    expect(CV_RANK[BY_CV[0]]).toBe(0);
    expect(rank([0.3, 0.9, 0.5])).toEqual([2, 0, 1]);
  });
  it('真正的測試集上名次有洗牌，但不是完全亂掉', () => {
    const now = examRank(0);
    expect(now).not.toEqual(CV_RANK);
    const d2 = now.reduce((s, r, i) => s + (r - CV_RANK[i]) ** 2, 0);
    expect(1 - (6 * d2) / (TEAMS * (TEAMS ** 2 - 1))).toBeGreaterThan(0.3);
  });
  it('重抽 200 份考卷，冠軍不會每次都同一組', () => {
    expect(CROWNS.reduce((a, b) => a + b, 0)).toBe(200);
    expect(CROWNS.filter((n) => n > 0).length).toBeGreaterThanOrEqual(3);
    expect(CROWNS[BY_CV[0]]).toBe(62); // 課文寫了這個數字
  });
});
