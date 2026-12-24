/**
 * 筊：形狀、剛體物理、機率。沒有 DOM。
 *
 * 結果在放手那一刻先用公平的亂數抽好，再從這裡的剛體模擬裡挑一段「真的會停成那樣」的丟法。
 * 為什麼不直接看物理停成什麼：一面平一面凸，停成哪一面跟形狀、丟法都有關，在這套模擬裡
 * 平面朝上五成三到六成四都有，聖筊就不會剛好是 1/2。這樣做，動作是真的、機率也是準的。
 *
 * 本體座標：x 沿著月牙的長邊，y 是平面那一側的法線，z 是月牙凸出去的方向，原點在重心。
 */
import type { Rng } from '@/lib/kit/rng';

export type Vec3 = [number, number, number];
/** x, y, z, w */
export type Quat = [number, number, number, number];
export type Result = 'sheng' | 'xiao' | 'yin';

/* ================= 機率 ================= */

/** flat：這一片是不是平面朝上 */
export function resultOf(flatA: boolean, flatB: boolean): Result {
  if (flatA !== flatB) return 'sheng';
  return flatA ? 'xiao' : 'yin';
}

/** 一片平面朝上的機率是 p 時，三種結果各是多少 */
export function odds(p: number): Record<Result, number> {
  return { sheng: 2 * p * (1 - p), xiao: p * p, yin: (1 - p) ** 2 };
}

/** 平均要丟幾次，才會第一次出現「連續 n 次」。p 是單次成功的機率 */
export function throwsUntilStreak(p: number, n: number): number {
  return (1 - p ** n) / ((1 - p) * p ** n);
}

/** 第 1、2、3… max 次才湊到「連續 n 次」的機率各是多少（索引 0 對應第 1 次） */
export function streakOdds(p: number, n: number, max: number): number[] {
  // alive[k]：還沒湊到、而且現在正連著 k 次
  let alive = [1, ...Array<number>(n - 1).fill(0)];
  return Array.from({ length: max }, () => {
    const done = alive[n - 1] * p;
    alive = alive.map((_, k) => (k ? alive[k - 1] * p : alive.reduce((a, b) => a + b) * (1 - p)));
    return done;
  });
}

/* ================= 形狀 ================= */

/** 月牙中線是一段圓弧：半徑、半張角；再加半寬與最厚處。單位是畫面的世界座標 */
export const SHAPE = { radius: 0.36, half: 1.24, width: 0.158, thick: 0.17 };

/** u -1..1 沿著長邊、v -1..1 橫過寬度。回傳平面上的位置與那裡的厚度 */
export function surface(u: number, v: number) {
  const a = SHAPE.half * u;
  const taper = Math.max(1 - Math.abs(u) ** 2.2, 0);
  const w = SHAPE.width * taper ** 0.72;
  const r = SHAPE.radius + w * v;
  return {
    x: r * Math.sin(a),
    z: r * Math.cos(a) - SHAPE.radius,
    depth: SHAPE.thick * taper ** 0.7 * Math.max(1 - Math.abs(v) ** 2.3, 0) ** 0.6,
  };
}

