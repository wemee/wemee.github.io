/**
 * 歸零山是怎麼長出來的：先用稜線和溪谷的骨架拉出大形狀，再讓雨水沖幾百次，
 * 沖出來的支稜、支流和 V 形谷才像真的山（單純疊雜訊只會像一堆饅頭）。
 * 完全沒有外部資料，同一個種子每次都長出同一座山。
 *
 * 侵蝕：stream power（E = K·A^m·S，隱式解，Braun & Willett 2013）＋邊坡擴散與安息角。
 */
import { createRng } from '@/lib/kit/rng';

type Line = [x: number, y: number, h: number][];

/** 世界是 14 × 8 公里，計算時四周多留 1 公里，免得邊界的假瀑布出現在地圖上 */
export const WIDTH_KM = 14;
export const HEIGHT_KM = 8;
const PAD = 1;
/** 抬升時看多大一片的平均，格數（× 40 公尺） */
const BROAD = 8;

/* x 向東、y 向南，單位公里；h 公尺 */
const RIDGES: Line[] = [
  // 主稜
  [[-1.5, 2.9, 2280], [0.4, 2.5, 2430], [1.9, 2.25, 2560], [3.3, 1.75, 2745], [4.2, 1.45, 2620], [4.9, 1.05, 2900], [5.55, 1.3, 2760], [6.35, 1.6, 2600], [7.3, 1.35, 2680], [8.5, 1.1, 2560], [10.1, 1.55, 2730], [11.6, 1.25, 2500], [13.4, 1.6, 2380], [15.5, 1.5, 2250]],
  // 擋路尖支稜，尾巴連到「還有一座」
  [[6.35, 1.6, 2600], [6.75, 2.35, 2430], [6.85, 3.1, 2400], [7.05, 3.85, 2560], [7.45, 4.5, 2210], [7.75, 5.05, 1960], [8.0, 5.6, 1985], [8.05, 6.1, 1600], [8.0, 6.5, 1330]],
  // 斷訊山往南
  [[3.3, 1.75, 2745], [3.45, 2.9, 2480], [3.9, 3.9, 2300], [4.1, 4.9, 2080], [4.6, 5.9, 1780], [5.2, 6.8, 1500], [5.6, 7.8, 1290], [5.8, 9.2, 1100]],
  // 東邊的大支稜
  [[10.1, 1.55, 2730], [10.4, 2.8, 2440], [10.1, 4.0, 2260], [10.35, 5.1, 2050], [9.95, 6.2, 1740], [9.7, 7.3, 1430], [9.6, 9.2, 1160]],
  [[1.9, 2.25, 2560], [1.7, 3.6, 2280], [1.9, 4.9, 2000], [1.5, 6.3, 1690], [1.7, 7.7, 1420], [1.6, 9.2, 1250]],
  [[13.4, 1.6, 2380], [13.2, 3.2, 2200], [13.5, 4.8, 1990], [13.1, 6.4, 1690], [13.2, 9.2, 1310]],
  // 北面
  [[4.9, 1.05, 2900], [5.2, 0.2, 2560], [5.0, -1.2, 2150]],
  [[8.5, 1.1, 2560], [8.7, 0.1, 2310], [8.4, -1.2, 2000]],
  [[1.9, 2.25, 2560], [1.6, 0.9, 2300], [1.9, -1.2, 1900]],
  [[11.6, 1.25, 2500], [11.9, 0.1, 2260], [11.7, -1.2, 1950]],
];
const VALLEYS: Line[] = [
  // 未讀溪：一格山屋下面那條
  [[5.35, 2.35, 2290], [5.35, 3.1, 2080], [5.5, 4.1, 1840], [5.85, 5.1, 1590], [6.6, 6.0, 1370], [7.6, 6.75, 1190], [8.55, 7.2, 1095], [8.75, 8.0, 1030], [8.8, 9.2, 950]],
  // 已讀溪
  [[8.55, 2.2, 2210], [8.45, 3.3, 1920], [8.6, 4.4, 1660], [8.95, 5.5, 1420], [9.05, 6.5, 1220], [8.7, 7.1, 1100]],
  [[2.6, 3.1, 2180], [2.8, 4.4, 1850], [3.3, 5.7, 1540], [3.7, 7.0, 1290], [3.8, 9.2, 1050]],
  [[11.9, 2.7, 2130], [11.8, 4.2, 1800], [11.6, 5.8, 1480], [11.4, 7.4, 1210], [11.3, 9.2, 1020]],
  [[0.2, 3.9, 2060], [0.2, 5.5, 1700], [0.1, 7.2, 1380], [0.0, 9.2, 1150]],
  [[3.6, 0.9, 2270], [3.5, -0.1, 1880], [3.4, -1.2, 1560]],
  [[7.0, 0.7, 2230], [6.8, -0.2, 1850], [6.7, -1.2, 1530]],
  [[10.2, 0.6, 2210], [10.1, -0.3, 1830], [10.0, -1.2, 1530]],
  [[13.4, 0.5, 2050], [13.3, -1.2, 1560]],
];

