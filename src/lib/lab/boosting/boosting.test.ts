import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bestOf, height, PEAK, picksOf, wins } from '../cells/ml/boosting/05-tuning';
import { boost, mean, remark as say02 } from '../cells/ml/boosting/02-gradient-boosting';
import { about, FORESTS, hard, KINDS, lonely, QUEUE, remark as say01, tally, TREES, TRUTH, verdict } from '../cells/ml/boosting/01-ensembles';
import { fit, ghosts, remark as say03, volume } from '../cells/ml/boosting/03-xgboost';
import { earlyStop, remark as say04, valley } from '../cells/ml/boosting/04-overfitting';
import { autoCut, foot, layout as treeLayout, leavesOf, remaining, remark as say06, ROOTS, type Bud } from '../cells/ml/boosting/06-lightgbm';
import { compare, hits, nodesOf, odds, remark as say07, signs, spots } from '../cells/ml/boosting/07-shap';
import { BY_CV, champion, CROWNS, CV_RANK, examRank, rank, remark as say08, TEAMS } from '../cells/ml/boosting/08-kaggle';
import answers from './data/answers.json';
import curve from './data/curve.json';
import kaggle from './data/kaggle.json';
import leafwise from './data/leafwise.json';
import terrain from './data/terrain.json';
import { createRng } from '@/lib/kit/rng';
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

