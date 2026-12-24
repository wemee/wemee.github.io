/**
 * 奇異值分解這一課的規則：一張圖拆成一疊「一直的 × 一橫的」格子布，從最重要的排到最不重要的。
 * 圖一律是 Float64Array、一列接一列；1 是全黑、0 是白紙。純計算，不碰畫面。
 */

/** 只留下真的有用的那幾塊：s、u、v 的長度就是秩 */
export interface Layers {
  rows: number;
  cols: number;
  /** 奇異值，由大到小，都大於 0 */
  s: number[];
  /** 每一塊的那一直（長度 rows），是單位向量 */
  u: Float64Array[];
  /** 每一塊的那一橫（長度 cols），是單位向量 */
  v: Float64Array[];
}

const dot = (a: Float64Array, b: Float64Array): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

/**
 * One-sided Jacobi：一次挑兩欄，轉到互相垂直，轉到每一欄都兩兩垂直為止。
 * 轉完的欄就是 σu，轉的動作累積起來就是 v。不經過 AᵀA，小的奇異值也準。
 */
export function svd(a: ArrayLike<number>, rows: number, cols: number): Layers {
  if (rows < cols) {
    const t = new Float64Array(rows * cols);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) t[j * rows + i] = a[i * cols + j];
    const { s, u, v } = svd(t, cols, rows);
    return { rows, cols, s, u: v, v: u };
  }
  const left = Array.from({ length: cols }, (_, j) => Float64Array.from({ length: rows }, (_, i) => a[i * cols + j]));
  const right = Array.from({ length: cols }, (_, j) => {
    const e = new Float64Array(cols);
    e[j] = 1;
    return e;
  });
  const spin = (x: Float64Array, y: Float64Array, c: number, s: number) => {
    for (let i = 0; i < x.length; i++) {
      const [p, q] = [x[i], y[i]];
      x[i] = c * p - s * q;
      y[i] = s * p + c * q;
    }
  };
  const total = Math.sqrt(left.reduce((n, c) => n + dot(c, c), 0));
  for (let sweep = 0, busy = true; busy && sweep < 60; sweep++) {
    busy = false;
    for (let p = 0; p < cols - 1; p++) {
      for (let q = p + 1; q < cols; q++) {
        const [x, y] = [left[p], left[q]];
        const [aa, bb, ab] = [dot(x, x), dot(y, y), dot(x, y)];
        // 已經垂直，或其中一欄只剩捨入誤差：不必再轉
        if (Math.abs(ab) <= 1e-15 * Math.sqrt(aa * bb) || Math.sqrt(Math.min(aa, bb)) < 1e-15 * total) continue;
        busy = true;
        const z = (bb - aa) / (2 * ab);
        const t = (z >= 0 ? 1 : -1) / (Math.abs(z) + Math.hypot(1, z));
        const c = 1 / Math.hypot(1, t);
        spin(x, y, c, c * t);
        spin(right[p], right[q], c, c * t);
      }
    }
  }
  const size = left.map((c) => Math.sqrt(dot(c, c)));
  const most = Math.max(...size);
  // 秩的門檻要看最大的那個，不能用固定的數字
  const order = size.map((_, i) => i).filter((i) => size[i] > most * 1e-12 * Math.max(rows, cols)).sort((i, j) => size[j] - size[i]);
  const out: Layers = { rows, cols, s: order.map((i) => size[i]), u: [], v: [] };
  for (const i of order) {
    // 正負號本來就可以整組對調；挑「那一橫」偏正的，第一塊才會兩邊都是正的
    const flip = right[i].reduce((n, x) => n + x, 0) < 0 ? -1 : 1;
    out.u.push(left[i].map((x) => (flip * x) / size[i]));
    out.v.push(right[i].map((x) => flip * x));
  }
  return out;
}

