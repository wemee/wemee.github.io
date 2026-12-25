/**
 * 四個框一株蕨：規則，純計算，不碰畫面。
 *
 * 一個框就是一個仿射變換 x' = ax + by + e、y' = cx + dy + f：把整株縮小、轉一轉，搬到框那裡。
 * 四個框反覆套下去，留下來的圖形只有一個，就是紙上那一株。
 * 條件只有一個：每個框都要真的變小（最大奇異值 < 1），不然會越貼越大，永遠貼不完。
 */
import type { Pt } from '../paper/pen';

/** [a, b, c, d, e, f] */
export type Affine = readonly [number, number, number, number, number, number];
export interface Box {
  x: readonly [number, number];
  y: readonly [number, number];
}
/** 一株：四個框，加上「整株」本身佔哪一塊、從哪裡長出來 */
export interface Plant {
  maps: readonly Affine[];
  /** 整株的外框，四個小框都是它縮小來的 */
  box: Box;
  /** 轉的時候釘住的點 */
  root: Pt;
}

/** 框最大只能是整株的這麼多倍 */
export const LIMIT = 0.95;
/** 框最小縮到這樣，再小就抓不回來了 */
export const LEAST = 0.05;

/* ------------------------------------------------ 一個框 */

export const apply = ([a, b, c, d, e, f]: Affine, [x, y]: Pt): Pt => [a * x + b * y + e, c * x + d * y + f];
export const det = ([a, b, c, d]: Affine): number => a * d - b * c;
/** 先做 q 再做 p：葉子上的葉子 */
export const after = (p: Affine, q: Affine): Affine => {
  const [e, f] = apply(p, [q[4], q[5]]);
  return [p[0] * q[0] + p[1] * q[2], p[0] * q[1] + p[1] * q[3], p[2] * q[0] + p[3] * q[2], p[2] * q[1] + p[3] * q[3], e, f];
};

/** 最大奇異值：最長的那個方向變幾倍 */
export function stretch([a, b, c, d]: Affine): number {
  const s = a * a + b * b + c * c + d * d;
  const t = a * d - b * c;
  return Math.sqrt((s + Math.sqrt(Math.max(s * s - 4 * t * t, 0))) / 2);
}

/** 框的四個角：左下、右下、右上、左上（鏡射過的框會反過來繞） */
export const cornersOf = (m: Affine, { x, y }: Box): [Pt, Pt, Pt, Pt] =>
  [apply(m, [x[0], y[0]]), apply(m, [x[1], y[0]]), apply(m, [x[1], y[1]]), apply(m, [x[0], y[1]])];

/** 反過來：知道框的左下、右下、左上，算出是哪一個矩陣 */
export function fromCorners(o: Pt, right: Pt, up: Pt, { x, y }: Box): Affine {
  const [w, h] = [x[1] - x[0], y[1] - y[0]];
  const [a, c] = [(right[0] - o[0]) / w, (right[1] - o[1]) / w];
  const [b, d] = [(up[0] - o[0]) / h, (up[1] - o[1]) / h];
  return [a, b, c, d, o[0] - a * x[0] - b * y[0], o[1] - c * x[0] - d * y[0]];
}

/** 點在不在平行四邊形裡（px 或數學座標都行） */
export function inFrame(q: readonly Pt[], [x, y]: Pt): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = q[i];
    const [bx, by] = q[(i + 1) % 4];
    const s = Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
    if (s && sign && s !== sign) return false;
    sign ||= s;
  }
  return sign !== 0;
}

/* ------------------------------------------------ 拉一個框 */

/** 把手放右邊；根已經快到右緣的時候槓桿太短，改放左邊 */
const farX = ({ box: { x }, root }: Plant): number => (x[1] - root[0] > 0.2 * (x[1] - x[0]) ? x[1] : x[0]);
/** 角上的把手（整株的座標） */
export const tipOf = (p: Plant): Pt => [farX(p), p.box.y[1]];
/** 邊上的把手 */
export const sideOf = (p: Plant, k: number): Pt => {
  const { y } = p.box;
  // 莖很短，中間那點會和角上的黏在一起
  return [farX(p), y[0] + (y[1] - y[0]) * (k === 0 ? 0.3 : 0.5)];
};