const body = (() => {
  // 沿 u、v 把體積切成小柱子，數值積分出重心與轉動慣量（質量設成 1）
  const N = 60;
  const cells: { x: number; y: number; z: number; m: number }[] = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < 24; j++) {
      const u = ((i + 0.5) / N) * 2 - 1;
      const v = ((j + 0.5) / 24) * 2 - 1;
      const s = surface(u, v);
      const w = SHAPE.width * Math.max(1 - Math.abs(u) ** 2.2, 0) ** 0.72;
      const area = (SHAPE.radius + w * v) * w;
      for (let k = 0; k < 6; k++) cells.push({ x: s.x, y: (-s.depth * (k + 0.5)) / 6, z: s.z, m: area * s.depth });
    }
  }
  const mass = cells.reduce((n, c) => n + c.m, 0);
  const cy = cells.reduce((n, c) => n + c.m * c.y, 0) / mass;
  const cz = cells.reduce((n, c) => n + c.m * c.z, 0) / mass;
  let xx = 0, yy = 0, zz = 0, yz = 0;
  for (const c of cells) {
    const y = c.y - cy;
    const z = c.z - cz;
    const m = c.m / mass;
    xx += m * (y * y + z * z);
    yy += m * (c.x * c.x + z * z);
    zz += m * (c.x * c.x + y * y);
    yz -= m * y * z;
  }
  // x 方向左右對稱，只剩 yz 這一項，反矩陣可以直接寫出來
  const det = yy * zz - yz * yz;
  const inv = { xx: 1 / xx, yy: zz / det, zz: yy / det, yz: -yz / det };

  // 可能碰到地面的點：平面的邊緣，加上凸面
  const points: number[] = [];
  for (let i = 0; i <= 14; i++) {
    const u = (i / 14) * 2 - 1;
    for (const v of [-1, 1]) {
      const s = surface(u * 0.995, v);
      points.push(s.x, -cy, s.z - cz);
    }
  }
  for (let i = 1; i < 18; i++) {
    for (let j = 1; j < 10; j++) {
      const s = surface((i / 18) * 2 - 1, (j / 10) * 2 - 1);
      points.push(s.x, -s.depth - cy, s.z - cz);
    }
  }
  return { cy, cz, inv, points: new Float64Array(points) };
})();

/** 重心在形狀座標裡的位置，畫模型時要扣掉 */
export const COM = { y: body.cy, z: body.cz };

/** 用幾顆球近似一片筊：算影子、判斷兩片有沒有疊在一起 */
export const BALLS: { at: Vec3; r: number }[] = [-0.9, -0.68, -0.42, -0.14, 0.14, 0.42, 0.68, 0.9].map((u) => {
  const s = surface(u, 0);
  return { at: [s.x, -s.depth * 0.5 - body.cy, s.z - body.cz], r: Math.max(s.depth * 0.72, 0.035) };
});

/* ================= 四元數 ================= */

export const rotate = (q: Quat, v: Vec3): Vec3 => {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};

export const multiply = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const axisAngle = (x: number, y: number, z: number, angle: number): Quat => {
  const s = Math.sin(angle / 2) / (Math.hypot(x, y, z) || 1);
  return [x * s, y * s, z * s, Math.cos(angle / 2)];
};
const normalize = (q: Quat): Quat => {
  const n = Math.hypot(...q);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
};
export const slerp = (a: Quat, b: Quat, t: number): Quat => {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  return normalize([0, 1, 2, 3].map((i) => a[i] + (b[i] * sign - a[i]) * t) as Quat);
};

/* ================= 剛體 ================= */

export interface Pose {
  p: Vec3;
  q: Quat;
}

export interface Hit {
  /** 放手後幾秒 */
  t: number;
  /** 撞擊的速度，拿來決定聲音大小 */
  speed: number;
  /** 哪一種碰法：平面整個拍下去，還是凸面或尖端點一下 */
  flat: boolean;
  at: Vec3;
}

export interface Flight {
  /** 每 FRAME 秒一格 */
  frames: Pose[];
  hits: Hit[];
  flatUp: boolean;
  settled: boolean;
}

const GRAVITY = 21;
const STEP = 1 / 240;
/** 錄影的間隔 */
export const FRAME = STEP * 2;
const MAX_SECONDS = 4.5;

/** 平面朝上的程度：1 完全朝上、-1 完全朝下 */
export const upness = (q: Quat) => rotate(q, [0, 1, 0])[1];