/** 把第 n 塊（從 0 數）加進 into，weight 給 -1 就是拿掉 */
export function lay({ s, u, v, cols }: Layers, n: number, into: Float64Array, weight = 1): Float64Array {
  for (let i = 0; i < u[n].length; i++) {
    const a = weight * s[n] * u[n][i];
    if (a) for (let j = 0; j < cols; j++) into[i * cols + j] += a * v[n][j];
  }
  return into;
}

/** 疊前 k 塊 */
export function stack(l: Layers, k: number): Float64Array {
  const out = new Float64Array(l.rows * l.cols);
  for (let n = 0; n < Math.min(k, l.s.length); n++) lay(l, n, out);
  return out;
}

/** 疊 k 塊要記幾個數字：每塊一直、一橫、一個大小 */
export const cost = (k: number, rows: number, cols: number): number => k * (rows + cols + 1);

/* ------------------------------------------------ 自己畫的圖 */

/** 自己畫的格子有幾格寬 */
export const GRID = 16;

/** 兩排一模一樣（或一整排空白）就是白白浪費：告訴人是哪兩排。沒有就回 null */
export function twins(a: ArrayLike<number>, n = GRID): { row: boolean; at: [number, number] } | { row: boolean; empty: number } | null {
  for (const row of [true, false]) {
    const strip = (i: number) => Array.from({ length: n }, (_, j) => (row ? a[i * n + j] : a[j * n + i]));
    const keys = Array.from({ length: n }, (_, i) => strip(i).join(''));
    const empty = keys.findIndex((k) => !/[^0]/.test(k));
    if (empty >= 0) return { row, empty };
    for (let i = 0; i < n; i++) {
      const j = keys.indexOf(keys[i], i + 1);
      if (j > 0) return { row, at: [i, j] };
    }
  }
  return null;
}

/* ------------------------------------------------ 轉、拉、再轉 */

/** 2×2 矩陣照著唸：第一列 a b，第二列 c d */
export type Quad = readonly [number, number, number, number];

/** 三步的內容：先轉 −v，沿 x、y 拉 s 倍，再轉 u（弧度）。flip 是 −1 就代表其中有一步要翻面 */
export interface Steps {
  v: number;
  s: [number, number];
  u: number;
  flip: 1 | -1;
}
export function steps(m: Quad): Steps {
  const { s, u, v } = svd(m, 2, 2);
  return {
    v: Math.atan2(v[0][1], v[0][0]),
    s: [s[0] ?? 0, s[1] ?? 0],
    u: Math.atan2(u[0][1], u[0][0]),
    flip: m[0] * m[3] - m[1] * m[2] < 0 ? -1 : 1,
  };
}

const times = ([a, b, c, d]: Quad, [e, f, g, h]: Quad): Quad => [a * e + b * g, a * f + b * h, c * e + d * g, c * f + d * h];
const spinBy = (t: number): Quad => [Math.cos(t), -Math.sin(t), Math.sin(t), Math.cos(t)];

/** 走到第 at 步（0～3，可以停在一半）時，整個平面變成什麼樣子 */
export function walk({ v, s, u, flip }: Steps, at: number): Quad {
  const part = (n: number) => Math.min(Math.max(at - n, 0), 1);
  const [x, y] = [1 + (s[0] - 1) * part(1), 1 + (flip * s[1] - 1) * part(1)];
  return times(spinBy(u * part(2)), times([x, 0, 0, y], spinBy(-v * part(0))));
}

/** 十字轉到 t，變完之後兩根夾幾度（弧度，0～π） */
export function crossed([a, b, c, d]: Quad, t: number): number {
  const [x, y] = [Math.cos(t), Math.sin(t)];
  const p = [a * x + b * y, c * x + d * y];
  const q = [-a * y + b * x, -c * y + d * x];
  return Math.acos(Math.min(Math.max((p[0] * q[0] + p[1] * q[1]) / (Math.hypot(...p) * Math.hypot(...q)), -1), 1));
}
