/**
 * 三顆磁鐵上面的單擺，從正上方往下看：x'' = −b x' − C x + Σ (Xᵢ − x) / (|Xᵢ − x|² + d²)^{3/2}。
 *
 * 會動的單擺和上色的圖都只用這裡的 step()，同一個步長、同一條停下來的規則。這是混沌系統，
 * 換一種積分器或步長，邊界附近的答案就會換人，點下去就對不上圖。只准用加減乘除和 sqrt：
 * 主執行緒和 worker 才會算出逐位元一樣的結果。
 *
 * 單位：長度 1 是 10 公分。繩長當成兩公尺，時間 1 就是 0.32 秒（PACE），畫面播的是真的速度；
 * 板子最遠的角落離中心 34 公分，擺角 10 度，小角度近似說得過去。
 */

/** 磁鐵離中心多遠 */
export const RADIUS = 1;
/** 摩擦。比空氣大很多，不然要等好幾分鐘才停 */
export const DRAG = 0.13;
/** 繩子把它拉回正中間的力 */
export const PULL = 0.5;
/** 球從磁鐵上方多高掠過 */
export const GAP = 0.25;
/** 步長。再切細一半，九成八以上的格子答案不變（測試守著） */
export const H = 1 / 32;
/** 板子一邊多長：48 公分 */
export const SPAN = 4.8;
/** 一根頭髮：0.08 公釐 */
export const HAIR = 0.0008;
/** 繩長兩公尺的擺，一秒是幾個時間單位：√(g/L) / √C */
export const PACE = Math.sqrt(9.8 / 2 / PULL);

const S3 = 0.8660254037844386;
/** 0 在上面，1 左下，2 右下 */
export const MAGNETS = [
  { x: 0, y: RADIUS },
  { x: -S3 * RADIUS, y: -0.5 * RADIUS },
  { x: S3 * RADIUS, y: -0.5 * RADIUS },
] as const;

const [{ x: AX, y: AY }, { x: BX, y: BY }, { x: CX, y: CY }] = MAGNETS;
const DD = GAP * GAP;

