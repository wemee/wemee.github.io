/** 資料科學八格的計算，對 pandas、scipy、scikit-learn 算好的答案（notebooks/gen_ds_cells.py 產生） */
import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { corr, familySize, PEOPLE, rate } from './titanic';
import answers from './titanic.answers.json';
import { duplicated, twins } from './cells/ds/data-analysis/02-data-cleaning';
import { mean, pivot, type Index } from './cells/ds/data-analysis/03-eda';
import { bars, looks } from './cells/ds/data-analysis/04-visualization';
import { carve, column, disc, islands } from './cells/ds/data-analysis/05-feature-engineering';
import { chi2, erfc, gap, MISSED, sample } from './cells/ds/data-analysis/06-statistical-testing';
import { LINE, MODEL, predict, PROBA, rank, row, steps } from './cells/ds/data-analysis/07-analysis-to-model';
import { BASE, NEVER, score } from './cells/ds/data-analysis/08-project';

const SURVIVED = PEOPLE.map((p) => Number(p.alive));

it('01 名單：891 人，342 人生還，177 人年齡不詳', () => {
  expect(PEOPLE.length).toBe(891);
  expect(SURVIVED.reduce((a, b) => a + b)).toBe(342);
  expect(rate(PEOPLE)).toBeCloseTo(0.3838, 4);
  expect(PEOPLE.filter((p) => p.age === null).length).toBe(177);
});

it('02 重複列：補不補年齡差 5 列，刪掉以後生還率變成 41.3%', () => {
  const gone = duplicated(twins(true));
  expect(gone.length).toBe(answers.duplicates.filled);
  expect(duplicated(twins(false)).length).toBe(answers.duplicates.unfilled);
  const kept = PEOPLE.filter((p) => !gone.includes(p));
  expect(kept.length).toBe(answers.duplicates.kept);
  expect(rate(kept)).toBeCloseTo(answers.duplicates.rate, 6);
  // 那四兄弟
  expect(twins(true).filter((g) => g[0].sibsp === 8 && g.length === 4).length).toBe(1);
});

it('03 樞紐表和 pandas 一樣，三等艙的女性剛好一半', () => {
  for (const [key, table] of Object.entries(answers.pivot)) {
    const [index, col] = key.split('|');
    const rooms = pivot(index as Index, col === 'class');
    expect(rooms.length).toBe(Object.keys(table).length);
    for (const r of rooms) {
      const [want, n] = (table as unknown as Record<string, [number, number]>)[r.col ? `${r.row}|${r.col}` : r.row];
      expect(mean(r)).toBeCloseTo(want, 5);
      expect(r.people.length).toBe(n);
    }
  }
  const third = pivot('sex', true).find((r) => r.row === 'female' && r.col === 'Third')!;
  expect([third.alive, third.people.length]).toEqual([72, 144]);
});

it('03 兩個港口的差距，照艙等分開只小了三分之一：三等艙還是 0.38 對 0.19', () => {
  const at = (row: string, col: string | null) => pivot('embark_town', col !== null).find((r) => r.row === row && r.col === col)!;
  expect(mean(at('Cherbourg', 'Third'))).toBeCloseTo(0.38, 2);
  expect(mean(at('Southampton', 'Third'))).toBeCloseTo(0.19, 2);
  const raw = mean(at('Cherbourg', null)) - mean(at('Southampton', null));
  // 兩港都換成一樣的艙等組成，還差多少
  const both = (col: string) => at('Cherbourg', col).people.length + at('Southampton', col).people.length;
  const cols = ['First', 'Second', 'Third'];
  const all = cols.reduce((n, c) => n + both(c), 0);
  const left = cols.reduce((sum, c) => sum + (both(c) / all) * (mean(at('Cherbourg', c)) - mean(at('Southampton', c))), 0);
  expect(raw).toBeCloseTo(0.217, 3);
  expect(left / raw).toBeCloseTo(0.65, 2);
});

it('04 頭等和三等真的差 2.6 倍，y 軸從 0.2 開始就看起來差 10 倍', () => {
  const all = bars('class');
  expect(all.map((b) => b.mean)).toEqual([expect.closeTo(0.6296, 4), expect.closeTo(0.4728, 4), expect.closeTo(0.2424, 4)]);
  expect(looks(all, 0, 1)).toBeCloseTo(2.6, 1);
  expect(looks(all, 0.2, 0.7)).toBeCloseTo(10.1, 1);
  expect(looks(all, 0.3, 1)).toBe(Infinity);
  // 誤差棒是重抽的 95% 區間，用真的重抽一次對
  const rng = createRng(1);
  const [first] = all;
  const n = first.people.length;
  const draws = Array.from({ length: 1000 }, () => {
    let hit = 0;
    for (let i = 0; i < n; i++) hit += Number(rng.next() < first.mean);
    return hit / n;
  }).sort((a, b) => a - b);
  expect(first.ci[0]).toBeCloseTo(draws[25], 1);
  expect(first.ci[1]).toBeCloseTo(draws[975], 1);
});