/** 整個框搬走 */
export const moveBy = (m: Affine, [dx, dy]: Pt): Affine => [m[0], m[1], m[2], m[3], m[4] + dx, m[5] + dy];

/** 釘住 root，換一組 2×2：平移要跟著改，root 才不會跑 */
function pinned(m: Affine, [a, b, c, d]: readonly [number, number, number, number], root: Pt): Affine {
  const [x, y] = apply(m, root);
  return [a, b, c, d, x - a * root[0] - b * root[1], y - c * root[0] - d * root[1]];
}

/** 拉角：框繞著根轉、放大縮小，形狀不變。太大、太小就停在邊界上，方向照樣跟著手 */
export function pullTip(m: Affine, plant: Plant, to: Pt): Affine {
  const { root } = plant;
  const [px, py] = apply(m, root);
  const [tx, ty] = apply(m, tipOf(plant));
  const [vx, vy, wx, wy] = [tx - px, ty - py, to[0] - px, to[1] - py];
  const v2 = vx * vx + vy * vy;
  const want = Math.hypot(wx, wy);
  if (v2 < 1e-12 || want < 1e-9) return m;
  // 複數相除：轉多少、放大多少
  let [re, im] = [(wx * vx + wy * vy) / v2, (wy * vx - wx * vy) / v2];
  const size = stretch(m) * Math.hypot(re, im);
  const k = size > LIMIT ? LIMIT / size : size < LEAST ? LEAST / size : 1;
  re *= k;
  im *= k;
  const [a, b, c, d] = m;
  return pinned(m, [re * a - im * c, re * b - im * d, im * a + re * c, im * b + re * d], root);
}

/** 拉邊：只動矩陣的第一欄。框變寬、變窄、推歪，拉過頭就翻面 */
export function pullSide(m: Affine, plant: Plant, k: number, to: Pt): Affine {
  const { root } = plant;
  const [sx, sy] = sideOf(plant, k);
  const [px, py] = apply(m, root);
  const [run, rise] = [sx - root[0], sy - root[1]];
  const [, b, , d] = m;
  const [a, c] = [(to[0] - px - rise * b) / run, (to[1] - py - rise * d) / run];
  const fits = (r: number) => stretch([a * r, b, c * r, d, 0, 0]) <= LIMIT;
  let r = 1;
  if (!fits(1)) {
    // 第一欄縮到 0 一定放得下，中間只有一個界線
    let lo = 0;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + r) / 2;
      if (fits(mid)) lo = mid;
      else r = mid;
    }
    r = lo;
  }
  const next = pinned(m, [a * r, b, c * r, d], root);
  // 角上那點剛好壓到根的話，就再也轉不動了
  const [ox, oy] = apply(next, tipOf(plant));
  const reach = Math.hypot(plant.box.x[1] - plant.box.x[0], plant.box.y[1] - plant.box.y[0]);
  return Math.hypot(ox - px, oy - py) < 0.01 * reach ? m : next;
}

export const full = (m: Affine): boolean => stretch(m) > LIMIT - 1e-4;

/* ------------------------------------------------ 整株 */

/** 每個框分到多少點：照面積分，薄的、小的也至少分到一點 */
export function odds(maps: readonly Affine[], least = 0.012): number[] {
  const area = maps.map((m) => Math.abs(det(m)));
  const sum = area.reduce((s, v) => s + v, 0) || 1;
  const raised = area.map((v) => Math.max(v / sum, least));
  const total = raised.reduce((s, v) => s + v, 0);
  return raised.map((v) => v / total);
}

const AROUND: readonly Pt[] = Array.from({ length: 32 }, (_, i): Pt => [Math.cos((i * Math.PI) / 16), Math.sin((i * Math.PI) / 16)]);

/**
 * 整株佔多大一塊。尖端是骰子很難剛好走到的地方，所以不靠撒點：
 * 只留 32 個方向上最外面的點，四個框各送一次，再留最外面的，幾十輪就停在真正的邊上
 */
