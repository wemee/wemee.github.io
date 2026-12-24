/**
 * 八堂 scikit-learn 用到的模型，照它的算法寫，答案跟它對過（見 sklearn.test.ts）。
 * 點一律是 [x, y]，類別是 0、1、2。
 */
export type Pt = readonly [number, number];

/** 票數一樣時 scikit-learn 給編號小的那一類 */
export const argmax = (v: ArrayLike<number>): number => {
  let best = 0;
  for (let i = 1; i < v.length; i++) if (v[i] > v[best]) best = i;
  return best;
};

/** 一個已經 fit 好的分類器 */
export interface Model {
  predict(x: number, y: number): number;
  /** 多有把握，0～1。給不出機率的模型就沒有 */
  sure?(x: number, y: number): number;
}

export const score = (m: Model, X: readonly Pt[], y: ArrayLike<number>): number => X.reduce((n, [a, b], i) => n + Number(m.predict(a, b) === y[i]), 0) / X.length;

/* ---------- k 近鄰 ---------- */

/** 離 (x, y) 最近的 k 個是第幾號，由近到遠。一樣近的號碼大的先，這樣跟 sklearn 對得上 */
export function nearest(X: readonly Pt[], x: number, y: number, k: number): number[] {
  const ids: number[] = [];
  const far: number[] = [];
  for (let i = 0; i < X.length; i++) {
    const d = (X[i][0] - x) ** 2 + (X[i][1] - y) ** 2;
    if (ids.length === k && d > far[k - 1]) continue;
    let at = ids.length;
    while (at > 0 && far[at - 1] >= d) at--;
    ids.splice(at, 0, i);
    far.splice(at, 0, d);
    if (ids.length > k) (ids.pop(), far.pop());
  }
  return ids;
}

export function knn(X: readonly Pt[], y: ArrayLike<number>, k = 5): Model {
  const votes = (a: number, b: number) => {
    const n = [0, 0, 0];
    for (const i of nearest(X, a, b, k)) n[y[i]]++;
    return n;
  };
  return { predict: (a, b) => argmax(votes(a, b)), sure: (a, b) => Math.max(...votes(a, b)) / k };
}

/* ---------- 邏輯迴歸（L2，C=1，截距不罰） ---------- */

