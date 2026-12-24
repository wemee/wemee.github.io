/**
 * 兩腳規量海岸線：一隻腳釘在岸上，另一隻腳沿著海岸往前找，第一次剛好離一把尺的地方就踩下去，再換腳。
 * 純計算，單位隨座標（這一頁是公尺）。
 */
export type Pt = readonly [number, number];

/** 一圈封閉的岸，最後一點不重複第一點 */
export interface Ring {
  points: readonly Pt[];
  /** 從第 0 點走到第 i 點有多長；最後多一格是整圈 */
  along: Float64Array;
}

export interface Walk {
  ruler: number;
  /** 每一步踩在哪，第一個是起點 */
  feet: Pt[];
  /** 每一步踩在第幾點（帶小數，跨過起點會繼續往上加） */
  spots: number[];
  /** 走了幾把完整的尺 */
  steps: number;
  /** 最後剩下、不滿一把尺的那一小段，直線量回起點 */
  rest: number;
  total: number;
}

export function ringOf(points: readonly Pt[]): Ring {
  const along = new Float64Array(points.length + 1);
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    along[i + 1] = along[i] + Math.hypot(nx - x, ny - y);
  });
  return { points, along };
}

export const lengthOf = (ring: Ring): number => ring.along[ring.points.length];

/** 第幾點（帶小數）→ 座標 */
export function pointAt({ points }: Ring, spot: number): Pt {
  const n = points.length;
  const i = Math.floor(spot);
  const t = spot - i;
  const [ax, ay] = points[((i % n) + n) % n];
  const [bx, by] = points[(((i + 1) % n) + n) % n];
  return [ax + (bx - ax) * t, ay + (by - ay) * t];
}

/** 沿岸走了多遠 → 第幾點（帶小數） */
export function spotAt({ points, along }: Ring, distance: number): number {
  const n = points.length;
  const whole = along[n];
  const d = ((distance % whole) + whole) % whole;
  let [lo, hi] = [0, n];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (along[mid] <= d) lo = mid;
    else hi = mid;
  }
  return lo + (d - along[lo]) / (along[hi] - along[lo] || 1);
}

/**
 * 從第 from 點（帶小數）往前，第一次離 p 剛好 r 的地方。走到 to 都沒離開就是 null。
 * 直線兩端都在圓裡，整段就都在圓裡，所以只要看端點，不會漏掉「出去又回來」。
 */
export function stepOut({ points }: Ring, p: Pt, r: number, from: number, to: number): number | null {
  const n = points.length;
  const r2 = r * r;
  // 剛好踩在轉角上的時候，小數誤差不能讓它多走一段
  const out = r2 * (1 - 1e-12);
  let [ax, ay] = pointAt({ points } as Ring, from);
  let start = from;
  for (let i = Math.floor(from); i < to; i++) {
    const end = Math.min(i + 1, to);
    const [bx, by] = end === i + 1 ? points[(i + 1) % n] : pointAt({ points } as Ring, end);
    if ((bx - p[0]) ** 2 + (by - p[1]) ** 2 >= out) {
      const [dx, dy, fx, fy] = [bx - ax, by - ay, ax - p[0], ay - p[1]];
      const a = dx * dx + dy * dy;
      const b = fx * dx + fy * dy;
      const c = fx * fx + fy * fy - r2;
      const t = (-b + Math.sqrt(Math.max(b * b - a * c, 0))) / a;
      return start + (end - start) * Math.min(Math.max(t, 0), 1);
    }
    [ax, ay, start] = [bx, by, end];
  }
  return null;
}

/** 從第 from 點出發繞一圈回來 */
export function walk(ring: Ring, ruler: number, from = 0): Walk {
  if (!(ruler > 0)) throw new Error('尺要比 0 長');
  const first = pointAt(ring, from);
  const feet: Pt[] = [first];
  const spots = [from];
  const home = from + ring.points.length;
  let [at, spot] = [first, from];
  for (;;) {
    const next = stepOut(ring, at, ruler, spot, home);
    // 剛好踩回起點，或再也走不滿一把尺
    if (next === null || home - next < 1e-9) {
      const steps = feet.length - 1 + (next === null ? 0 : 1);
      const rest = next === null ? Math.hypot(at[0] - first[0], at[1] - first[1]) : 0;
      return { ruler, feet, spots, steps, rest, total: steps * ruler + rest };
    }
    at = pointAt(ring, (spot = next));
    feet.push(at);
    spots.push(spot);
  }
}

export interface Reading {
  ruler: number;
  mean: number;
  min: number;
  max: number;
}

/** 起點換 tries 個（沿岸平均分開）各走一圈。同一把尺，從哪裡起步答案會差一點 */
export function measure(ring: Ring, ruler: number, tries = 24): Reading {
  const totals = Array.from({ length: tries }, (_, i) => walk(ring, ruler, spotAt(ring, (lengthOf(ring) * i) / tries)).total);
  return { ruler, mean: totals.reduce((a, b) => a + b, 0) / tries, min: Math.min(...totals), max: Math.max(...totals) };
}

/** 對數圖上的直線：ln 總長 = 截距 − (D − 1)·ln 尺長。回傳碎形維度 D 與最大偏離幾 % */
export function dimension(readings: readonly { ruler: number; mean: number }[]): { D: number; F: number; off: number } {
  const xs = readings.map((r) => Math.log(r.ruler));
  const ys = readings.map((r) => Math.log(r.mean));
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const [mx, my] = [mean(xs), mean(ys)];
  const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  const cut = my - slope * mx;
  return { D: 1 - slope, F: Math.exp(cut), off: Math.max(...xs.map((x, i) => Math.abs(Math.exp(ys[i] - cut - slope * x) - 1))) };
}
