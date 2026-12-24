/**
 * 標出五官在哪：臉的外框（下巴尖在裡面）、眼睛、嘴唇。
 *
 * 模型是 Google MediaPipe 的 FaceMesh（Apache-2.0）。原本 468 個點、1.2 MB，這裡只留用得到的 53 個點，
 * 權重壓成 int8，剩 260 KB（facemesh.bin，做法在 README）。結構很固定，自己算大約 50 毫秒，
 * 不必為了一個下巴多載一套好幾 MB 的執行環境。
 */
import type { Point } from './fit';
import type { Pixels } from './head';

/** 模型看的是 192×192 的彩色圖 */
export const SIDE = 192;

/** facemesh.bin 裡依序是 FaceMesh 的這幾個點 */
const KEEP = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
  13, 14, 78, 308, 33, 133, 263, 362, 159, 145, 386, 374, 1, 17, 0, 61, 291,
];

export interface Marks {
  /** 用 FaceMesh 的編號拿點，座標是送進來那張圖的像素 */
  at: (id: number) => Point;
  /** 像不像臉，0–1 */
  score: number;
}

/** 要看哪一塊：中心、邊長、轉幾度 */
export interface Region extends Point {
  size: number;
  tilt: number;
}

export function createMesh(bytes: ArrayBuffer) {
  let p = 0;
  const floats = (n: number) => new Float32Array(bytes, (p += n * 4) - n * 4, n);
  /** 每個輸出各有一個比例，後面接 int8 */
  const weights = (out: number, each: number) => {
    const scale = floats(out);
    const raw = new Int8Array(bytes, p, out * each);
    p += Math.ceil((out * each) / 4) * 4;
    return Float32Array.from(raw, (v, i) => v * scale[(i / each) | 0]);
  };
  const dense = (from: number, to: number, area = 1) => ({ from, to, k: weights(to, from * area), b: floats(to) });
  const block = (from: number, to: number, stride: number) => ({ from, to, stride, soft: weights(from, 9), shift: floats(from), mix: dense(from, to), leak: floats(to) });
  const branch = (out: number, deep: number) => ({ blocks: [block(128, 128, 2), ...Array.from({ length: deep }, () => block(128, 128, 1))], squeeze: dense(128, 32), leak: floats(32), last: block(32, 32, 1), end: dense(32, out, 9) });

  const first = dense(3, 16, 9);
  const firstLeak = floats(16);
  const trunk = [[16, 16, 1], [16, 16, 1], [16, 32, 2], [32, 32, 1], [32, 32, 1], [32, 64, 2], [64, 64, 1], [64, 64, 1], [64, 128, 2], [128, 128, 1], [128, 128, 1], [128, 128, 2], [128, 128, 1], [128, 128, 1]].map(([a, b, s]) => block(a, b, s));
  const sure = branch(1, 0);
  const where = branch(KEEP.length * 2, 2);
  if (p !== bytes.byteLength) throw new Error('facemesh.bin 的大小對不上');

  type Dense = typeof first;
  type Block = (typeof trunk)[number];

  function leaky(x: Float32Array, leak: Float32Array): Float32Array {
    const n = leak.length;
    for (let i = 0; i < x.length; i++) if (x[i] < 0) x[i] *= leak[i % n];
    return x;
  }
  /** 每個像素各自把 from 個值混成 to 個 */
  function mix(x: Float32Array, { from, to, k, b }: Dense): Float32Array {
    const cells = x.length / from;
    const out = new Float32Array(cells * to);
    for (let c = 0; c < cells; c++) {
      const at = c * from;
      for (let o = 0; o < to; o++) {
        const w = o * from;
        let sum = b[o];
        for (let i = 0; i < from; i += 4) sum += x[at + i] * k[w + i] + x[at + i + 1] * k[w + i + 1] + x[at + i + 2] * k[w + i + 2] + x[at + i + 3] * k[w + i + 3];
        out[c * to + o] = sum;
      }
    }
    return out;
  }
  function run(x: Float32Array, { from, to, stride, soft, shift, mix: blend, leak }: Block): Float32Array {
    const side = Math.sqrt(x.length / from);
    const small = side / stride;
    // 縮小一半時，補的那一排在右邊和下面
    const lead = stride === 1 ? 1 : 0;
    const near = new Float32Array(small * small * from);
    for (let y = 0; y < small; y++)
      for (let u = 0; u < small; u++) {
        const at = (y * small + u) * from;
        for (let c = 0; c < from; c++) near[at + c] = shift[c];
        for (let j = 0; j < 3; j++) {
          const yy = y * stride + j - lead;
          if (yy < 0 || yy >= side) continue;
          for (let i = 0; i < 3; i++) {
            const xx = u * stride + i - lead;
            if (xx < 0 || xx >= side) continue;
            const src = (yy * side + xx) * from;
            for (let c = 0, w = j * 3 + i; c < from; c++, w += 9) near[at + c] += x[src + c] * soft[w];
          }
        }
      }
    const out = mix(near, blend);
    for (let y = 0; y < small; y++)
      for (let u = 0; u < small; u++)
        for (let c = 0; c < from; c++) {
          const src = (y * side + u) * stride * from + c;
          out[(y * small + u) * to + c] += stride === 1 ? x[src] : Math.max(x[src], x[src + from], x[src + side * from], x[src + (side + 1) * from]);
        }
    return leaky(out, leak);
  }
  function start(x: Float32Array): Float32Array {
    const half = SIDE / 2;
    const { k, b } = first;
    const out = new Float32Array(half * half * 16);
    for (let y = 0; y < half; y++)
      for (let u = 0; u < half; u++)
        for (let o = 0; o < 16; o++) {
          let sum = b[o];
          for (let j = 0; j < 3 && y * 2 + j < SIDE; j++)
            for (let i = 0; i < 3 && u * 2 + i < SIDE; i++) {
              const src = ((y * 2 + j) * SIDE + u * 2 + i) * 3;
              const w = (o * 9 + j * 3 + i) * 3;
              sum += x[src] * k[w] + x[src + 1] * k[w + 1] + x[src + 2] * k[w + 2];
            }
          out[(y * half + u) * 16 + o] = sum;
        }
    return leaky(out, firstLeak);
  }
  function finish(x: Float32Array, b: ReturnType<typeof branch>): Float32Array {
    for (const each of b.blocks) x = run(x, each);
    x = run(leaky(mix(x, b.squeeze), b.leak), b.last);
    const { to, k, b: bias } = b.end;
    return Float32Array.from({ length: to }, (_, o) => x.reduce((sum, v, i) => sum + v * k[o * x.length + i], bias[o]));
  }

  /** rgb：SIDE×SIDE×3，0–1。xy 依 KEEP 的順序，單位是這張小圖的像素 */
  function read(rgb: Float32Array): { xy: Float32Array; score: number } {
    let x = start(rgb);
    for (const b of trunk) x = run(x, b);
    return { xy: finish(x, where), score: 1 / (1 + Math.exp(-finish(x, sure)[0])) };
  }

  function look(image: Pixels, r: Region): Marks {
    const { xy, score } = read(cut(image, r));
    const [cos, sin] = [Math.cos(r.tilt), Math.sin(r.tilt)];
    return {
      score,
      at(id) {
        const i = KEEP.indexOf(id) * 2;
        const [u, v] = [(xy[i] / SIDE - 0.5) * r.size, (xy[i + 1] / SIDE - 0.5) * r.size];
        return { x: r.x + u * cos - v * sin, y: r.y + u * sin + v * cos };
      },
    };
  }

  /** 先看個大概，再照看到的臉把框擺正、擺準。一點都不像臉就不必再看 */
  function find(image: Pixels, from: Region, times = 3): Marks {
    let marks = look(image, from);
    for (let n = 1; n < times && marks.score > 0.01; n++) marks = look(image, around(marks));
    return marks;
  }
  /** 不知道臉在哪：大頭照的臉就在正中間附近，幾個大小各試一次 */
  function hunt(image: Pixels): Marks | null {
    const short = Math.min(image.width, image.height);
    for (const k of [0.95, 0.65, 0.4])
      for (const y of [0.45, 0.35]) {
        const marks = find(image, { x: image.width / 2, y: image.height * y, size: short * k, tilt: 0 }, 4);
        if (isFace(marks)) return marks;
      }
    return null;
  }
  return { read, find, hunt };
}
/** 真的臉分數幾乎都是滿的；順序也要對：眼睛在上、嘴巴在中、下巴在下 */
export function isFace(marks: Marks): boolean {
  const tilt = eyeTilt(marks);
  const y = (id: number) => marks.at(id).y * Math.cos(tilt) - marks.at(id).x * Math.sin(tilt);
  return marks.score > 0.9 && Math.abs(tilt) < 0.8 && y(159) < y(1) && y(1) < y(13) && y(17) < y(152);
}
export type Mesh = ReturnType<typeof createMesh>;

