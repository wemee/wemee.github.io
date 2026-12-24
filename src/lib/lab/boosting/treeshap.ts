/** 只知道幾個特徵的時候，模型會怎麼猜；六種順序各走一遍，就是 SHAP */
import type { Booster } from './gbdt';
import type { Table } from './gbdt';

/**
 * 只看得到 known 裡的特徵時的期望值。看不到的特徵就兩邊都走，照訓練資料的份量（H）加權平均。
 * 這就是 shap.TreeExplainer 預設的 tree_path_dependent。
 */
export function expected(model: Booster, t: Table, row: number, known: readonly boolean[]): number {
  let sum = model.base;
  for (const tree of model.trees) {
    const go = (k: number): number => {
      const node = tree[k];
      if (node.feature < 0) return model.value(node);
      if (known[node.feature]) return go(t.bin[node.feature * t.n + row] <= node.cut ? node.left : node.right);
      return (tree[node.left].h * go(node.left) + tree[node.right].h * go(node.right)) / (tree[node.left].h + tree[node.right].h);
    };
    sum += go(0);
  }
  return sum;
}

/** 三個特徵進場的六種順序 */
export const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] as const;
/** 八種「誰已經在場」的組合，用位元當編號：1＝第 0 個、2＝第 1 個、4＝第 2 個 */
export const values8 = (model: Booster, t: Table, row: number): number[] =>
  Array.from({ length: 8 }, (_, s) => expected(model, t, row, [0, 1, 2].map((f) => !!(s & (1 << f)))));

/** 照這個順序走，每個特徵各推了多少 */
export function walk(v: readonly number[], order: readonly number[]): number[] {
  const push = [0, 0, 0];
  let s = 0;
  for (const f of order) {
    push[f] = v[s | (1 << f)] - v[s];
    s |= 1 << f;
  }
  return push;
}
export const shapley = (v: readonly number[]): number[] => [0, 1, 2].map((f) => ORDERS.reduce((sum, o) => sum + walk(v, o)[f], 0) / 6);
