/** 瀏覽器裡算的，跟真的 scikit-learn 對答案。answers.json 由 data.py 產生 */
import { describe, expect, it } from 'vitest';
import * as c1 from '../cells/ml/scikit-learn/01-worldview';
import * as c2 from '../cells/ml/scikit-learn/02-classification';
import * as c3 from '../cells/ml/scikit-learn/03-regression';
import * as c4 from '../cells/ml/scikit-learn/04-preprocessing';
import * as c5 from '../cells/ml/scikit-learn/05-evaluation';
import * as c6 from '../cells/ml/scikit-learn/06-unsupervised';
import * as c7 from '../cells/ml/scikit-learn/07-trees';
import { createRng } from '@/lib/kit';
import answers from './answers.json';
import { coast } from './coast';
import { toss, TRIES } from './coin';
import { IRIS } from './data';
import { crossVal, folds, impurity, kmeans, knn, leafAt, leaves, type Pt } from './models';

/** 在 40×40 的格點上問一遍，跟 sklearn 的答案有幾成一樣 */
function same(predict: (x: number, y: number) => number, { x, y, z }: { x: number[]; y: number[]; z: string }): number {
  let hit = 0;
  for (let i = 0; i < 1600; i++) {
    const at = (r: number[], k: number) => r[0] + ((r[1] - r[0]) * k) / 39;
    hit += Number(predict(at(x, i % 40), at(y, Math.floor(i / 40))) === Number(z[i]));
  }
  return hit / 1600;
}

describe('01 四個模型', () => {
  it.each(c1.WHO)('%s 的準確率跟 sklearn 一樣，整片平面的答案也一樣', (who) => {
    expect(c1.accuracy(who)).toBeCloseTo(answers.worldview[who].score, 10);
    expect(same(c1.fitted(who).predict, answers.worldview[who])).toBeGreaterThan(0.998);
  });
  it('一打開那朵花，四個模型意見不合', () => {
    expect(c1.WHO.map((who) => c1.fitted(who).predict(5, 1.6))).toEqual([1, 2, 1, 2]);
  });
});

describe('02 貼錯標籤', () => {
  it.each(answers.neighbors)('k=$k：準確率與平面都對得上', ({ k, score, ...grid }) => {
    expect(c2.accuracy(0, IRIS.y[IRIS.train[0]], k)).toBeCloseTo(score, 10);
    const y = IRIS.train.map((i) => IRIS.y[i]);
    y[84] = 0;
    const X = IRIS.train.map((i) => IRIS.sepal[i]);
    // 有幾朵花量出來一模一樣卻不同種，只問一個鄰居時挑到哪朵都對
    expect(same(knn(X, y, k).predict, grid)).toBeGreaterThan(k === 1 ? 0.97 : 0.995);
  });
  it('只問一個鄰居被騙走 5% 以上，問 9 個就幾乎騙不動；全部都問，答案只剩一種', () => {
    const sea = c2.survey(80, 50);
    const honest = IRIS.train.map((i) => IRIS.y[i]);
    const lie = honest.map((v, i) => (i === 84 ? 0 : v));
    const stolen = (k: number) => {
      const was = c2.rule(sea, honest, k);
      return c2.rule(sea, lie, k).filter((v, i) => v !== was[i]).length / was.length;
    };
    expect(stolen(1)).toBeGreaterThan(0.05);
    expect(stolen(9)).toBeLessThan(0.01);
    expect(new Set(c2.rule(sea, honest, 112)).size).toBe(1);
  });
  it('海岸線把一塊地圍成一圈', () => {
    const loops = coast([0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0], 4, 4, 1, 0);
    expect(loops).toHaveLength(1);
  });
});

