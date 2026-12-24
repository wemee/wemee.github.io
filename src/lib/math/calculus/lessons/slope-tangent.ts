/**
 * 第 1 課「導數即斜率」的數學：一隻貓的輪廓線，可以放大任意倍。只算，不畫（畫在 slope-tangent.draw.ts）。
 *
 * 放大 Z 倍看 x0 附近，要的是 (f(x0+v) − f(x0))·Z，v 小到 10⁻⁸。直接相減會被捨入誤差吃掉，
 * 鏡片裡就冒出假的鋸齒，正好打臉「放大會變直」。所以每一項都自己寫 rise：
 * 先用恆等式把相減消掉，再算。slope-tangent.test.ts 拿高精度的結果對照。
 */
export interface Curve {
  f(x: number): number;
  /** 導數；沒有的地方回 NaN */
  slope(x: number): number;
  /** f(x+v) − f(x)，v 再小都準 */
  rise(x: number, v: number): number;
}

const sum = (...terms: Curve[]): Curve => ({
  f: (x) => terms.reduce((s, t) => s + t.f(x), 0),
  slope: (x) => terms.reduce((s, t) => s + t.slope(x), 0),
  rise: (x, v) => terms.reduce((s, t) => s + t.rise(x, v), 0),
});

/** 一階平滑的台階，在 c 附近升高 k，s 是緩不緩 */
const ramp = (c: number, k: number, s: number): Curve => ({
  f: (x) => (k / 2) * (1 + Math.tanh((x - c) / s)),
  slope: (x) => k / 2 / s / Math.cosh((x - c) / s) ** 2,
  rise: (x, v) => ((k / 2) * Math.sinh(v / s)) / (Math.cosh((x + v - c) / s) * Math.cosh((x - c) / s)),
});

/** 一個圓圓的隆起 */
const bump = (c: number, k: number, s: number): Curve => ({
  f: (x) => k * Math.exp(-(((x - c) / s) ** 2)),
  slope: (x) => ((-2 * (x - c)) / s / s) * k * Math.exp(-(((x - c) / s) ** 2)),
  rise: (x, v) => k * Math.exp(-(((x - c) / s) ** 2)) * Math.expm1((-v * (2 * (x - c) + v)) / s / s),
});

/** √(x²+e²)。e 是 0 的時候就是 |x|，尖的 */
const root = (e: number): Curve => ({
  f: (x) => Math.hypot(x, e),
  slope: (x) => x / Math.hypot(x, e),
  rise: (x, v) => (v === 0 ? 0 : (v * (2 * x + v)) / (Math.hypot(x + v, e) + Math.hypot(x, e))),
});

/** 一隻耳朵：高 k·w 左右。round 是耳尖的圓角半徑大小，0 就是真的尖 */
const ear = (c: number, k: number, w: number, round: number): Curve => {
  const [tip, wide] = [root(round), root(w)];
  return {
    f: (x) => k * (wide.f(x - c) - tip.f(x - c)),
    slope: (x) => k * (wide.slope(x - c) - tip.slope(x - c)),
    rise: (x, v) => k * (wide.rise(x - c, v) - tip.rise(x - c, v)),
  };
};

/** 兩隻耳朵在哪。用肉眼看一模一樣，差別只有 0.012 的圓角 */
export const EARS = { round: 1.42, sharp: 2.86 } as const;

export const CAT: Curve = sum(
  { f: () => -1.28, slope: () => 0, rise: () => 0 },
  bump(-3.72, 0.62, 0.34),
  ramp(-2.86, 1.62, 0.36),
  bump(-1.5, 0.42, 1.0),
  ramp(0.92, 0.62, 0.3),
  ramp(3.62, -2.42, 0.24),
  ear(EARS.round, 2.0, 0.46, 0.012),
  ear(EARS.sharp, 2.0, 0.46, 0),
);

/* ------------------------------------------------ 炸毛 */

const FUR = { size: 0.045, shrink: 0.385, omega: 14, more: 3 };

/**
 * 魏爾施特拉斯的函數：毛上面有更小的毛。shrink·more > 1，所以每一點都連續、每一點都沒有斜率。
 * 電腦只能加有限項，而有限項其實處處可微；所以放越大就多加幾項，加到比 1px 還細為止。
 */