export const eyeTilt = ({ at }: Marks): number => Math.atan2(at(263).y + at(362).y - at(33).y - at(133).y, at(263).x + at(362).x - at(33).x - at(133).x);

/** 模型是看著「臉佔三分之二、眼睛是平的」這種圖學的 */
function around(marks: Marks): Region {
  const tilt = eyeTilt(marks);
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  const all = KEEP.slice(0, 36).map(marks.at);
  const u = all.map((q) => q.x * cos + q.y * sin);
  const v = all.map((q) => q.y * cos - q.x * sin);
  const [l, r, t, b] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)];
  const [cu, cv] = [(l + r) / 2, (t + b) / 2];
  return { x: cu * cos - cv * sin, y: cu * sin + cv * cos, size: Math.max(r - l, b - t) * 1.5, tilt };
}

/** 把那一塊轉正縮成 SIDE×SIDE。縮得多就多取幾點平均；超出照片的地方留黑 */
function cut({ data, width: w, height: h }: Pixels, r: Region): Float32Array {
  const out = new Float32Array(SIDE * SIDE * 3);
  const step = r.size / SIDE;
  const n = Math.min(6, Math.max(1, Math.round(step)));
  const [cos, sin] = [Math.cos(r.tilt) * step, Math.sin(r.tilt) * step];
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const o = (y * SIDE + x) * 3;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const u = x + (i + 0.5) / n - SIDE / 2;
          const v = y + (j + 0.5) / n - SIDE / 2;
          const sx = r.x + u * cos - v * sin - 0.5;
          const sy = r.y + u * sin + v * cos - 0.5;
          const [x0, y0] = [Math.floor(sx), Math.floor(sy)];
          if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) continue;
          const [fx, fy] = [sx - x0, sy - y0];
          const at = (y0 * w + x0) * 4;
          for (let c = 0; c < 3; c++) out[o + c] += (data[at + c] * (1 - fx) + data[at + 4 + c] * fx) * (1 - fy) + (data[at + w * 4 + c] * (1 - fx) + data[at + w * 4 + 4 + c] * fx) * fy;
        }
      for (let c = 0; c < 3; c++) out[o + c] /= n * n * 255;
    }
  return out;
}