export function extent(maps: readonly Affine[], rounds = 60): Box {
  let rim: Pt[] = maps.map(still);
  let last = 0;
  for (let n = 0; n < rounds; n++) {
    const far = AROUND.map(() => -Infinity);
    const next: Pt[] = [];
    for (const m of maps)
      for (const p of rim) {
        const q = apply(m, p);
        for (let i = 0; i < 32; i++) {
          const d = q[0] * AROUND[i][0] + q[1] * AROUND[i][1];
          if (d > far[i]) [far[i], next[i]] = [d, q];
        }
      }
    rim = [...new Set(next)];
    const size = far.reduce((s, v) => s + v, 0);
    if (n > 8 && Math.abs(size - last) < 1e-5 * Math.abs(far[0] + far[16] + far[8] + far[24])) break;
    last = size;
  }
  const [xs, ys] = [rim.map((p) => p[0]), rim.map((p) => p[1])];
  return { x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)] };
}

/** 一直套同一個框，最後會停在哪 */
export function still([a, b, c, d, e, f]: Affine): Pt {
  const q = (1 - a) * (1 - d) - b * c;
  return [((1 - d) * e + b * f) / q, (c * e + (1 - a) * f) / q];
}

/** 太扁的框（整株被壓成一條線）撐開一點，抓點才不會疊在一起 */
export function roomy({ x, y }: Box): Box {
  const [w, h] = [x[1] - x[0], y[1] - y[0]];
  const least = Math.max(w, h, 1e-6) * 0.12;
  const wide = ([a, b]: readonly [number, number]): readonly [number, number] =>
    b - a >= least ? [a, b] : [(a + b - least) / 2, (a + b + least) / 2];
  return { x: wide(x), y: wide(y) };
}

/* ------------------------------------------------ 從一株變成另一株 */

/** 拆成：根在哪、直的那一欄朝哪裡、多長，橫的那一欄用直的當座標寫。轉過去才不會中途壓扁 */
interface Pose { at: Pt; turn: number; long: number; side: Pt }
function poseOf(m: Affine, root: Pt): Pose {
  const [a, b, c, d] = m;
  const long = Math.hypot(b, d);
  const [ux, uy] = long > 1e-9 ? [b / long, d / long] : [0, 1];
  return { at: apply(m, root), turn: Math.atan2(uy, ux), long, side: [a * uy - c * ux, a * ux + c * uy] };
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mix2 = (p: Pt, q: Pt, k: number): Pt => [mix(p[0], q[0], k), mix(p[1], q[1], k)];

/** 一個框走到另一個框。兩頭都縮得夠小，中間每一刻也都夠小 */
export function blend(m: Affine, n: Affine, k: number, from: Pt = [0, 0], to: Pt = from): Affine {
  const [p, q] = [poseOf(m, from), poseOf(n, to)];
  const turn = q.turn - p.turn;
  const t = p.turn + (turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI))) * k;
  const long = mix(p.long, q.long, k);
  const [u, v] = mix2(p.side, q.side, k);
  const [ux, uy] = [Math.cos(t), Math.sin(t)];
  const [a, b, c, d] = [u * uy + v * ux, ux * long, v * uy - u * ux, uy * long];
  const root = mix2(from, to, k);
  const [x, y] = mix2(p.at, q.at, k);
  return [a, b, c, d, x - a * root[0] - b * root[1], y - c * root[0] - d * root[1]];
}

export function morph(from: Plant, to: Plant, k: number): Plant {
  if (k <= 0) return from;
  if (k >= 1) return to;
  return {
    maps: from.maps.map((m, n) => blend(m, to.maps[n], k, from.root, to.root)),
    root: mix2(from.root, to.root, k),
    box: { x: mix2(from.box.x, to.box.x, k), y: mix2(from.box.y, to.box.y, k) },
  };
}

export const union = (a: Box, b: Box): Box => ({
  x: [Math.min(a.x[0], b.x[0]), Math.max(a.x[1], b.x[1])],
  y: [Math.min(a.y[0], b.y[0]), Math.max(a.y[1], b.y[1])],
});
/** 四個框的角全部包進來 */
export function framesBox({ maps, box }: Plant): Box {
  const all = maps.flatMap((m) => cornersOf(m, box));
  const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])];
  return { x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)] };
}
export const sizeOf = ({ x, y }: Box): number => Math.hypot(x[1] - x[0], y[1] - y[0]);