describe('05 家庭人數', () => {
  it('相關係數和 pandas 一樣', () => {
    expect(corr(PEOPLE.map(familySize), SURVIVED)).toBeCloseTo(answers.corr.family_size, 5);
    expect(corr(column(false), SURVIVED)).toBeCloseTo(answers.corr['sibsp+1'], 5);
    expect(carve(true, 1, 1).corr).toBeCloseTo(answers.corr['family 1-1'], 5);
    expect(carve(true, 2, 4).corr).toBeCloseTo(answers.corr['family 2-4'], 5);
    expect(carve(false, 2, 3).corr).toBeCloseTo(answers.corr['sibsp 2-3'], 5);
  });
  it('0.28 是所有圈法裡最好的，拿掉 parch 就到不了', () => {
    const sizes = [1, 2, 3, 4, 5, 6, 7, 8, 11];
    const best = (parch: boolean) => Math.max(...sizes.flatMap((lo) => sizes.map((hi) => carve(parch, lo, hi).corr || 0)));
    expect(best(true)).toBeCloseTo(0.28, 2);
    expect(best(false)).toBeCloseTo(0.178, 3);
  });
  it('每個人都站在自己的島上', () => {
    expect(islands(true).map((i) => [i.size, i.people.length])).toEqual([[1, 537], [2, 161], [3, 102], [4, 29], [5, 15], [6, 22], [7, 12], [8, 6], [11, 7]]);
    const spots = disc(537, 10);
    expect(new Set(spots.map((s) => `${s.x},${s.y}`)).size).toBe(537);
  });
  it('一個人都沒圈到，或全圈到，相關係數就是 NaN', () => {
    expect(carve(true, 9, 10).corr).toBeNaN();
    expect(carve(true, 1, 11).corr).toBeNaN();
  });
});

describe('06 檢定', () => {
  it('抽到的人和 df.sample 一樣', () => {
    for (const [key, want] of Object.entries(answers.sample)) {
      const [n, seed] = key.split('/').map(Number);
      expect(sample(n, seed).slice(0, 10).map((p) => p.i)).toEqual(want);
    }
  });
  it('卡方與 p 值和 scipy 一樣，小到 1e-58 也對', () => {
    for (const [key, [x, p]] of Object.entries(answers.chi2)) {
      const [n, seed] = key.split('/').map(Number);
      const got = chi2(sample(n, seed));
      expect(got.chi2 / x).toBeCloseTo(1, 8);
      expect(got.p / p).toBeCloseTo(1, 6);
    }
    expect(erfc(1.9999) / erfc(2.0001)).toBeCloseTo(1, 2);
  });
  it('只看 10 個人，換 31 批都看不出差別；20 個人也還有 13 批看不出來；80 個人每一批都看得出來', () => {
    const missed = (n: number) => Array.from({ length: 31 }, (_, seed) => chi2(sample(n, seed)).p).filter((p) => p > 0.05).length;
    for (const n of [10, 20, 40, 80, 160]) expect(missed(n), `${n} 個人`).toBe(MISSED[n] ?? 0);
  });
  it('重發牌子，差距以 0 為中心，碰不到真的那次', () => {
    const rng = createRng(7);
    const pile = Array.from({ length: 1000 }, () => gap(PEOPLE, rng.shuffle(SURVIVED)));
    expect(gap(PEOPLE, SURVIVED)).toBeCloseTo(0.5531, 4);
    expect(Math.abs(pile.reduce((a, b) => a + b) / 1000)).toBeLessThan(0.005);
    expect(Math.max(...pile.map(Math.abs))).toBeLessThan(0.2);
  });
});

describe('07 模型', () => {
  it('係數就是 notebook 學到的，機率和 predict_proba 一樣', () => {
    expect([...MODEL.coef]).toEqual(answers.logistic.coef);
    expect(MODEL.intercept).toBe(answers.logistic.intercept);
    expect([...MODEL.mean]).toEqual(answers.logistic.train_mean);
    answers.logistic.asked.forEach((x, k) => expect(predict(x)).toBeCloseTo(answers.logistic.proba[k], 6));
  });
  it('箭頭從平均的乘客一路接到你的機率', () => {
    const you = [3, 1, 28, 8, 1];
    const path = steps(you);
    expect(path[0].from).toBeCloseTo(predict(MODEL.mean), 10);
    path.slice(1).forEach((s, k) => expect(s.from).toBe(path[k].to));
    expect(path[4].to).toBeCloseTo(predict(you), 10);
  });
  it('排隊的位置跟著機率走', () => {
    expect(rank(0)).toBe(0);
    expect(rank(1)).toBe(1);
    const at = LINE.findIndex((p) => PROBA[p.i] === predict(row(LINE[400])));
    expect(Math.abs(rank(PROBA[LINE[400].i]) - at / 891)).toBeLessThan(0.02);
  });
});

describe('08 森林', () => {
  it('每一句話裡的數字', () => {
    expect(BASE).toBe(549);
    expect(score('11111')).toBe(728);
    expect(score('11101')).toBe(728 - 7);
    expect(score('10111')).toBe(728 - 125);
    expect(score('01111')).toBe(728 + 1);
    expect(score('01000')).toBe(728 - 27);
    expect(score('00100')).toBeLessThan(BASE);
  });
  it('一次都沒猜中的 23 個人，全是獨自上船、活下來的男人', () => {
    expect(NEVER.length).toBe(23);
    for (const p of NEVER) expect([p.sex, p.alive, familySize(p)]).toEqual(['male', true, 1]);
  });
});
