// @vitest-environment node
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeTiff, stand } from './tiff';

/** 組一份最小的 TIFF。值一律寫成 32 位元整數，塊放在標籤後面 */
function tiff(tags: Record<number, number[]>, chunks: Uint8Array[], little = true): ArrayBuffer {
  const all: Record<number, number[]> = { ...tags, 279: chunks.map((c) => c.length), 273: chunks.map(() => 0) };
  const keys = Object.keys(all).map(Number).sort((a, b) => a - b);
  const table = 8 + 2 + keys.length * 12 + 4;
  const longs = keys.reduce((n, k) => n + (all[k].length > 1 ? all[k].length * 4 : 0), 0);
  let at = table + longs;
  all[273] = chunks.map((c) => (at += c.length) - c.length);
  const out = new Uint8Array(at);
  const v = new DataView(out.buffer);
  out.set(little ? [0x49, 0x49] : [0x4d, 0x4d]);
  v.setUint16(2, 42, little);
  v.setUint32(4, 8, little);
  v.setUint16(8, keys.length, little);
  let far = table;
  keys.forEach((k, i) => {
    const e = 10 + i * 12;
    v.setUint16(e, k, little);
    v.setUint16(e + 2, 4, little);
    v.setUint32(e + 4, all[k].length, little);
    if (all[k].length === 1) return v.setUint32(e + 8, all[k][0], little);
    v.setUint32(e + 8, far, little);
    for (const n of all[k]) { v.setUint32(far, n, little); far += 4; }
  });
  chunks.forEach((c, i) => out.set(c, all[273][i]));
  return out.buffer;
}

const W = 20, H = 6;
const color = (x: number, y: number, c: number) => (x * 11 + y * 31 + c * 70) & 255;
const rgb = Uint8Array.from({ length: W * H * 3 }, (_, i) => color(Math.floor(i / 3) % W, Math.floor(i / 3 / W), i % 3));
const base = { 256: [W], 257: [H], 258: [8, 8, 8], 259: [1], 262: [2], 277: [3], 278: [H] };
const right = [...rgb].flatMap((v, i) => (i % 3 === 2 ? [v, 255] : [v]));
const same = (buffer: ArrayBuffer, want = right) => {
  const page = decodeTiff(buffer)!;
  expect([page.w, page.h]).toEqual([W, H]);
  expect([...page.data]).toEqual(want);
};
/** 橫向差分：每個值改記和左邊那一點差多少 */
const delta = (px: Uint8Array, w: number, n: number) => px.map((v, i) => (i % (w * n) < n ? v : v - px[i - n]));