export interface Relief {
  nx: number;
  ny: number;
  /** 每格公里 */
  step: number;
  /** 左上角的座標（含 PAD，所以是負的） */
  x0: number;
  y0: number;
  h: Float64Array;
  /** 上游集水面積，平方公里 */
  area: Float64Array;
  /** 每格往哪一格流 */
  down: Int32Array;
}

function nearest(lines: Line[], x: number, y: number) {
  let best = Infinity;
  let h = 0;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [ax, ay, ah] = line[i - 1];
      const [bx, by, bh] = line[i];
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      const d = Math.hypot(x - ax - dx * t, y - ay - dy * t);
      if (d < best) [best, h] = [d, ah + (bh - ah) * t];
    }
  }
  return { d: best, h };
}

/** 平滑的格點雜訊，-1～1 */
function makeNoise(seed: number) {
  const rng = createRng(seed);
  const N = 256;
  const table = Float64Array.from({ length: N * N }, () => rng.next() * 2 - 1);
  const at = (i: number, j: number) => table[(j & 255) * N + (i & 255)];
  const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x: number, y: number) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = smooth(x - i);
    const v = smooth(y - j);
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
    const low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
    return top + (low - top) * v;
  };
}

export function growMountain({ step = 0.04, rounds = 260, seed = 923 } = {}): Relief {
  const nx = Math.round((WIDTH_KM + PAD * 2) / step) + 1;
  const ny = Math.round((HEIGHT_KM + PAD * 2) / step) + 1;
  const n = nx * ny;
  const noise = makeNoise(seed);
  const target = new Float64Array(n);

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = i * step - PAD;
      const y = j * step - PAD;
      // 骨架是直線段，先把座標揉一揉，稜線才會彎
      const wx = x + 0.34 * noise(x * 0.95 + 7, y * 0.95) + 0.13 * noise(x * 2.4, y * 2.4 + 40);
      const wy = y + 0.34 * noise(x * 0.95, y * 0.95 + 90) + 0.13 * noise(x * 2.4 + 60, y * 2.4);
      const r = nearest(RIDGES, wx, wy);
      const v = nearest(VALLEYS, wx, wy);
      const t = v.d / (v.d + r.d + 1e-9);
      let h = v.h + (r.h - v.h) * Math.pow(t, 1.08);
      // 支稜支谷：越靠近山腰越明顯，稜頂和谷底保持骨架給的高度
      const mid = 4 * t * (1 - t);
      h += mid * (70 * noise(wx * 2.3 + 11, wy * 2.3) + 45 * noise(wx * 4.7, wy * 4.7 + 23) + 30 * noise(wx * 9.5 + 5, wy * 9.5));
      target[j * nx + i] = h;
    }
  }

  const h = Float64Array.from(target);
  const goal = blur(target, nx, ny, BROAD);
  const lift = new Float64Array(n);
  const area = new Float64Array(n);
  const down = new Int32Array(n);
  const order = new Int32Array(n);
  const edge = (k: number) => {
    const i = k % nx;
    const j = (k / nx) | 0;
    return i === 0 || j === 0 || i === nx - 1 || j === ny - 1;
  };
  const cell = step * 1000;
  const rng = createRng(seed + 1);
  const wobble = Float32Array.from({ length: n * 8 }, () => rng.range(0.62, 1.38));
  /** 岩石有硬有軟，崩塌的角度才不會整座山都一樣 */
  const repose = Float64Array.from({ length: n }, (_, k) => 0.94 + 0.2 * noise((k % nx) * 0.13, ((k / nx) | 0) * 0.13 + 77));
  const around = [-1, 1, -nx, nx, -nx - 1, -nx + 1, nx - 1, nx + 1];
  const far = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2].map((d) => d * cell);

  for (let round = 0; round < rounds; round++) {
    route(h, down, order, nx, ny, edge, around, wobble);
    area.fill(step * step);
    for (let q = n - 1; q > 0; q--) if (down[order[q]] !== order[q]) area[down[order[q]]] += area[order[q]];

    // 上升：山沖矮了就整片抬回來。比的是附近的平均高度，所以小支谷可以自己一直往下切
    if (round % 6 === 0) {
      const now = blur(h, nx, ny, BROAD);
      for (let k = 0; k < n; k++) lift[k] = (goal[k] - now[k]) * 0.11;
    }
    for (let q = 0; q < n; q++) {
      const k = order[q];
      if (down[k] === k) continue;
      const to = down[k];
      const d = Math.abs(k - to) === 1 || Math.abs(k - to) === nx ? cell : cell * Math.SQRT2;
      const f = (6.5 * Math.pow(area[k], 0.5)) / d;
      h[k] = Math.max(h[to] + 0.05, (h[k] + lift[k] + f * h[to]) / (1 + f));
    }

    // 邊坡：太陡就崩（安息角約 43 度），其餘輕輕抹開
    const before = Float64Array.from(h);
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        let flux = 0;
        for (let a = 0; a < 8; a++) {
          const dh = before[k + around[a]] - before[k];
          const slope = Math.abs(dh) / far[a];
          flux += dh * (slope > repose[k] ? 0.08 : 0.0035);
        }
        h[k] += flux;
      }
    }
  }
  route(h, down, order, nx, ny, edge, around, wobble);
  area.fill(step * step);
  for (let q = n - 1; q > 0; q--) if (down[order[q]] !== order[q]) area[down[order[q]]] += area[order[q]];
  return { nx, ny, step, x0: -PAD, y0: -PAD, h, area, down };
}