/** 手機兩行放得下 38 個中文字寬 */
const width = (s: string) => [...s.replace(/`/g, '')].reduce((n, c) => n + (c > '\u2e7f' ? 1 : 0.56), 0);
const NAMES3 = ['凹點', '周長', '紋理'];

describe('每一種設定下，那句話都要跟圖上的數字對得上', () => {
  const said = new Set<string>();
  const keep = (s: string | null) => (s && said.add(s), s ?? '');

  it('01：說「幾乎全票通過」的時候真的有九成', () => {
    for (const copy of [false, true]) {
      for (const n of [1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 75, 100, 150, 200]) {
        const f = copy ? FORESTS.copied : FORESTS.mixed;
        const { wrong } = tally(f, n);
        expect(keep(say01(copy, n))).toContain(`錯 ${wrong.length} 個`);
        for (const i of wrong) {
          const s = keep(about(copy, n, i));
          const most = Math.max(f.ones[n][i], n - f.ones[n][i]) / n;
          if (s.includes('全票')) expect([most >= 0.9, most < 1], s).toEqual([true, s.includes('幾乎')]);
        }
      }
    }
  });
  it('01：200 棵各看各的也看錯，才能說他真的難；其他人要說救得回來', () => {
    const fate: Record<string, number> = {};
    // 上萬句，每句都 expect 會很慢：先把不對的收起來
    const bad: string[] = [];
    for (const copy of [false, true]) {
      for (const n of [1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 75, 100, 150, 200]) {
        const f = copy ? FORESTS.copied : FORESTS.mixed;
        for (const i of tally(f, n).wrong) {
          const s = about(copy, n, i);
          const saved = verdict(FORESTS.mixed, TREES, i) === TRUTH[i];
          if (s.includes('真的難') === saved || /救回來了|各看各的就對了/.test(s) !== saved || s.includes('平手') !== (f.ones[n][i] * 2 === n)) bad.push(s);
          if (!copy && n === 1) fate[saved ? '救回來' : '真的難'] = (fate[saved ? '救回來' : '真的難'] ?? 0) + 1;
        }
        for (let i = 0; i < TRUTH.length; i++) if (verdict(f, n, i) === TRUTH[i] && !keep(about(copy, n, i)).includes('，對了。')) bad.push(about(copy, n, i));
      }
    }
    expect(bad).toEqual([]);
    // 課文寫了這兩個數字
    expect(fate).toEqual({ 救回來: 42, 真的難: 15 });
    expect(tally(FORESTS.mixed, TREES).wrong.every(hard)).toBe(true);
  });
  it('02：說「補完了」就是已經低於雜訊，說「還沒」就是還沒', () => {
    for (const depth of [1, 2, 3, 5]) {
      for (const lr of [0.05, 0.1, 0.3, 0.5, 1]) {
        for (const n of [0, 1, 3, 8, 12, 24, 40, 60]) {
          const now = boost(curve.y, n, lr, depth);
          const s = keep(say02(lr, depth, now));
          if (/補的(多半|就)是雜訊|背起來/.test(s)) expect(now.mse, s).toBeLessThan(0.09);
          if (/還沒補完|還有/.test(s)) expect(now.mse, s).toBeGreaterThanOrEqual(0.09);
        }
      }
    }
  });
  it('03：只有停在 1 的時候才說那是預設；百分比就是那一格的音量', () => {
    for (const lambda of [0, 0.5, 1, 2, 4, 8, 16]) {
      const s = keep(say03(lambda));
      const few = fit(lambda).leaves.reduce((a, b) => (b.rows.length < a.rows.length ? b : a));
      expect(s.includes('預設的 λ')).toBe(lambda === 1);
      if (lambda) expect(s).toContain(`${Math.round(volume(lambda, few) * 100)}%`);
    }
    expect(say03(1)).toContain('54%');
    expect(say03(0.5)).toContain('70%');
  });
  it('04：說停在谷底就真的是谷底，訓練誤差到那裡也真的一路在掉', () => {
    for (const lr of [0.3, 0.5]) {
      const c = valley(lr, 3).reach();
      for (const patience of [1, 5, 20, 100]) {
        const { best, stop } = earlyStop(c.val, patience);
        const s = keep(say04(lr, patience, c, best, stop));
        expect(s.includes('真正的谷底還在')).toBe(best !== c.bottom);
        if (s.includes('都還在掉')) for (let i = 1; i <= stop; i++) expect(c.train[i]).toBeLessThan(c.train[i - 1]);
      }
    }
  });
  it('06：兩種長法、自己亂切，說的百分比和誰比較低都對', () => {
    for (const root of [ROOTS[2], ROOTS[15]]) {
      for (let size = 2; size <= 8; size++) {
        const [best, flat] = (['LGBMClassifier', 'XGBClassifier'] as const).map((who) => remaining(root, autoCut(root, who, size)));
        for (const who of ['LGBMClassifier', 'XGBClassifier'] as const) expect(keep(say06(root, who, size, [])).includes('一樣的地方') || say06(root, who, size, []).includes('地方都一樣')).toBe(flat - best < 1e-9);
      }
      for (const cuts of wild(root, 200)) {
        const now = remaining(root, cuts);
        const best = remaining(root, autoCut(root, 'LGBMClassifier', 8));
        expect(now).toBeGreaterThanOrEqual(best - 1e-9);
        expect(keep(say06(root, 'you', 8, cuts)).includes('一模一樣')).toBe(now <= best + 1e-9);
      }
    }
  });
  it('07：114 個人，誰往上推、誰往下拉都照他自己的數字講', () => {
    let clash = 0;
    for (let row = 0; row < 114; row++) {
      const v = nodesOf(row);
      const s = keep(say07(row, v));
      const push = shapley(v);
      expect(s).toContain(v[7] > 0 ? '偏良性' : '偏惡性');
      const [, up] = /([^：，]*?)卻?往上推/.exec(s) ?? [];
      const [, down] = /([^：，]*?)卻?往下拉/.exec(s) ?? [];
      if (s.includes('卻')) {
        clash++;
        NAMES3.forEach((name, f) => {
          if (up!.includes(name)) expect(push[f], s).toBeGreaterThan(0);
          if (down!.includes(name)) expect(push[f], s).toBeLessThan(0);
          if (Math.abs(push[f]) >= 0.05) expect(up!.includes(name) || down!.includes(name), s).toBe(true);
        });
      } else if (s.includes('一路')) {
        // 十二段路真的沒有一段反方向（0.05 以內圖上看不出來）
        const way = s.includes('一路往上') ? 1 : -1;
        for (const o of ORDERS) for (const x of walk(v, o)) expect(x * way, s).toBeGreaterThan(-0.05);
      }
    }
    expect(clash).toBeGreaterThan(40);
    expect(say07(3, nodesOf(3))).toBe('第 3 位偏惡性：周長往下拉，凹點、紋理卻往上推。');
    expect(odds(nodesOf(3)[7])).toEqual(['惡性', '78.8%']);
    expect(odds(answers.margin[0])).toEqual(['惡性', '>99.9%']);
  });
  it('07：兩條路推的量印出來一樣，就不能說「變成」', () => {
    let flat = 0;
    const bad: string[] = [];
    for (let row = 0; row < 114; row++) {
      const paths = ORDERS.map((o) => walk(nodesOf(row), o));
      for (const a of paths) {
        for (const b of paths) {
          if (a === b) continue;
          const s = keep(compare(a, b, 4));
          const [, from, to] = /從 (\S+) 變成 (\S+)。/.exec(s) ?? [];
          const far = Math.max(...a.map((x, f) => Math.abs(x - b[f])));
          flat += Number(!from);
          if (from ? from === to : far >= 0.01) bad.push(s);
        }
      }
    }
    expect(bad).toEqual([]);
    expect(flat).toBe(6);
  });
  it('08：押的那棵拿冠軍，每一份考卷都先說押中了', () => {
    const hits = new Array(TEAMS + 1).fill(0);
    const bad: string[] = [];
    for (let open = 1; open <= 201; open++) {
      for (let place = 1; place <= TEAMS; place++) {
        const s = keep(say08(open, place));
        const won = champion(open) === place;
        if (s.startsWith('押中了！') !== won) bad.push(`第 ${open} 次押第 ${place} 名：${s}`);
        if (open === 1 || !won) continue;
        hits[place]++;
        if (!s.includes(`拿過 ${CROWNS[BY_CV[place - 1]]} 次冠軍`) || /守住|連兩次/.test(s) !== (champion(open - 1) === place)) bad.push(`第 ${open} 次：${s}`);
      }
    }
    expect(bad).toEqual([]);
    expect(hits[9]).toBe(CROWNS[BY_CV[8]]);
    expect(say08(2, 9)).toBe('押中了！冠軍就是原本第 9 名。重抽 200 份，它拿過 21 次冠軍。');
  });
  it('08：冠軍跟上一份一樣就不能說換人', () => {
    let kept = 0;
    for (let open = 2; open <= 210; open++) {
      // 拿一個從沒贏過的名次來押，才看得到沒押中時的說法
      const s = keep(say08(open, 20));
      const same = champion(open) === champion(open - 1);
      kept += Number(same);
      expect(s.includes('換人'), `第 ${open} 次：${s}`).toBe(!same);
      expect(s.includes('驗證第一名。') || s.includes(`原本第 ${champion(open)} 名`), s).toBe(true);
    }
    expect(kept).toBeGreaterThan(20);
    expect(CROWNS[BY_CV[19]]).toBe(0);
  });
  it('都塞得進手機的兩行', () => {
    for (const s of said) expect(width(s), s).toBeLessThanOrEqual(38);
  });
});

describe('課文印出來的樣子', () => {
  const dir = 'src/content/lab/ml/boosting/';
  const files = readdirSync(dir).filter((f) => f.endsWith('.md'));
  it('八堂都沒有露出來的 Markdown 記號', async () => {
    const md = await createMarkdownProcessor({ syntaxHighlight: false });
    expect(files).toHaveLength(8);
    for (const f of files) {
      const { code } = await md.render(readFileSync(dir + f, 'utf8').replace(/^---[\s\S]*?\n---\n/, ''));
      const text = code.replace(/<pre[\s\S]*?<\/pre>|<code>[\s\S]*?<\/code>/g, '').replace(/<[^>]+>/g, '');
      // ** 緊跟在標點後面又接中文字，粗體不會生效，星號會直接印出來
      expect(text.match(/.{0,12}(\*|`|__|\]\().{0,12}/g), f).toBe(null);
    }
  });
  it('程式碼每一行都放得進手機，註解不會被切掉', () => {
    // 390 寬扣掉兩邊是 358px，14px 的等寬字一格 8.43px，中文一個字 14px
    const px = (line: string) => [...line].reduce((n, c) => n + (c > '\u2e7f' ? 14 : 8.43), 0);
    let lines = 0;
    for (const f of files) {
      for (const [, body] of readFileSync(dir + f, 'utf8').matchAll(/```python\n([\s\S]*?)```/g)) {
        for (const line of body.trimEnd().split('\n')) {
          lines++;
          expect(px(line), `${f}：${line}`).toBeLessThanOrEqual(358);
        }
      }
    }
    expect(lines).toBeGreaterThan(20);
  });
});