describe('打開 TIFF', () => {
  it('不壓的', () => same(tiff(base, [rgb])));
  it('ZIP 壓的，新舊兩個編號、有沒有差分都要會', () => {
    same(tiff({ ...base, 259: [8] }, [deflateSync(rgb)]));
    same(tiff({ ...base, 259: [32946], 317: [2] }, [deflateSync(delta(rgb, W, 3))]));
  });
  it('「一條幾列」寫成 42 億也不會卡死', () => same(tiff({ ...base, 259: [8], 317: [2], 278: [0xffffffff] }, [deflateSync(delta(rgb, W, 3))])));
  it('三個顏色分開存的', () => same(tiff({ ...base, 284: [2] }, [0, 1, 2].map((c) => rgb.filter((_, i) => i % 3 === c)))));
  it('切成磚、加了差分的', () => {
    const tiles = [0, 16].map((left) => {
      const t = new Uint8Array(16 * 16 * 3);
      for (let y = 0; y < H; y++) for (let x = left; x < Math.min(W, left + 16); x++) for (let c = 0; c < 3; c++) t[(y * 16 + x - left) * 3 + c] = color(x, y, c);
      return deflateSync(delta(t, 16, 3));
    });
    const { 278: _, ...tags } = base;
    same(tiff({ ...tags, 259: [8], 317: [2], 322: [16], 323: [16] }, tiles));
  });
  it('16 位元，大端序和小端序', () => {
    for (const little of [true, false]) {
      const deep = new Uint8Array(rgb.length * 2);
      rgb.forEach((v, i) => { deep[i * 2 + (little ? 1 : 0)] = v; deep[i * 2 + (little ? 0 : 1)] = 99; });
      same(tiff({ ...base, 258: [16, 16, 16], 259: [8] }, [deflateSync(deep)], little));
    }
  });
  it('第四個顏色沒說是透明度，就不是透明度', () => {
    const four = Uint8Array.from({ length: W * H * 4 }, (_, i) => (i % 4 === 3 ? 0 : rgb[(i >> 2) * 3 + (i % 4)]));
    const tags = { ...base, 258: [8, 8, 8, 8], 277: [4] };
    same(tiff(tags, [four]));
    same(tiff({ ...tags, 338: [0] }, [four]));
    expect(decodeTiff(tiff({ ...tags, 338: [2] }, [four]))!.data[3]).toBe(0);
  });
  it('附在前面的縮圖不算', () => {
    const page = decodeTiff(tiff({ ...base, 254: [1] }, [rgb]))!;
    expect(page.pages).toBe(1); // 只有縮圖的話就用它
  });

  it('JPEG 存成 RGB 的，紅還是紅、藍還是藍', () => {
    // Pillow 存的 16×16，左紅右藍。UTIF 會當成 YCbCr 換算，變成螢光綠
    const file = 'SUkqAEoAAAD/2P/AABEIABAAEANSEQBHEQBCEQD/2gAMA1IARwBCAAA/AP0Qr4Ur836/nPrtq/oVr+jCuJr+eqv5z67av6Fa/9kLAAABAwABAAAAEAAAAAEBAwABAAAAEAAAAAIBAwADAAAA1AAAAAMBAwABAAAABwAAAAYBAwABAAAAAgAAABEBBAABAAAACAAAABUBAwABAAAAAwAAABYBAwABAAAAEAAAABcBBAABAAAAQgAAABwBAwABAAAAAQAAAFsBBwAhAQAA2gAAAAAAAAAIAAgACAD/2P/bAEMAAwICAgICAwICAgMDAwMEBgQEBAQECAYGBQYJCAoKCQgJCQoMDwwKCw4LCQkNEQ0ODxAQERAKDBITEhATDxAQEP/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/Z';
    const { data } = decodeTiff(Uint8Array.from(atob(file), (c) => c.charCodeAt(0)).buffer)!;
    const near = (at: number, want: number[]) => want.forEach((v, c) => expect(Math.abs(data[at * 4 + c] - v), `第 ${at} 點`).toBeLessThan(12));
    near(8 * 16 + 2, [230, 40, 20]);
    near(8 * 16 + 13, [20, 60, 220]);
  });

  it('沒把握的就說不會，不給壞圖', () => {
    const odd: Record<number, number[]>[] = [{ 259: [50000] }, { 339: [3, 3, 3] }, { 262: [8] }, { 262: [6] }, { 258: [12, 12, 12] }];
    for (const tags of odd) expect(() => decodeTiff(tiff({ ...base, ...tags }, [rgb])), JSON.stringify(tags)).toThrow(/壓縮|顏色|YCbCr/);
    expect(() => decodeTiff(tiff({ ...base, 259: [8] }, [deflateSync(rgb.subarray(0, 100))]))).toThrow('解不完');
  });
});

describe('TIFF 的方向', () => {
  // 2×3 的圖，每個像素編號；答案照 TIFF 規格的定義列出來（第一列、第一欄在哪一邊）
  const rgba = (list: number[]) => new Uint8ClampedArray(new Uint32Array(list).buffer);
  const flat = { data: rgba([1, 2, 3, 4, 5, 6]), w: 2, h: 3 };
  const answers: Record<number, [number, number[]]> = {
    1: [2, [1, 2, 3, 4, 5, 6]],
    2: [2, [2, 1, 4, 3, 6, 5]],
    3: [2, [6, 5, 4, 3, 2, 1]],
    4: [2, [5, 6, 3, 4, 1, 2]],
    5: [3, [1, 3, 5, 2, 4, 6]],
    6: [3, [5, 3, 1, 6, 4, 2]],
    7: [3, [6, 4, 2, 5, 3, 1]],
    8: [3, [2, 4, 6, 1, 3, 5]],
  };
  it('八種都轉得正', () => {
    for (const [o, [w, list]] of Object.entries(answers)) {
      const out = stand(flat, +o);
      expect([out.w, [...new Uint32Array(out.data.buffer)]]).toEqual([w, list]);
    }
  });
});