describe('03 多項式', () => {
  it('一到九次的兩個 R² 都跟 sklearn 一樣', () => {
    answers.poly.forEach(([seen, fresh], i) => {
      expect(c3.FITS[i].seen).toBeCloseTo(seen, 3);
      expect(c3.FITS[i].fresh).toBeCloseTo(fresh, 2);
    });
  });
  it('看過的只升不降，沒看過的 2 次最好、9 次是負的', () => {
    const seen = c3.FITS.map((f) => f.seen);
    expect(seen.every((v, i) => !i || v >= seen[i - 1])).toBe(true);
    expect(Math.max(...c3.FITS.map((f) => f.fresh))).toBe(c3.FITS[1].fresh);
    expect(c3.FITS[8].fresh).toBeLessThan(-1);
  });
});

describe('04 標準化', () => {
  it('準確率與每一瓶的五個鄰居都對得上', () => {
    expect(c4.accuracy(false)).toBeCloseTo(answers.scale.raw, 10);
    expect(c4.accuracy(true)).toBeCloseTo(answers.scale.scaled, 10);
    const match = (on: boolean, all: number[][]) => all.filter((ids, i) => [...c4.near(i, on)].sort((a, b) => a - b).join() === ids.join()).length;
    expect(match(true, answers.scale.scaled_near)).toBe(45);
    expect(match(false, answers.scale.raw_near)).toBe(45);
  });
});

describe('05 門檻', () => {
  it('每個門檻的準確率、抓到與嚇到的人數', () => {
    for (const [t, accuracy, recall, scared] of answers.threshold.at) {
      const n = c5.tally(t);
      expect(n.accuracy).toBeCloseTo(accuracy, 10);
      expect(n.caught / 5).toBeCloseTo(recall, 10);
      expect(n.scared).toBe(scared);
    }
  });
});

describe('那句話和畫面要說同一件事', () => {
  it('02：騙得到的才說整塊地跟著錯，騙不到就叫人換一朵', () => {
    const sea = c2.survey(60, 40);
    const honest = IRIS.train.map((i) => IRIS.y[i]);
    const was = c2.rule(sea, honest, 1);
    const shares = honest.map((k, i) => c2.rule(sea, honest.map((v, n) => (n === i ? (k + 1) % 3 : v)), 1).filter((v, p) => v !== was[p]).length / was.length);
    // 兩種花都很多，所以兩句話都會有人看到
    expect(shares.filter((s) => s < 0.01).length).toBeGreaterThan(40);
    expect(shares.filter((s) => s >= 0.01).length).toBeGreaterThan(15);
    expect(c2.verdict(1, 0.065)).toContain('整塊地');
    expect(c2.verdict(1, 0.002)).toContain('只騙走 0.2%');
    expect(c2.verdict(75, 0.098)).toContain('9.8%');
  });
  it('04：沒換人就不提紅線，留下三個以上不說「只剩」', () => {
    const kept = Array.from({ length: 45 }, (_, i) => c4.near(i, true).filter((n) => c4.near(i, false).includes(n)).length);
    expect(kept[6]).toBe(5);
    expect(c4.verdict(5)).not.toContain('紅線');
    for (const k of kept.filter((n) => n >= 3)) expect(c4.verdict(k)).not.toContain('只剩');
    expect(c4.verdict(kept[1])).toContain('只換掉 1 個');
  });
  it('05：拉到底不能說比較有用。0.04 抓齊，再低只多嚇到人', () => {
    expect(c5.ENOUGH).toBe(0.04);
    expect(c5.verdict(0.04)).toContain('比較有用');
    for (const t of c5.TS.filter((v) => v < c5.ENOUGH)) expect(c5.verdict(t)).not.toContain('比較有用');
    expect(c5.verdict(0.01)).toContain('95 個裡只有 5 個有病');
    expect(c5.verdict(0.5)).toContain('一個病人都沒抓到');
  });
});