export function furRise(x: number, v: number, zoom: number, amount = 1): number {
  let s = 0;
  const top = furLayers(zoom);
  for (let n = 0; n < Math.ceil(top); n++) {
    const w = FUR.omega * FUR.more ** n;
    s += Math.min(top - n, 1) * FUR.size * FUR.shrink ** n * -2 * Math.sin(w * (x + v / 2) + n) * Math.sin((w * v) / 2);
  }
  return s * amount;
}
export function furAt(x: number): number {
  let s = 0;
  for (let n = 0; n < 5; n++) s += FUR.size * FUR.shrink ** n * Math.cos(FUR.omega * FUR.more ** n * x + n);
  return s;
}
/** 這個倍率要加到第幾層毛，小數是最細那層正在淡入 */
export const furLayers = (zoom: number): number => 3.2 + Math.log(zoom) / Math.log(FUR.more);

/* ------------------------------------------------ 放大鏡 */

export const ZOOM_MAX = 1e7;

export interface Glass {
  /** 看著哪裡 */
  x: number;
  zoom: number;
  /** 0：一般的貓　1：炸毛 */
  fur: number;
}

/** 鏡片裡：從中心往右 u 個（紙上的）單位，線升高多少單位 */
export function view({ x, zoom, fur }: Glass, u: number): number {
  const v = u / zoom;
  return (CAT.rise(x, v) + (fur ? furRise(x, v, zoom, fur) : 0)) * zoom;
}

/** 紙上（沒放大）的高度 */
export const height = (x: number, fur = 0): number => CAT.f(x) + (fur ? fur * furAt(x) : 0);

/** 往左、往右各走 h，量到的兩個斜率 */
export function sides(s: Glass, h: number): { left: number; right: number } {
  const u = h * s.zoom;
  return { left: view(s, -u) / -u, right: view(s, u) / u };
}

export const DIGITS = 4;

/**
 * 小數點後有幾位已經不會再變：左右兩邊量到的，離真正的導數都不到那一位的一半。
 * −1 是連個位數都還不確定。尖角和炸毛的地方沒有導數，永遠是 −1。
 */
export function settled(s: Glass, h: number): number {
  if (s.fur) return -1;
  const m = CAT.slope(s.x);
  const { left, right } = sides(s, h);
  const off = Math.max(Math.abs(left - m), Math.abs(right - m));
  if (!(off <= 0.5)) return -1;
  return Math.min(Math.floor(-Math.log10(2 * off) + 1e-9), DIGITS);
}

/** 斜率剛好是 0 的地方（不含耳尖） */
export const FLATS: number[] = (() => {
  const out: number[] = [];
  for (let x = -4.4; x < 4.4; x += 0.01) {
    let [a, b] = [x, x + 0.01];
    if (!(CAT.slope(a) * CAT.slope(b) < 0) || (a < EARS.sharp && b > EARS.sharp)) continue;
    for (let i = 0; i < 60; i++) {
      const mid = (a + b) / 2;
      if (CAT.slope(a) * CAT.slope(mid) <= 0) b = mid;
      else a = mid;
    }
    // 圓耳朵的頂端也是平的，但那裡是陷阱，另外處理
    if (Math.abs(a - EARS.round) > 0.05) out.push(a);
  }
  return out;
})();

/* ------------------------------------------------ 推過答案的時候卡一下 */

/** 值得停的地方：斜率 0 的點、兩隻耳朵 */
export const SPOTS: readonly number[] = [...FLATS, EARS.round, EARS.sharp];
/** 停住不動的那一段佔 reach 的多少 */
const HOLD = 0.5;

/**
 * 手推到 x，鏡片停在哪。答案附近停住不動，離開之後用兩倍速追上手：
 * 直接吸過去的話，進出都會跳十幾 px，看起來像壞掉。reach 要小於相鄰兩點距離的一半。
 */
export function detent(x: number, reach: number): number {
  const m = SPOTS.find((m) => Math.abs(m - x) < reach);
  if (m === undefined) return x;
  const d = Math.abs(x - m) - reach * HOLD;
  return d <= 0 ? m : m + (Math.sign(x - m) * d) / (1 - HOLD);
}
/** 反過來：鏡片在這裡的話，手算是推到哪。重新抓起來的時候才不會跳 */
export function undent(x: number, reach: number): number {
  const m = SPOTS.find((m) => Math.abs(m - x) < reach);
  if (m === undefined || m === x) return x;
  return m + Math.sign(x - m) * (reach * HOLD + Math.abs(x - m) * (1 - HOLD));
}

/** 沒人碰的時候輪流停在這幾個地方，放大 10 的 peak 次方倍：四個空格剛好都填得滿，標題問的 1.0145 才會自己跑出來 */
export const DEMO = { spots: [-2.42, 0.95, -0.75], peak: 4.5 } as const;