/** 亂點的人會切出的樹：每一步都從還能切的裡面隨便挑一顆。中途的樣子也算 */
function wild(root: Bud, games: number, halfway = false): number[][] {
  const rng = createRng(6);
  const out: number[][] = [];
  const pickers = [(n: number) => n - 1, () => 0, (n: number) => rng.int(0, n - 1)];
  for (let g = 0; g < games; g++) {
    const how = pickers[Math.min(g, 2)];
    const cuts: number[] = [];
    while (cuts.length < 7) {
      const can = leavesOf(root, cuts).filter((l) => l.kids);
      if (!can.length) break;
      cuts.push(can[how(can.length)].k);
      if (halfway) out.push([...cuts]);
    }
    if (!halfway) out.push(cuts);
  }
  return out;
}

describe('圖上的東西不互相壓到', () => {
  // 一種尺寸要看上千張圖，每張都 expect 會很慢：先把有問題的收起來，最後看是不是空的
  it.each([[328, 284], [358, 300], [398, 380], [600, 300], [640, 320], [848, 410]])('06 在 %i×%i：樹怎麼歪，樹幹都不壓成績，果子不出界、不互疊', (w, h) => {
    const bad: string[] = [];
    const f = foot(w);
    const words = h - (w >= 640 ? 74 : 66); // 成績那個大字的上緣
    for (const root of [ROOTS[2], ROOTS[15]]) {
      for (const cuts of [[], ...wild(root, 60, true)]) {
        const at = treeLayout(w, h, { root, cuts });
        const trunk = at.get(root.k)!.x;
        if (trunk - f.trunk / 2 < f.score) bad.push(`${cuts} 樹幹壓到左邊的成績`);
        if (trunk + f.trunk / 2 > w - f.board) bad.push(`${cuts} 樹幹壓到右邊的紀錄`);
        const fruit = leavesOf(root, cuts).map((l) => ({ ...at.get(l.k)!, left: l.left }));
        fruit.forEach((s, i) => {
          // 黃圈在外面 4px、線寬 2
          if (Math.min(s.x - s.r, w - s.x - s.r, s.y - s.r) < 5) bad.push(`${cuts} 果子出界`);
          if (cuts.length && s.y + s.r > words) bad.push(`${cuts} 果子壓到成績`);
          if (i && s.x - s.r - fruit[i - 1].x - fruit[i - 1].r < 4) bad.push(`${cuts} 果子互疊`);
        });
        // 面積照實：大小兩顆的面積比就是錯的比（最小的那種除外，不然看不到）
        const [one, ...others] = fruit.filter((s) => s.r > 3.01);
        for (const s of others) if (Math.abs((s.r / one.r) ** 2 / (s.left / one.left) - 1) > 1e-6) bad.push(`${cuts} 面積不照比例`);
      }
    }
    expect(bad).toEqual([]);
  });
  it.each([[328, 330], [358, 350], [640, 320], [848, 390]])('07 在 %i×%i：起點終點、偏良性偏惡性的字，不碰路、不碰樹人、不互碰', (w, h) => {
    const bad: string[] = [];
    for (let row = 0; row < 114; row++) {
      const v = nodesOf(row);
      const { at } = spots(w, h, v);
      const s = signs(w, h, v);
      const sides = [s.good, s.bad].filter((b) => !!b);
      const words = [s.start, s.end, ...sides];
      words.forEach((b, i) => {
        if (words.slice(i + 1).some((other) => hits(b, other))) bad.push(`第 ${row} 筆：字疊字 ${b}`);
        for (let from = 0; from < 7; from++) {
          for (const f of [1, 2, 4]) {
            if (from & f) continue;
            const [p, q] = [at[from], at[from | f]];
            for (let k = 0; k <= 20; k++) if (hits(b, [p.x + ((q.x - p.x) * k) / 20 - 4, p.y + ((q.y - p.y) * k) / 20 - 4, 8, 8])) bad.push(`第 ${row} 筆：路壓到字 ${b}`);
          }
        }
      });
      if (sides.some((b) => s.folks.some((o) => hits(b, o)))) bad.push(`第 ${row} 筆：樹人擋到偏良性、偏惡性`);
    }
    expect(bad).toEqual([]);
  });
});
