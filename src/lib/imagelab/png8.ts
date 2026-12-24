/**
 * 真的會變小的 PNG。瀏覽器存 PNG 一律是無損全彩，沒有「品質」可以調；
 * 這裡把顏色減到 n 種（中位切割＋k-means＋抖色）再存成索引色 PNG，截圖、圖示、插畫常常可以少掉七成。
 */
import { crc32 } from './zip';

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

/** 5+5+5 位元的顏色加 3 位元的透明度 */
const keyOf = (r: number, g: number, b: number, a: number) => ((r >> 3) << 13) | ((g >> 3) << 8) | ((b >> 3) << 3) | (a >> 5);
const KEYS = 1 << 18;

/** 顏色本來就不超過 max 種的話，直接列出來（這樣存是無損的） */
export function exactPalette({ data }: Pixels, max = 256): Uint32Array | null {
  const px = new Uint32Array(data.buffer, data.byteOffset, data.length >> 2);
  const seen = new Set<number>();
  let last = -1;
  for (let i = 0; i < px.length; i++) {
    if (px[i] === last) continue;
    last = px[i];
    seen.add(last);
    if (seen.size > max) return null;
  }
  return Uint32Array.from(seen);
}

/** 顏色直方圖只要數一次，之後要幾色都從這裡切 */
export interface Census { count: Float64Array; sum: Float64Array; keys: number[] }
export function census({ data }: Pixels): Census {
  const count = new Float64Array(KEYS);
  const sum = new Float64Array(KEYS * 4);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    // 全透明的像素不管底下藏什麼顏色都看不見，全部當成同一種
    const k = a ? keyOf(data[i], data[i + 1], data[i + 2], a) : 0;
    count[k]++;
    if (!a) continue;
    sum[k * 4] += data[i];
    sum[k * 4 + 1] += data[i + 1];
    sum[k * 4 + 2] += data[i + 2];
    sum[k * 4 + 3] += a;
  }
  const keys: number[] = [];
  for (let k = 0; k < KEYS; k++) if (count[k]) keys.push(k);
  return { count, sum, keys };
}

/** 眼睛對綠色最敏感、藍色最鈍；透明度錯了最明顯 */
const WEIGHT = [2, 4, 1, 4];

export function palette({ count, sum, keys }: Census, n: number): Uint8ClampedArray {
  const color = (k: number, c: number) => sum[k * 4 + c] / count[k];
  interface Box { keys: number[]; axis: number; spread: number }
  const box = (ks: number[]): Box => {
    let axis = 0, spread = 0;
    for (let c = 0; c < 4; c++) {
      let w = 0, m = 0, v = 0;
      for (const k of ks) { w += count[k]; m += sum[k * 4 + c]; }
      m /= w;
      for (const k of ks) v += count[k] * (color(k, c) - m) ** 2;
      v *= WEIGHT[c];
      if (v > spread) { spread = v; axis = c; }
    }
    return { keys: ks, axis, spread };
  };
  // 每次把「內部差最多」的那一盒，從最散的那個方向剖成兩半
  const boxes = [box(keys)];
  while (boxes.length < n) {
    let worst = -1;
    boxes.forEach((b, i) => { if (b.keys.length > 1 && b.spread > (boxes[worst]?.spread ?? 0)) worst = i; });
    if (worst < 0) break;
    const { keys: ks, axis } = boxes[worst];
    ks.sort((p, q) => color(p, axis) - color(q, axis));
    const half = ks.reduce((s, k) => s + count[k], 0) / 2;
    let cut = 0, seen = 0;
    while (cut < ks.length - 1 && seen < half) seen += count[ks[cut++]];
    cut = Math.max(cut, 1);
    boxes.splice(worst, 1, box(ks.slice(0, cut)), box(ks.slice(cut)));
  }
  const out = new Float64Array(boxes.length * 4);
  const settle = (group: (k: number) => number) => {
    const w = new Float64Array(boxes.length);
    const s = new Float64Array(boxes.length * 4);
    for (const k of keys) {
      const g = group(k);
      w[g] += count[k];
      for (let c = 0; c < 4; c++) s[g * 4 + c] += sum[k * 4 + c];
    }
    for (let i = 0; i < out.length; i++) if (w[i >> 2]) out[i] = s[i] / w[i >> 2];
  };
  const home = new Map<number, number>();
  boxes.forEach((b, i) => b.keys.forEach((k) => home.set(k, i)));
  settle((k) => home.get(k)!);
  // 切完再讓每個顏色去找最近的，算兩輪就穩了
  for (let round = 0; round < 2; round++) settle((k) => nearest(out, color(k, 0), color(k, 1), color(k, 2), color(k, 3)));
  return Uint8ClampedArray.from(out, Math.round);
}