export const softmax = (z: number[]): number[] => {
  const top = Math.max(...z);
  const e = z.map((v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
};

/** 高斯消去，解 A x = b */
export function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

/** 牛頓法，十步以內就收斂；損失是凸的，所以跟 lbfgs 走到同一個地方 */
export function logistic(X: readonly Pt[], y: ArrayLike<number>, classes = 3): Model & { proba(a: number, b: number): number[] } {
  const D = 3; // 兩個特徵＋截距
  const w = new Array<number>(classes * D).fill(0);
  const rows = X.map(([a, b]) => [a, b, 1]);
  const probs = (r: number[]) => softmax(Array.from({ length: classes }, (_, c) => r[0] * w[c * D] + r[1] * w[c * D + 1] + w[c * D + 2]));
  for (let step = 0; step < 30; step++) {
    const g = w.map((v, i) => (i % D === 2 ? 1e-9 * v : v));
    // 三個截距一起加一個數，機率不變，矩陣會解不開；墊一點點就好
    const H = w.map((_, i) => w.map((__, j) => (i === j ? (i % D === 2 ? 1e-9 : 1) : 0)));
    rows.forEach((r, n) => {
      const p = probs(r);
      for (let c = 0; c < classes; c++) {
        for (let i = 0; i < D; i++) {
          g[c * D + i] += (p[c] - Number(y[n] === c)) * r[i];
          for (let e = 0; e < classes; e++) for (let j = 0; j < D; j++) H[c * D + i][e * D + j] += p[c] * (Number(c === e) - p[e]) * r[i] * r[j];
        }
      }
    });
    const move = solve(H, g);
    move.forEach((m, i) => (w[i] -= m));
    if (Math.max(...move.map(Math.abs)) < 1e-9) break;
  }
  const proba = (a: number, b: number) => probs([a, b, 1]);
  return { proba, predict: (a, b) => argmax(proba(a, b)), sure: (a, b) => Math.max(...proba(a, b)) };
}

/* ---------- 決策樹 ---------- */

export const gini = (n: readonly number[]): number => {
  const sum = n.reduce((a, b) => a + b, 0);
  return sum ? 1 - n.reduce((s, v) => s + (v / sum) ** 2, 0) : 0;
};

export interface Cut {
  /** 切哪一欄：0 是橫軸，1 是縱軸 */
  axis: 0 | 1;
  at: number;
}
/** 平面上的一塊 */
export interface Leaf {
  /** [左, 下, 右, 上]，沒有邊界的那側是 ±Infinity */
  box: [number, number, number, number];
  counts: number[];
  label: number;
  depth: number;
}
export interface Node extends Leaf {
  cut?: Cut;
  low?: Node;
  high?: Node;
}

/** 切成兩邊之後，兩邊的 Gini 照人數加權平均。越小切得越乾淨 */
export function impurity(X: readonly Pt[], y: ArrayLike<number>, { axis, at }: Cut, ids = X.map((_, i) => i)): number {
  const low = [0, 0, 0];
  const high = [0, 0, 0];
  for (const i of ids) (X[i][axis] <= at ? low : high)[y[i]]++;
  const n = (c: number[]) => c[0] + c[1] + c[2];
  return (n(low) * gini(low) + n(high) * gini(high)) / ids.length;
}

/** 照著一串刀切。每一刀是 [欄, 位置]，先切完左邊再切右邊，不切了就是 0 */
export function replay(X: readonly Pt[], y: ArrayLike<number>, cuts: readonly (0 | number[])[]): Node {
  let next = 0;
  const grow = (ids: number[], box: Leaf['box'], depth: number): Node => {
    const counts = [0, 0, 0];
    for (const i of ids) counts[y[i]]++;
    const node: Node = { box, counts, label: argmax(counts), depth };
    const now = cuts[next++];
    if (!now) return node;
    const cut: Cut = { axis: now[0] as 0 | 1, at: now[1] };
    const [low, high] = [[...box], [...box]] as [Leaf['box'], Leaf['box']];
    low[cut.axis + 2] = cut.at;
    high[cut.axis] = cut.at;
    node.cut = cut;
    node.low = grow(ids.filter((i) => X[i][cut.axis] <= cut.at), low, depth + 1);
    node.high = grow(ids.filter((i) => X[i][cut.axis] > cut.at), high, depth + 1);
    return node;
  };
  return grow(X.map((_, i) => i), [-Infinity, -Infinity, Infinity, Infinity], 0);
}

export const leaves = (n: Node): Node[] => (n.low && n.high ? [...leaves(n.low), ...leaves(n.high)] : [n]);
export const leafAt = (n: Node, x: number, y: number): Node => (n.cut && n.low && n.high ? leafAt([x, y][n.cut.axis] <= n.cut.at ? n.low : n.high, x, y) : n);

export const tree = (root: Node): Model => ({
  predict: (a, b) => leafAt(root, a, b).label,
  sure(a, b) {
    const { counts, label } = leafAt(root, a, b);
    return counts[label] / counts.reduce((p, q) => p + q, 0);
  },
});

/* ---------- SVM（RBF，C=1，gamma="scale"），兩類兩類比、再投票 ---------- */

export function svc(X: readonly Pt[], y: ArrayLike<number>, C = 1): Model {
  const flat = X.flatMap(([a, b]) => [a, b]);
  const mean = flat.reduce((a, b) => a + b, 0) / flat.length;
  const gamma = 1 / (2 * (flat.reduce((s, v) => s + (v - mean) ** 2, 0) / flat.length));
  const K = (p: Pt, q: Pt) => Math.exp(-gamma * ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2));
  const pairs = [
    [0, 1],
    [0, 2],
    [1, 2],
  ].map(([p, q]) => {
    const ids = X.map((_, i) => i).filter((i) => y[i] === p || y[i] === q);
    return { p, q, f: smo(ids.map((i) => X[i]), ids.map((i) => (y[i] === p ? 1 : -1)), K, C) };
  });
  return {
    predict(a, b) {
      const votes = [0, 0, 0];
      for (const { p, q, f } of pairs) votes[f(a, b) > 0 ? p : q]++;
      return argmax(votes);
    },
  };
}

/** libsvm 的作法：每次挑最不合格的一對來調 */
function smo(X: Pt[], y: number[], K: (p: Pt, q: Pt) => number, C: number): (a: number, b: number) => number {
  const n = X.length;
  const Q = X.map((p, i) => X.map((q, j) => y[i] * y[j] * K(p, q)));
  const alpha = new Array<number>(n).fill(0);
  const grad = new Array<number>(n).fill(-1);
  const up = (t: number) => (y[t] > 0 ? alpha[t] < C : alpha[t] > 0);
  const down = (t: number) => (y[t] > 0 ? alpha[t] > 0 : alpha[t] < C);
  let rho = 0;
  for (let step = 0; step < 20000; step++) {
    let [i, j, high, low] = [-1, -1, -Infinity, Infinity];
    for (let t = 0; t < n; t++) {
      const v = -y[t] * grad[t];
      if (up(t) && v > high) [i, high] = [t, v];
      if (down(t) && v < low) [j, low] = [t, v];
    }
    rho = -(high + low) / 2;
    if (high - low < 1e-6) break;
    const curve = Math.max(1e-12, K(X[i], X[i]) + K(X[j], X[j]) - 2 * K(X[i], X[j]));
    let d = (high - low) / curve;
    // 沿著「總和不變」的方向走，兩邊都不能超出 0～C
    d = Math.min(d, y[i] > 0 ? C - alpha[i] : alpha[i], y[j] > 0 ? alpha[j] : C - alpha[j]);
    alpha[i] += y[i] * d;
    alpha[j] -= y[j] * d;
    for (let t = 0; t < n; t++) grad[t] += d * (y[i] * Q[t][i] - y[j] * Q[t][j]);
  }
  const support = alpha.flatMap((a, i) => (a > 1e-9 ? [[a * y[i], X[i]] as const] : []));
  return (a, b) => support.reduce((s, [w, p]) => s + w * K(p, [a, b]), 0) - rho;
}

/* ---------- 5 折交叉驗證 ---------- */

/** 每一筆分到第幾折。照 StratifiedKFold：每一折裡兩類的比例差不多，不洗牌 */
export function folds(y: readonly number[], n = 5): number[] {
  const sorted = [...y].sort((a, b) => a - b);
  const quota = [0, 1, 2].map((k) => Array.from({ length: n }, (_, f) => sorted.filter((v, i) => v === k && i % n === f).length));
  return y.map((k) => {
    const f = quota[k].findIndex((left) => left > 0);
    quota[k][f]--;
    return f;
  });
}
/** 每一折輪流當考題，回傳平均準確率 */
export function crossVal(X: readonly Pt[], y: readonly number[], k: number, n = 5): number {
  const of = folds(y, n);
  const ids = X.map((_, i) => i);
  const part = (keep: number[]) => [keep.map((i) => X[i]), keep.map((i) => y[i])] as const;
  return Array.from({ length: n }, (_, f) => score(knn(...part(ids.filter((i) => of[i] !== f)), k), ...part(ids.filter((i) => of[i] === f)))).reduce((a, b) => a + b, 0) / n;
}

/* ---------- 多項式迴歸 ---------- */

/** 最小平方。先換成 −1～1 的 Chebyshev 多項式再解，次數拉高也不會算歪 */
export function polyfit(xs: readonly number[], ys: readonly number[], degree: number, [lo, hi]: readonly [number, number]): (x: number) => number {
  const basis = (x: number) => {
    const t = (2 * (x - lo)) / (hi - lo) - 1;
    const T = [1, t];
    for (let k = 2; k <= degree; k++) T.push(2 * t * T[k - 1] - T[k - 2]);
    return T.slice(0, degree + 1);
  };
  // 一欄一欄正交化（做兩次才夠準），最後往回代
  const cols = Array.from({ length: degree + 1 }, (_, k) => xs.map((x) => basis(x)[k]));
  const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);
  const Q: number[][] = [];
  const R = cols.map(() => new Array<number>(degree + 1).fill(0));
  cols.forEach((col, k) => {
    const v = [...col];
    for (let pass = 0; pass < 2; pass++) {
      Q.forEach((q, j) => {
        const r = dot(q, v);
        R[j][k] += r;
        v.forEach((_, i) => (v[i] -= r * q[i]));
      });
    }
    R[k][k] = Math.sqrt(dot(v, v));
    Q.push(v.map((a) => a / R[k][k]));
  });
  const w = Q.map((q) => dot(q, [...ys]));
  for (let k = degree; k >= 0; k--) {
    for (let j = k + 1; j <= degree; j++) w[k] -= R[k][j] * w[j];
    w[k] /= R[k][k];
  }
  return (x) => basis(x).reduce((s, b, k) => s + b * w[k], 0);
}