/** 丟一片到 y=0 的石地上，一路算到停。一次丟筊要試好幾片，所以內圈不配置陣列 */
/** fence：滾出去太遠就不用再算了，反正不會用 */
export function simulate(start: Pose, velocity: Vec3, spin: Vec3, fence?: Area): Flight {
  let [px, py, pz] = start.p;
  let [qx, qy, qz, qw] = start.q;
  let [vx, vy, vz] = velocity;
  let [wx, wy, wz] = spin;
  const frames: Pose[] = [{ p: start.p, q: start.q }];
  const hits: Hit[] = [];
  let quiet = 0;
  let lastHit = -1;
  let settled = false;
  const { points, inv } = body;
  const count = points.length / 3;

  for (let n = 1; n <= MAX_SECONDS / STEP; n++) {
    vy -= GRAVITY * STEP;
    if (fence && (px < fence.x0 - 0.3 || px > fence.x1 + 0.3 || pz > fence.z1 + 0.3 || pz < fence.z0 - 0.3) && py < REACH) break;

    if (py < REACH) {
      // 旋轉矩陣，欄是本體的 x、y、z 軸
      const m00 = 1 - 2 * (qy * qy + qz * qz), m01 = 2 * (qx * qy - qz * qw), m02 = 2 * (qx * qz + qy * qw);
      const m10 = 2 * (qx * qy + qz * qw), m11 = 1 - 2 * (qx * qx + qz * qz), m12 = 2 * (qy * qz - qx * qw);
      const m20 = 2 * (qx * qz - qy * qw), m21 = 2 * (qy * qz + qx * qw), m22 = 1 - 2 * (qx * qx + qy * qy);

      let touching = 0;
      let deepest = 0;
      for (let i = 0; i < count; i++) {
        const x = points[i * 3], y = points[i * 3 + 1], z = points[i * 3 + 2];
        const ry = m10 * x + m11 * y + m12 * z;
        if (py + ry > 0.0015) continue;
        touch[touching * 3] = m00 * x + m01 * y + m02 * z;
        touch[touching * 3 + 1] = ry;
        touch[touching * 3 + 2] = m20 * x + m21 * y + m22 * z;
        touching++;
        if (py + ry < deepest) deepest = py + ry;
      }

      if (touching) {
        // 世界座標的 I⁻¹，對稱矩陣
        const a0 = inv.xx * m00, a1 = inv.yy * m01 + inv.yz * m02, a2 = inv.yz * m01 + inv.zz * m02;
        const b0 = inv.xx * m10, b1 = inv.yy * m11 + inv.yz * m12, b2 = inv.yz * m11 + inv.zz * m12;
        const c0 = inv.xx * m20, c1 = inv.yy * m21 + inv.yz * m22, c2 = inv.yz * m21 + inv.zz * m22;
        const ixx = a0 * m00 + a1 * m01 + a2 * m02, ixy = a0 * m10 + a1 * m11 + a2 * m12, ixz = a0 * m20 + a1 * m21 + a2 * m22;
        const iyy = b0 * m10 + b1 * m11 + b2 * m12, iyz = b0 * m20 + b1 * m21 + b2 * m22, izz = c0 * m20 + c1 * m21 + c2 * m22;

        const used = manifold(touching);
        let impact = 0;
        for (let i = 0; i < used; i++) {
          const o = picked[i] * 3;
          const vn = vy + wz * touch[o] - wx * touch[o + 2];
          impact = Math.max(impact, -vn);
          // 往下的速度大才彈；躺著時的小抖動不彈，不然永遠停不下來
          bounce[i] = vn < -0.75 ? -0.3 * vn : 0;
          pushed[i] = 0;
        }
        for (let pass = 0; pass < 6; pass++) {
          for (let i = 0; i < used; i++) {
            const o = picked[i] * 3;
            const rx = touch[o], ry = touch[o + 1], rz = touch[o + 2];
            // 法線方向：不准穿過地面。力矩 r × n = (-rz, 0, rx)
            const ax = -ixx * rz + ixz * rx, ay = -ixy * rz + iyz * rx, az = -ixz * rz + izz * rx;
            const vn = vy + wz * rx - wx * rz;
            const total = Math.max(pushed[i] + (bounce[i] - vn) / (1 + az * rx - ax * rz), 0);
            const jn = total - pushed[i];
            pushed[i] = total;
            vy += jn;
            wx += ax * jn;
            wy += ay * jn;
            wz += az * jn;

            // 摩擦：把接觸點的水平速度往 0 拉，最多拉到摩擦係數 × 正向力
            const sx = vx + wy * rz - wz * ry;
            const sz = vz + wx * ry - wy * rx;
            const speed = Math.hypot(sx, sz);
            if (speed < 1e-6) continue;
            const dx = sx / speed, dz = sz / speed;
            const tx = ry * dz, ty = rz * dx - rx * dz, tz = -ry * dx;
            const bx = ixx * tx + ixy * ty + ixz * tz, by = ixy * tx + iyy * ty + iyz * tz, bz = ixz * tx + iyz * ty + izz * tz;
            const jt = -Math.min(speed / (1 + bx * tx + by * ty + bz * tz), 0.42 * pushed[i]);
            vx += dx * jt;
            vz += dz * jt;
            wx += bx * jt;
            wy += by * jt;
            wz += bz * jt;
          }
        }
        py -= Math.min(deepest + 0.001, 0) * 0.35;

        // 木頭和石頭互磨：凸面朝下時會搖幾下，然後停
        const spinning = Math.hypot(wx, wy, wz);
        const calm = spinning < 1.2 && Math.hypot(vx, vy, vz) < 0.35;
        const drag = Math.max(1 - (calm ? 14 : 3.4) * STEP - (5 * STEP) / Math.max(spinning, 1e-6), 0);
        if (calm) {
          vx *= 1 - 10 * STEP;
          vz *= 1 - 10 * STEP;
        }
        wx *= drag;
        wy *= drag;
        wz *= drag;

        const t = n * STEP;
        if (impact > 0.35 && t - lastHit > 0.035) {
          hits.push({ t, speed: impact, flat: m11 < -0.9, at: [px, 0, pz] });
          lastHit = t;
        }
        quiet = Math.hypot(vx, vy, vz) < 0.07 && Math.hypot(wx, wy, wz) < 0.25 ? quiet + STEP : 0;
      }
    }

    px += vx * STEP;
    py += vy * STEP;
    pz += vz * STEP;
    const h = STEP / 2;
    const nx = qx + h * (wx * qw + wy * qz - wz * qy);
    const ny = qy + h * (wy * qw + wz * qx - wx * qz);
    const nz = qz + h * (wz * qw + wx * qy - wy * qx);
    const nw = qw - h * (wx * qx + wy * qy + wz * qz);
    const k = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
    qx = nx * k;
    qy = ny * k;
    qz = nz * k;
    qw = nw * k;
    if (n % 2 === 0) frames.push({ p: [px, py, pz], q: [qx, qy, qz, qw] });

    if (quiet > 0.12) {
      settled = true;
      break;
    }
  }

  const up = upness([qx, qy, qz, qw]);
  return { frames, hits, flatUp: up > 0, settled: settled && Math.abs(up) > 0.8 };
}