/** 方框模糊兩次，r 是格數 */
function blur(src: Float64Array, nx: number, ny: number, r: number) {
  let a = Float64Array.from(src);
  for (let pass = 0; pass < 2; pass++) {
    for (const [count, length, along, across] of [[ny, nx, 1, nx], [nx, ny, nx, 1]]) {
      const b = new Float64Array(a.length);
      for (let c = 0; c < count; c++) {
        const at = (i: number) => a[c * across + Math.min(length - 1, Math.max(0, i)) * along];
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += at(i);
        for (let i = 0; i < length; i++) {
          b[c * across + i * along] = sum / (r * 2 + 1);
          sum += at(i + r + 1) - at(i - r);
        }
      }
      a = b;
    }
  }
  return a;
}

/** 從邊界往內淹（Priority-Flood），順便得到每一格往哪流和由低到高的處理順序；窪地會被填平 */
function route(h: Float64Array, down: Int32Array, order: Int32Array, nx: number, ny: number, edge: (k: number) => boolean, around: number[], wobble: Float32Array) {
  const n = nx * ny;
  const seen = new Uint8Array(n);
  const heap: number[] = [];
  const push = (k: number) => {
    let c = heap.push(k) - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (h[heap[p]] <= h[heap[c]]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let p = 0;
      for (;;) {
        let c = p * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && h[heap[c + 1]] < h[heap[c]]) c++;
        if (h[heap[p]] <= h[heap[c]]) break;
        [heap[p], heap[c]] = [heap[c], heap[p]];
        p = c;
      }
    }
    return top;
  };
  for (let k = 0; k < n; k++) {
    if (!edge(k)) continue;
    seen[k] = 1;
    down[k] = k;
    push(k);
  }
  let q = 0;
  while (heap.length) {
    const k = pop();
    order[q++] = k;
    if (!edge(k)) {
      // 在已經處理過（比較低）的鄰居裡挑最陡的
      let best = -Infinity;
      for (let a = 0; a < 8; a++) {
        const to = k + around[a];
        if (seen[to] !== 2) continue;
        // 水只能往八個方向流，不加一點亂數的話溪會變成一條條筆直的線
        const s = ((h[k] - h[to]) / (a < 4 ? 1 : Math.SQRT2)) * wobble[k * 8 + a];
        if (s > best) [best, down[k]] = [s, to];
      }
    }
    seen[k] = 2;
    const i = k % nx;
    const j = (k / nx) | 0;
    for (let a = 0; a < 8; a++) {
      const to = k + around[a];
      const ti = to % nx;
      if (to < 0 || to >= n || Math.abs(ti - i) > 1 || j < 0 || seen[to]) continue;
      seen[to] = 1;
      if (h[to] <= h[k]) h[to] = h[k] + 0.02;
      push(to);
    }
  }
}
