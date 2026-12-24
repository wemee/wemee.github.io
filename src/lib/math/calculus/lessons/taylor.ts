/**
 * 第 5 課泰勒展開的算式，不碰畫面。
 *
 * 每一根樹枝給三樣東西：線本身 f、中心 a 的泰勒係數 series（已經除過 k!）、
 * 轉到側面看的時候 z = x + iy 那一格有多高 land。land(x, 0) 一定等於 f(x)。
 */

export type BranchId = 'wave' | 'hill' | 'flat';

export interface Branch {
  id: BranchId;
  f(x: number): number;
  /** c₀ … cₙ：Tₙ(x) = Σ cₖ (x − a)ᵏ */
  series(a: number, n: number): number[];
  /** 沒有紙的那個方向也算進去，這個地方有多高。奇點附近會是 Infinity */
  land(x: number, y: number): number;
  /** 到最近一個奇點多遠，也就是收斂半徑 */
  radius(a: number): number;
  /** 奇點在哪裡 [x, y] */
  poles: readonly (readonly [number, number])[];
}

/** 貼紙最多幾張。再多下去，雙精度的誤差會看得出來 */
export const MOST = 60;

const wave: Branch = {
  id: 'wave',
  f: Math.sin,
  series(a, n) {
    const turn = [Math.sin(a), Math.cos(a), -Math.sin(a), -Math.cos(a)];
    let fact = 1;
    return Array.from({ length: n + 1 }, (_, k) => turn[k % 4] / (fact *= k || 1));
  },
  // 取實部：Re sin(x + iy)
  land: (x, y) => Math.sin(x) * Math.cosh(y),
  radius: () => Infinity,
  poles: [],
};

const hill: Branch = {
  id: 'hill',
  f: (x) => 1 / (1 + x * x),
  // 1/(1+z²) = Im 1/(z−i)（z 是實數時），所以 cₖ = (−1)ᵏ sin((k+1)θ) / ρᵏ⁺¹，其中 a + i = ρ e^{iθ}
  series(a, n) {
    const rho = Math.hypot(a, 1);
    const theta = Math.atan2(1, a);
    return Array.from({ length: n + 1 }, (_, k) => {
      const s = Math.sin((k + 1) * theta);
      // 該是 0 的地方會剩 1e-15，乘上 21! 就變成好幾萬
      return Math.abs(s) < 1e-13 * (k + 1) ? 0 : ((k % 2 ? -1 : 1) * s) / rho ** (k + 1);
    });
  },
  // 取大小：|1/(1+z²)|
  land: (x, y) => 1 / Math.hypot(1 + x * x - y * y, 2 * x * y),
  radius: (a) => Math.hypot(a, 1),
  poles: [[0, 1], [0, -1]],
};

const flat: Branch = {
  id: 'flat',
  f: (x) => (x === 0 ? 0 : Math.exp(-1 / (x * x))),
  series(a, n) {
    if (a === 0) return Array(n + 1).fill(0);
    // g = −1/x² 的係數，再用 f′ = g′ f 一項一項推
    const g = Array.from({ length: n + 1 }, (_, j) => ((j % 2 ? 1 : -1) * (j + 1)) / a ** (j + 2));
    const c = [this.f(a)];
    for (let k = 1; k <= n; k++) {
      let s = 0;
      for (let j = 1; j <= k; j++) s += j * g[j] * c[k - j];
      c.push(s / k);
    }
    return c;
  },
  land(x, y) {
    const r2 = x * x + y * y;
    return r2 === 0 ? 0 : Math.exp(-(x * x - y * y) / (r2 * r2));
  },
  radius: (a) => Math.abs(a),
  poles: [[0, 0]],
};

export const BRANCHES: Record<BranchId, Branch> = { wave, hill, flat };

/** T(x) = Σ cₖ (x − a)ᵏ */
export function poly(c: readonly number[], a: number, x: number): number {
  let s = 0;
  for (let k = c.length - 1; k >= 0; k--) s = s * (x - a) + c[k];
  return s;
}

/** 差多少以內算抱住 */
export const SNUG = 0.05;
/** 差到這麼多，手就放開了 */
export const LOOSE = 0.8;

/** 從 a 往 dir 走，T 和 f 第一次差超過 gap 是在離 a 多遠的地方；一直沒有就回傳 far */
export function reach(b: Branch, c: readonly number[], a: number, dir: 1 | -1, gap = SNUG, far = 40): number {
  const off = (d: number) => Math.abs(poly(c, a, a + dir * d) - b.f(a + dir * d));
  const step = 0.02;
  let d = 0;
  while (d < far && off(d + step) < gap) d += step;
  if (d >= far) return far;
  let [lo, hi] = [d, d + step];
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (off(mid) < gap) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** 第 k 階導數，就是貼紙上寫的數字 */
export function derivative(c: readonly number[], k: number): number {
  let v = c[k];
  for (let i = 2; i <= k; i++) v *= i;
  return v;
}

/** 果子掛在哪裡。只有搬到中間才兩顆都抱得到 */
export const FRUITS = [-0.4, 1.5] as const;
/** 手離果子這麼近就算抓到 */
export const GRAB = 0.1;

export const holds = (b: Branch, c: readonly number[], a: number, x: number): boolean =>
  x === a || reach(b, c, a, x > a ? 1 : -1, GRAB, Math.abs(x - a)) >= Math.abs(x - a) - 1e-3;

/** 貼紙很小，大數字用萬、億、兆 */
export function short(v: number): string {
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  if (a < 0.005) return '0';
  if (a < 10) return sign + a.toFixed(2).replace(/\.?0+$/, '');
  if (a < 9999.5) return sign + a.toFixed(0);
  for (const [unit, name] of [[1e4, '萬'], [1e8, '億'], [1e12, '兆'], [1e16, '京']] as const)
    if (a < unit * 9999.5) return sign + (a / unit).toFixed(a / unit < 9.95 ? 1 : 0).replace(/\.0$/, '') + name;
  return sign ? '負爆' : '爆掉';
}