export function r2(ys: readonly number[], guess: readonly number[]): number {
  const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
  return 1 - ys.reduce((s, v, i) => s + (v - guess[i]) ** 2, 0) / ys.reduce((s, v) => s + (v - mean) ** 2, 0);
}

/* ---------- KMeans ---------- */

export interface Walk {
  /** 第 0 個是起點，之後每走一步多一個 */
  steps: Pt[][];
  /** 停在 steps 的第幾個時，每一點歸誰 */
  labels(step: number): number[];
  inertia(step: number): number;
}

/** 從這幾個中心開始走，走到不動為止 */
export function kmeans(X: readonly Pt[], start: readonly Pt[], max = 300): Walk {
  const assign = (C: readonly Pt[]) =>
    X.map(([x, y]) => {
      let best = 0;
      let least = Infinity;
      C.forEach(([a, b], c) => {
        const d = (a - x) ** 2 + (b - y) ** 2;
        if (d < least) [best, least] = [c, d];
      });
      return best;
    });
  const steps: Pt[][] = [start.map((p) => [...p] as Pt)];
  let labels = assign(start);
  for (let s = 0; s < max; s++) {
    const sum = start.map(() => [0, 0, 0]);
    labels.forEach((c, i) => ((sum[c][0] += X[i][0]), (sum[c][1] += X[i][1]), sum[c][2]++));
    // 一朵都沒分到的中心留在原地
    const next = sum.map(([a, b, n], c) => (n ? ([a / n, b / n] as Pt) : steps.at(-1)![c]));
    const moved = assign(next);
    steps.push(next);
    const same = moved.every((c, i) => c === labels[i]);
    labels = moved;
    if (same) break;
  }
  const at = (k: number) => steps[Math.min(k, steps.length - 1)];
  return {
    steps,
    labels: (k) => assign(at(k)),
    inertia: (k) => {
      const who = assign(at(k));
      return X.reduce((s, [x, y], i) => s + (x - at(k)[who[i]][0]) ** 2 + (y - at(k)[who[i]][1]) ** 2, 0);
    },
  };
}