export interface Bob {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export function potential(x: number, y: number): number {
  let e = 0.5 * PULL * (x * x + y * y);
  for (const m of MAGNETS) e -= 1 / Math.sqrt((m.x - x) * (m.x - x) + (m.y - y) * (m.y - y) + DD);
  return e;
}
export const energy = (b: Bob) => 0.5 * (b.vx * b.vx + b.vy * b.vy) + potential(b.x, b.y);

/**
 * 三個窪地之間最低的那道坎。力氣只會被摩擦吃掉，一旦低於它就再也翻不出去，答案這一刻就定了，
 * 不必等它真的停。坎在兩顆磁鐵中間、正對第三顆的那條線上，沿著那條線位能最低的地方。
 */
export const RIM = (() => {
  let lo = 0;
  let hi = RADIUS;
  for (let i = 0; i < 80; i++) {
    const a = lo + (hi - lo) * 0.382;
    const b = lo + (hi - lo) * 0.618;
    if (potential(0, -a) < potential(0, -b)) hi = b;
    else lo = a;
  }
  return { y: -lo, e: potential(0, -lo) };
})();

/** 往前走一步（RK4）。回傳這一步開始時的能量 */
export function step(s: Bob): number {
  const { x, y, vx, vy } = s;
  let dx = AX - x;
  let dy = AY - y;
  let r = 1 / Math.sqrt(dx * dx + dy * dy + DD);
  let k = r * r * r;
  let e = 0.5 * (vx * vx + vy * vy) + 0.5 * PULL * (x * x + y * y) - r;
  let ax = dx * k - DRAG * vx - PULL * x;
  let ay = dy * k - DRAG * vy - PULL * y;
  dx = BX - x; dy = BY - y;
  r = 1 / Math.sqrt(dx * dx + dy * dy + DD); k = r * r * r;
  ax += dx * k; ay += dy * k; e -= r;
  dx = CX - x; dy = CY - y;
  r = 1 / Math.sqrt(dx * dx + dy * dy + DD); k = r * r * r;
  ax += dx * k; ay += dy * k; e -= r;

  const v2x = vx + 0.5 * H * ax;
  const v2y = vy + 0.5 * H * ay;
  const x2 = x + 0.5 * H * vx;
  const y2 = y + 0.5 * H * vy;
  dx = AX - x2; dy = AY - y2;
  r = 1 / Math.sqrt(dx * dx + dy * dy + DD); k = r * r * r;
  let bx = dx * k - DRAG * v2x - PULL * x2;
  let by = dy * k - DRAG * v2y - PULL * y2;
  dx = BX - x2; dy = BY - y2;
  r = 1 / Math.sqrt(dx * dx + dy * dy + DD); k = r * r * r;
  bx += dx * k; by += dy * k;
  dx = CX - x2; dy = CY - y2;
  r = 1 / Math.sqrt(dx * dx + dy * dy + DD); k = r * r * r;
  bx += dx * k; by += dy * k;

  const v3x = vx + 0.5 * H * bx;
  const v3y = vy + 0.5 * H * by;
  const x3 = x + 0.5 * H * v2x;
  const y3 = y + 0.5 * H * v2y;
  dx = AX - x3; dy = AY - y3;
  r = 1 / Math.sqrt(dx * dx + dy * dy + DD); k = r * r * r;
  let cx = dx * k - DRAG * v3x - PULL * x3;
  let cy = dy * k - DRAG * v3y - PULL * y3;
  dx = BX - x3; dy = BY - y3;
  r = 1 / Math.sqrt(dx * dx + dy * dy + DD); k = r * r * r;
  cx += dx * k; cy += dy * k;
  dx = CX - x3; dy = CY - y3;
  r = 1 / Math.sqrt(dx * dx + dy * dy + DD); k = r * r * r;
  cx += dx * k; cy += dy * k;

  const v4x = vx + H * cx;
  const v4y = vy + H * cy;
  const x4 = x + H * v3x;
  const y4 = y + H * v3y;
  dx = AX - x4; dy = AY - y4;
  r = 1 / Math.sqrt(dx * dx + dy * dy + DD); k = r * r * r;
  let gx = dx * k - DRAG * v4x - PULL * x4;
  let gy = dy * k - DRAG * v4y - PULL * y4;
  dx = BX - x4; dy = BY - y4;
  r = 1 / Math.sqrt(dx * dx + dy * dy + DD); k = r * r * r;
  gx += dx * k; gy += dy * k;
  dx = CX - x4; dy = CY - y4;
  r = 1 / Math.sqrt(dx * dx + dy * dy + DD); k = r * r * r;
  gx += dx * k; gy += dy * k;

  s.x = x + (H / 6) * (vx + 2 * (v2x + v3x) + v4x);
  s.y = y + (H / 6) * (vy + 2 * (v2y + v3y) + v4y);
  s.vx = vx + (H / 6) * (ax + 2 * (bx + cx) + gx);
  s.vy = vy + (H / 6) * (ay + 2 * (by + cy) + gy);
  return e;
}

export function nearest(x: number, y: number): 0 | 1 | 2 {
  const a = (AX - x) * (AX - x) + (AY - y) * (AY - y);
  const b = (BX - x) * (BX - x) + (BY - y) * (BY - y);
  const c = (CX - x) * (CX - x) + (CY - y) * (CY - y);
  return a <= b && a <= c ? 0 : b <= c ? 1 : 2;
}

/** 正好站在坎上可以卡很久，不能無限等 */
export const LIMIT = 4000;

export interface Landing {
  who: 0 | 1 | 2;
  /** 走了幾步，答案才定下來 */
  steps: number;
}
/** 走幾步是幾秒 */
export const seconds = (steps: number) => (steps * H) / PACE;
const scratch: Bob = { x: 0, y: 0, vx: 0, vy: 0 };
/** 從這裡輕輕放手，最後停在哪一顆 */
export function land(x: number, y: number): Landing {
  const s = scratch;
  s.x = x;
  s.y = y;
  s.vx = s.vy = 0;
  let steps = 0;
  let atX = x;
  let atY = y;
  while (steps < LIMIT) {
    atX = s.x;
    atY = s.y;
    if (step(s) < RIM.e) break;
    steps++;
  }
  return { who: nearest(atX, atY), steps };
}