describe('06 KMeans', () => {
  it('走幾步、inertia 多少，都跟 sklearn 一樣', () => {
    for (const { start, steps, inertia } of answers.kmeans) {
      const walk = kmeans(IRIS.pca, start.map((i) => IRIS.pca[i]));
      expect(walk.inertia(Math.min(steps, walk.steps.length - 1))).toBeCloseTo(inertia, 3);
    }
    expect(answers.kmeans10).toBeCloseTo(c6.BEST, 1);
  });
  it('預設的起點走得到最好，150 朵對上 123 朵（課文也這樣寫）；卡住的那種，用最好的配法也只有 87 朵', () => {
    const good = c6.run([48, 49, 47]);
    expect(c6.stuck(good)).toBe(false);
    expect(good.agree).toBe(123);
    const bad = c6.run([98, 18, 47]);
    expect(c6.stuck(bad)).toBe(true);
    expect(bad.agree).toBe(87);
    expect([...bad.hue].sort()).toEqual([0, 1, 2]);
  });
  it('畫面上講的機會：左邊剛好兩個起點，五次有四次卡；隨便挑，五次一次；照提示把黃圈拖到右邊，九成會卡', () => {
    const rng = createRng(6);
    const some = (n: number, ok: (s: number[]) => boolean) => {
      let [all, hit] = [0, 0];
      while (all < n) {
        const start = [0, 0, 0].map(() => rng.int(0, 149));
        if (new Set(start).size < 3 || !ok(start)) continue;
        all++;
        hit += Number(c6.stuck(c6.run(start)));
      }
      return hit / n;
    };
    expect(Math.abs(some(400, (s) => c6.onLeft(s) === 2) - 0.8)).toBeLessThan(0.07);
    expect(Math.abs(some(400, () => true) - 0.2)).toBeLessThan(0.07);
    expect(some(200, (s) => c6.onLeft(s) === 1)).toBeLessThan(0.03);
    const right = Array.from({ length: 100 }, (_, i) => c6.stuck(c6.run([48, 49, 50 + i]))).filter(Boolean);
    expect(right.length).toBeGreaterThan(85);
  });
  it('說「左邊一群站了兩個叉叉」的時候，真的是兩個', () => {
    for (const start of [[9, 41, 48], [98, 18, 47], [8, 1, 10], [48, 49, 120]]) {
      const r = c6.run(start);
      const labels = r.walk.labels(r.steps);
      expect(c6.stuck(r)).toBe(true);
      expect(new Set(labels.slice(0, 50)).size).toBe(2);
      expect(c6.verdict(start, r, true)).toContain('左邊一群站了兩個叉叉');
    }
  });
});

describe('07 樹', () => {
  it('第一刀、葉子數、兩個分數都跟 sklearn 一樣', () => {
    expect([c7.FIRST.axis, c7.FIRST.at]).toEqual([0, 12.745]);
    answers.trees.forEach((t, i) => {
      const { root, train, test } = c7.forest(i + 1);
      expect(leaves(root)).toHaveLength(t.leaves);
      expect(train).toBeCloseTo(t.train, 10);
      expect(test).toBeCloseTo(t.test, 10);
      expect(same((x, y) => leafAt(root, x, y).label, t)).toBe(1);
    });
  });
  it('兩欄每個位置都試過，沒有比它更乾淨的第一刀', () => {
    for (const axis of [0, 1] as const) for (const p of c7.TRAIN.X) expect(impurity(c7.TRAIN.X, c7.TRAIN.y, { axis, at: p[axis] })).toBeGreaterThanOrEqual(c7.LEAST - 1e-9);
  });
});

describe('08 丟銅板', () => {
  it('5 折交叉驗證跟 cross_val_score 一樣', () => {
    const { X, y, cv } = answers.coin;
    for (const [k, v] of Object.entries(cv)) expect(crossVal(X as unknown as Pt[], y, Number(k))).toBeCloseTo(v, 10);
    expect([0, 1, 2, 3, 4].map((f) => folds(y).filter((v) => v === f).length)).toEqual([10, 10, 10, 10, 10]);
  });
  it('一打開那批銅板：試一百組挑到七成，拆開測試集不到六成', () => {
    const { tries, best } = toss(8);
    expect(tries).toHaveLength(TRIES);
    expect(tries[best[99]].cv).toBeGreaterThanOrEqual(0.7);
    expect(tries[best[99]].test).toBeLessThan(0.6);
  });
});