/** 重心離地超過這個高度就不可能碰到地面 */
const REACH = 0.5;
const touch = new Float64Array(400 * 3);
const picked = new Int32Array(4);
const pushed = new Float64Array(4);
const bounce = new Float64Array(4);

/** 從一堆接觸點挑出撐得最開的四個，躺平時才不用解三十幾個點。回傳挑了幾個 */
function manifold(count: number): number {
  if (count <= 4) {
    for (let i = 0; i < count; i++) picked[i] = i;
    return count;
  }
  let a = 0, b = 0, c = 0, d = 0, top = Infinity;
  for (let i = 0; i < count; i++) if (touch[i * 3 + 1] < top) [top, a] = [touch[i * 3 + 1], i];
  const ax = touch[a * 3], az = touch[a * 3 + 2];
  top = -1;
  for (let i = 0; i < count; i++) {
    const far = (touch[i * 3] - ax) ** 2 + (touch[i * 3 + 2] - az) ** 2;
    if (far > top) [top, b] = [far, i];
  }
  const bx = touch[b * 3] - ax, bz = touch[b * 3 + 2] - az;
  let left = -Infinity, right = Infinity;
  for (let i = 0; i < count; i++) {
    const side = bx * (touch[i * 3 + 2] - az) - bz * (touch[i * 3] - ax);
    if (side > left) [left, c] = [side, i];
    if (side < right) [right, d] = [side, i];
  }
  picked[0] = a;
  picked[1] = b;
  picked[2] = c;
  picked[3] = d;
  return 4;
}