function nearest(pal: ArrayLike<number>, r: number, g: number, b: number, a: number): number {
  let best = 0, min = Infinity;
  for (let i = 0; i < pal.length; i += 4) {
    const d = WEIGHT[0] * (pal[i] - r) ** 2 + WEIGHT[1] * (pal[i + 1] - g) ** 2 + WEIGHT[2] * (pal[i + 2] - b) ** 2 + WEIGHT[3] * (pal[i + 3] - a) ** 2;
    if (d < min) { min = d; best = i; }
  }
  return best >> 2;
}

/** 每個像素換成調色盤裡最近的顏色，差掉的攤給旁邊的像素（Floyd–Steinberg） */
export function remap({ data, width, height }: Pixels, pal: Uint8ClampedArray): Uint8Array {
  const index = new Uint8Array(width * height);
  const cache = new Int16Array(KEYS).fill(-1);
  let row = new Float32Array((width + 2) * 4);
  let next = new Float32Array((width + 2) * 4);
  const v = [0, 0, 0, 0];
  for (let y = 0, i = 0, o = 0; y < height; y++) {
    for (let x = 1; x <= width; x++, i += 4, o++) {
      if (!data[i + 3]) {
        index[o] = cache[0] < 0 ? (cache[0] = nearest(pal, 0, 0, 0, 0)) : cache[0];
        continue;
      }
      for (let c = 0; c < 4; c++) v[c] = Math.min(255, Math.max(0, data[i + c] + row[x * 4 + c]));
      const k = keyOf(v[0], v[1], v[2], v[3]);
      const p = cache[k] < 0 ? (cache[k] = nearest(pal, v[0], v[1], v[2], v[3])) : cache[k];
      index[o] = p;
      for (let c = 0; c < 4; c++) {
        const e = v[c] - pal[p * 4 + c];
        // 差一點點就別攤了，不然純色的地方會長出雜點，檔案反而變大
        if (e > -3 && e < 3) continue;
        row[(x + 1) * 4 + c] += e * 0.4;
        next[(x - 1) * 4 + c] += e * 0.17;
        next[x * 4 + c] += e * 0.28;
        next[(x + 1) * 4 + c] += e * 0.05;
      }
    }
    [row, next] = [next, row];
    next.fill(0);
  }
  return index;
}

const be32 = (n: number) => new Uint8Array([n >>> 24, n >>> 16, n >>> 8, n]);

/** 索引色 PNG。16 色以下一個位元組塞得下好幾個像素 */
export async function encodeIndexed(index: Uint8Array, width: number, height: number, pal: Uint8ClampedArray): Promise<Blob> {
  const n = pal.length / 4;
  const depth = n <= 2 ? 1 : n <= 4 ? 2 : n <= 16 ? 4 : 8;
  const line = Math.ceil((width * depth) / 8) + 1;
  const raw = new Uint8Array(line * height);
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++) raw[y * line + 1 + ((x * depth) >> 3)] |= index[i] << (8 - depth - ((x * depth) & 7));

  const packed = new Uint8Array(await new Response(new Response(raw).body!.pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const rgb = new Uint8Array(n * 3);
  const alpha = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    rgb.set(pal.subarray(i * 4, i * 4 + 3), i * 3);
    alpha[i] = pal[i * 4 + 3];
  }
  const parts: Uint8Array<ArrayBuffer>[] = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10])];
  const chunk = (type: string, body: Uint8Array) => {
    const data = new Uint8Array(4 + body.length);
    for (let i = 0; i < 4; i++) data[i] = type.charCodeAt(i);
    data.set(body, 4);
    parts.push(be32(body.length), data, be32(crc32(data)));
  };
  chunk('IHDR', new Uint8Array([...be32(width), ...be32(height), depth, 3, 0, 0, 0]));
  chunk('PLTE', rgb);
  if (alpha.some((a) => a < 255)) chunk('tRNS', alpha);
  chunk('IDAT', packed);
  chunk('IEND', new Uint8Array());
  return new Blob(parts, { type: 'image/png' });
}

/** 夾子的鬆緊 1～99 換成幾種顏色：2～256，照比例走 */
export const colorsAt = (q: number) => Math.round(2 * 128 ** ((Math.min(Math.max(q, 1), 99) - 1) / 98));

export async function encodePng8(px: Pixels, colors: number, counted = census(px)): Promise<Blob> {
  const exact = exactPalette(px, colors);
  if (exact) {
    const pal = new Uint8ClampedArray(exact.buffer, 0, exact.length * 4);
    const at = new Map<number, number>();
    exact.forEach((c, i) => at.set(c, i));
    const src = new Uint32Array(px.data.buffer, px.data.byteOffset, px.data.length >> 2);
    return encodeIndexed(Uint8Array.from(src, (c) => at.get(c)!), px.width, px.height, pal);
  }
  const pal = palette(counted, colors);
  return encodeIndexed(remap(px, pal), px.width, px.height, pal);
}
