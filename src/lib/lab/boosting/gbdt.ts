/**
 * 小型的 XGBoost：hist 切法、depthwise、二元 logloss。
 * 切點（cuts）用真的 xgboost 量好的，所以長出來的樹和 notebook 一樣（boosting.test.ts 守著）。
 */

/** 分好箱的資料。bin 是一欄接一欄放：第 j 欄第 i 列在 bin[j * n + i] */
export interface Table {
  n: number;
  m: number;
  bin: Uint8Array;
  y: Uint8Array;
  /** 每一欄有幾個箱 */
  sizes: number[];
}

export interface Options {
  eta: number;
  depth: number;
  lambda: number;
  /** 葉子的 H 至少要這麼多才准切，xgboost 預設 1 */
  minChild?: number;
}

export interface Node {
  /** 往下切：第 feature 欄的箱號 <= cut 走左邊。葉子的 feature 是 -1 */
  feature: number;
  cut: number;
  left: number;
  right: number;
  depth: number;
  gain: number;
  /** 一階與二階梯度的總和、裡面有幾列 */
  g: number;
  h: number;
  rows: Int32Array;
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
export const logit = (p: number) => Math.log(p / (1 - p));
/** 葉子的值，還沒乘學習率 */
export const weight = (g: number, h: number, lambda: number) => (h + lambda > 0 ? -g / (h + lambda) : 0);

/** 找這一堆列最好的一刀 */
function bestSplit(t: Table, rows: Int32Array, G: Float64Array, H: Float64Array, g: number, h: number, { lambda, minChild = 1 }: Options, hist: Float64Array) {
  const parent = (g * g) / (h + lambda);
  const best = { feature: -1, cut: 0, gain: 1e-6 };
  if (h < 2 * minChild) return best;
  for (let j = 0; j < t.m; j++) {
    const size = t.sizes[j];
    hist.fill(0, 0, size * 2);
    const at = j * t.n;
    for (let k = 0; k < rows.length; k++) {
      const b = t.bin[at + rows[k]] * 2;
      hist[b] += G[rows[k]];
      hist[b + 1] += H[rows[k]];
    }
    let gl = 0;
    let hl = 0;
    for (let b = 0; b < size - 1; b++) {
      // 空箱子跟前一箱是同一刀，不用再算
      if (hist[b * 2 + 1] === 0) continue;
      gl += hist[b * 2];
      hl += hist[b * 2 + 1];
      const hr = h - hl;
      if (hl < minChild) continue;
      if (hr < minChild) break;
      const gr = g - gl;
      const gain = (gl * gl) / (hl + lambda) + (gr * gr) / (hr + lambda) - parent;
      // xgboost 用 float32 比大小，差一點點的都算平手，留先找到的
      if (gain > best.gain * (1 + 1e-6)) Object.assign(best, { feature: j, cut: b, gain });
    }
  }
  return best;
}

export type Tree = Node[];

/** 沿著樹走到葉子，回傳葉子是第幾個節點 */
export function leafOf(tree: Tree, t: Table, row: number): number {
  let k = 0;
  while (tree[k].feature >= 0) k = t.bin[tree[k].feature * t.n + row] <= tree[k].cut ? tree[k].left : tree[k].right;
  return k;
}

export class Booster {
  readonly trees: Tree[] = [];
  /** 訓練資料目前的分數（還沒過 sigmoid） */
  readonly margin: Float64Array;
  private readonly G: Float64Array;
  private readonly H: Float64Array;
  private readonly hist = new Float64Array(512);
  readonly base: number;

  constructor(
    readonly table: Table,
    readonly options: Options,
  ) {
    const mean = table.y.reduce((a, b) => a + b, 0) / table.n;
    this.base = logit(mean);
    this.margin = new Float64Array(table.n).fill(this.base);
    this.G = new Float64Array(table.n);
    this.H = new Float64Array(table.n);
  }

  /** 多種一棵樹 */
  step(): Tree {
    const { table: t, options: o, G, H, margin } = this;
    for (let i = 0; i < t.n; i++) {
      const p = sigmoid(margin[i]);
      G[i] = p - t.y[i];
      H[i] = Math.max(p * (1 - p), 1e-16);
    }
    const tree: Tree = [];
    const make = (rows: Int32Array, depth: number): Node => {
      let g = 0;
      let h = 0;
      for (const r of rows) {
        g += G[r];
        h += H[r];
      }
      const node: Node = { feature: -1, cut: 0, left: -1, right: -1, depth, gain: 0, g, h, rows };
      tree.push(node);
      return node;
    };
    make(Int32Array.from({ length: t.n }, (_, i) => i), 0);
    for (let k = 0; k < tree.length; k++) {
      const node = tree[k];
      if (node.depth >= o.depth) continue;
      const cut = bestSplit(t, node.rows, G, H, node.g, node.h, o, this.hist);
      if (cut.feature < 0) continue;
      const at = cut.feature * t.n;
      Object.assign(node, cut);
      node.left = tree.length;
      make(node.rows.filter((r) => t.bin[at + r] <= cut.cut), node.depth + 1);
      node.right = tree.length;
      make(node.rows.filter((r) => t.bin[at + r] > cut.cut), node.depth + 1);
    }
    for (const node of tree) {
      if (node.feature >= 0) continue;
      const v = o.eta * weight(node.g, node.h, o.lambda);
      for (const r of node.rows) margin[r] += v;
    }
    this.trees.push(tree);
    return tree;
  }

  value(node: Node): number {
    return this.options.eta * weight(node.g, node.h, this.options.lambda);
  }
}

/** 對另一份資料的分數，跟著訓練一棵一棵加上去 */
export class Follower {
  readonly margin: Float64Array;
  private done = 0;
  constructor(
    readonly model: Booster,
    readonly table: Table,
  ) {
    this.margin = new Float64Array(table.n).fill(model.base);
  }
  /** 加到第幾棵，不給就是全部 */
  catchUp(upTo = this.model.trees.length) {
    for (; this.done < upTo; this.done++) {
      const tree = this.model.trees[this.done];
      for (let i = 0; i < this.table.n; i++) this.margin[i] += this.model.value(tree[leafOf(tree, this.table, i)]);
    }
  }
}

export function logloss(margin: Float64Array, y: Uint8Array): number {
  let sum = 0;
  // log(1 + e^z) 分開寫，分數很大時才不會變成 0 或無限大
  for (let i = 0; i < y.length; i++) sum += Math.max(margin[i], 0) - margin[i] * y[i] + Math.log1p(Math.exp(-Math.abs(margin[i])));
  return sum / y.length;
}
export const accuracy = (margin: Float64Array, y: Uint8Array): number => y.reduce((n, v, i) => n + (Number(margin[i] > 0) === v ? 1 : 0), 0) / y.length;