/* ================= 丟 ================= */

/** 兩片合在手心：平面貼平面，月牙開口朝上，微微側身讓人看得出是兩片 */
export function heldPose(at: Vec3, turn = 0.62, sway = 0): [Pose, Pose] {
  const gap = -body.cy + 0.004;
  const stand = multiply(axisAngle(0, 0, 1, sway), multiply(axisAngle(1, 0, 0, 0.35), axisAngle(0, 1, 0, turn)));
  const front = multiply(axisAngle(0, 0, 1, Math.PI), axisAngle(1, 0, 0, -Math.PI / 2));
  const back = axisAngle(1, 0, 0, Math.PI / 2);
  return [front, back].map((local) => {
    const q = multiply(stand, local);
    const n = rotate(q, [0, 1, 0]);
    // 凸出去的那一側往下，讓整副的中心落在 at
    return { p: [at[0] - n[0] * gap, at[1] - n[1] * gap, at[2] - n[2] * gap] as Vec3, q };
  }) as [Pose, Pose];
}

export interface Area {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** 觀看的位置，大約就好（畫面的眼睛在 layout.ts） */
const EYE: Vec3 = [0, 3.6, 8];

export interface ThrowOptions {
  rng: Rng;
  from: [Pose, Pose];
  /** 甩出去的方向與力道，各 -1..1；沒甩就是 0 */
  flick?: { x: number; up: number; z: number };
  /** 要停在這塊地上（手機畫面窄，丟出畫面外就看不到結果了） */
  area: Area;
}

export interface Throw {
  result: Result;
  flights: [Flight, Flight];
  /** 兩片都停下來是第幾秒 */
  seconds: number;
  /** 試了幾次才挑到，測試用 */
  tries: number;
}

/**
 * 看得出是哪一面嗎。平面朝上時會靠圓弧歪一邊，要是剛好往後仰，從前面只看得到紅漆，
 * 明明是笑筊看起來卻像聖筊。凸面朝上的怎麼看都是紅的，沒這個問題。
 */
export function legible({ p, q }: Pose): boolean {
  const n = rotate(q, [0, 1, 0]);
  if (n[1] < 0) return true;
  const to = [EYE[0] - p[0], EYE[1] - p[1], EYE[2] - p[2]];
  return (n[0] * to[0] + n[1] * to[1] + n[2] * to[2]) / Math.hypot(...to) > 0.3;
}

/** 一次做完。畫面上用的是下面那個可以分幾幀做的版本 */
export function throwBlocks(options: ThrowOptions): Throw {
  const search = searchThrow(options);
  for (;;) {
    const step = search.next();
    if (step.done) return step.value;
  }
}

/** 結果在第一步就抽好，接下來每一步試丟一次，直到挑到停成那樣的丟法 */
export function* searchThrow({ rng, from, flick, area }: ThrowOptions): Generator<void, Throw> {
  const flat = [rng.chance(0.5), rng.chance(0.5)];
  const f = flick ?? { x: 0, up: 0, z: 0 };
  let tries = 0;

  /** 挑一段停在場地裡、結果對、又沒撞到另一片的丟法；試太多次就先放棄 */
  const cast = function* (i: 0 | 1, round: number, other?: Flight): Generator<void, { flight?: Flight; backup?: Flight }> {
    const side = i ? 1 : -1;
    let backup: Flight | undefined;
    // 落地後往哪邊滾，旋轉怎麼丟就怎麼偏；沒丟進場地的那幾次告訴我們該修多少
    let missX = 0;
    let missZ = 0;
    for (let n = 0; n < 28; n++) {
      tries++;
      yield;
      const start = from[i];
      // 先決定要落在哪，再反推水平速度；落地後還會滑一點
      const width = area.x1 - area.x0;
      // 往邊邊甩、又一直停到外面時，就慢慢放棄方向，往中間丟
      const obey = Math.max(1 - n / 14, 0) / (1 + round);
      const middle = (area.x0 + area.x1) / 2 + f.x * width * 0.2 * obey;
      const aimX = Math.min(Math.max(middle + side * width * rng.range(0.15, 0.33), area.x0 + 0.3), area.x1 - 0.3);
      const aimZ = area.z0 + (area.z1 - area.z0) * (rng.range(0.25, 0.75) - f.z * 0.2 * obey);
      const up = rng.range(4.6, 6) + f.up * 2.2;
      const air = (up + Math.sqrt(up * up + 2 * GRAVITY * Math.max(start.p[1], 0.05))) / GRAVITY;
      const spin = (9 + 5 * Math.max(f.up, 0)) * (n > 18 ? 1.4 : 1);
      const flight = simulate(
        start,
        [((aimX - missX - start.p[0]) / air) * 0.92, up, ((aimZ - missZ - start.p[2]) / air) * 0.92],
        [rng.gauss(0, spin), rng.gauss(0, spin * 0.5), side * rng.gauss(4, spin * 0.8)],
        area,
      );
      const end = flight.frames[flight.frames.length - 1].p;
      missX += (end[0] - aimX) * 0.3;
      missZ += (end[2] - aimZ) * 0.3;
      if (!flight.settled || flight.flatUp !== flat[i]) continue;
      backup ??= flight;
      const inside = end[0] > area.x0 && end[0] < area.x1 && end[2] > area.z0 && end[2] < area.z1;
      if (inside && legible(flight.frames[flight.frames.length - 1]) && !(other && overlap(flight, other))) return { flight };
    }
    return { backup };
  };

  let a: Flight | undefined;
  let b: Flight | undefined;
  // 第一片可能剛好佔住第二片唯一能停的地方，那就兩片重來
  for (let round = 0; round < 24 && !b; round++) {
    const first = yield* cast(0, round);
    a = first.flight ?? (round === 23 ? first.backup : undefined);
    const second = a && (yield* cast(1, round, a));
    b = second?.flight ?? (round === 23 ? second?.backup : undefined);
  }
  if (!a || !b) throw new Error('筊丟了七百多次都沒停成抽到的樣子，場地設定有問題');
  return {
    result: resultOf(flat[0], flat[1]),
    flights: [a, b],
    seconds: Math.max(a.frames.length, b.frames.length) * FRAME,
    tries,
  };
}

/** 播放到第 t 秒的姿勢 */
export function poseAt(flight: Flight, t: number): Pose {
  const { frames } = flight;
  const at = Math.min(Math.max(t / FRAME, 0), frames.length - 1);
  const i = Math.min(Math.floor(at), frames.length - 2);
  const k = at - i;
  const a = frames[i];
  const b = frames[i + 1];
  return {
    p: [0, 1, 2].map((n) => a.p[n] + (b.p[n] - a.p[n]) * k) as Vec3,
    q: slerp(a.q, b.q, k),
  };
}

const centers = (pose: Pose) =>
  BALLS.map((ball) => {
    const r = rotate(pose.q, ball.at);
    return [pose.p[0] + r[0], pose.p[1] + r[1], pose.p[2] + r[2]];
  });

/** 兩片會不會疊在一起。剛放手時本來就貼著，過 0.3 秒才開始看 */
function overlap(a: Flight, b: Flight): boolean {
  const length = Math.max(a.frames.length, b.frames.length);
  for (let i = 36; i < length + 4; i += 4) {
    const ca = centers(a.frames[Math.min(i, a.frames.length - 1)]);
    const cb = centers(b.frames[Math.min(i, b.frames.length - 1)]);
    const near = i < length ? 0.2 : 0.3;
    for (const p of ca) {
      for (const q of cb) if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 < near * near) return true;
    }
  }
  return false;
}
