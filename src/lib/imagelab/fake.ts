/** 測試用。node 沒有 canvas 也沒有影像編碼器，這裡放夠 core.ts 用的假貨，還有一個不靠自家程式的 PNG 解碼器 */
import { inflateSync } from 'node:zlib';
import { crc32 } from './zip';
import type { Pixels } from './png8';

/** 自己解一次索引色 PNG，不靠寫它的那份程式 */
export async function decodePng(blob: Blob): Promise<Pixels> {
  const b = new Uint8Array(await blob.arrayBuffer());
  const v = new DataView(b.buffer);
  const chunks: Record<string, Uint8Array> = {};
  for (let at = 8; at < b.length; ) {
    const n = v.getUint32(at);
    const type = String.fromCharCode(...b.subarray(at + 4, at + 8));
    if (v.getUint32(at + 8 + n) !== crc32(b.subarray(at + 4, at + 8 + n))) throw new Error(`${type} 的 CRC 不對`);
    chunks[type] = b.subarray(at + 8, at + 8 + n);
    at += 12 + n;
  }
  const head = new DataView(chunks.IHDR.buffer, chunks.IHDR.byteOffset);
  const width = head.getUint32(0), height = head.getUint32(4), depth = head.getUint8(8);
  const raw = inflateSync(chunks.IDAT);
  const line = Math.ceil((width * depth) / 8) + 1;
  if (raw.length !== line * height) throw new Error('IDAT 長度不對');
  const data = new Uint8ClampedArray(width * height * 4);
  const pal = chunks.PLTE, clear = chunks.tRNS;
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i += 4) {
      const p = (raw[y * line + 1 + ((x * depth) >> 3)] >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1);
      data[i] = pal[p * 3];
      data[i + 1] = pal[p * 3 + 1];
      data[i + 2] = pal[p * 3 + 2];
      data[i + 3] = clear?.[p] ?? 255;
    }
  return { data, width, height };
}

const inside = new WeakMap<Blob, Pixels>();
const empty = (width: number, height: number): Pixels => ({ data: new Uint8ClampedArray(width * height * 4), width, height });

/** 只會平移和取最近的點，夠 core.ts 搬圖、縮圖 */
class FakeCanvas {
  px: Pixels;
  constructor(w: number, h: number) { this.px = empty(w, h); }
  get width() { return this.px.width; }
  set width(w: number) { this.px = empty(w, this.px.height); }
  get height() { return this.px.height; }
  set height(h: number) { this.px = empty(this.px.width, h); }
  getContext() {
    let tx = 0, ty = 0;
    return {
      translate: (x: number, y: number) => { tx += x; ty += y; },
      rotate() {}, scale() {}, clearRect() {}, fillRect() {},
      getImageData: () => ({ ...this.px, data: this.px.data.slice() }),
      drawImage: (from: { px: Pixels }, ...n: number[]) => {
        const src = from.px;
        const [sx, sy, sw, sh, x, y, w, h] = n.length === 8 ? n : [0, 0, src.width, src.height, n[0], n[1], n[2] ?? src.width, n[3] ?? src.height];
        const a = new Uint32Array(src.data.buffer), b = new Uint32Array(this.px.data.buffer);
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++) {
            const to = (Math.round(y + ty) + j) * this.px.width + Math.round(x + tx) + i;
            b[to] = a[Math.floor(sy + (j / h) * sh) * src.width + Math.floor(sx + (i / w) * sw)];
          }
      },
    };
  }
  /** 大小跟面積和品質走，形狀像真的 JPEG；畫質越低色階越粗 */
  async convertToBlob({ type, quality }: { type: string; quality: number }) {
    const { data, width, height } = this.px;
    const png = type === 'image/png';
    const size = Math.round(300 + width * height * (png ? 2.6 : (type === 'image/webp' ? 0.8 : 1) * (0.05 + 0.3 * quality + 1.5 * quality ** 7)));
    const step = png ? 1 : 1 + (1 - quality) * 60;
    return coarse({ data, width, height }, step, size, type);
  }
}
/** 一個只有大小和內容、打不開的檔案 */
function coarse({ data, width, height }: Pixels, step: number, size: number, type: string) {
  const to = Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round(Math.round(v / step) * step));
  const blob = new Blob([new Uint8Array(size)], { type });
  const now = new Uint8ClampedArray(data.length);
  for (let i = 0; i < now.length; i++) now[i] = to[data[i]];
  inside.set(blob, { width, height, data: now });
  return blob;
}
/** 代替 encodePng8：真的減色要好幾秒。整張比小樣乘上面積再大一些，真的 PNG 也是這樣 */
export const fakePng8 = async (px: Pixels, colors: number) =>
  coarse(px, 1 + 60 / colors, Math.round(300 + (px.width * px.height) ** 1.2 * 0.006 * Math.log2(colors)), 'image/png');

const open = async (from: Blob | FakeCanvas) => {
  const px = from instanceof FakeCanvas ? from.px : (inside.get(from) ?? (await decodePng(from)));
  return { px, width: px.width, height: px.height, close() {} };
};
export const fakeBrowser = () => void Object.assign(globalThis, { OffscreenCanvas: FakeCanvas, createImageBitmap: open });

/** 天空加上有紋理的地面。比 512 大，試壓的小樣才會和整張不一樣大 */
function landscape(w: number, h: number): Pixels {
  const px = empty(w, h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      const t = y > h / 2 ? Math.sin(x * 1.3) * Math.cos(y * 2.1) * 40 + ((x * 7919 + y * 104729) % 23) : 0;
      px.data[i] = 90 + (y / h) * 80 + t;
      px.data[i + 1] = 140 + (y / h) * 60 + t;
      px.data[i + 2] = 200 - (y / h) * 50 + t;
      px.data[i + 3] = 255;
    }
  return px;
}
const HEAD = { jpeg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47], bmp: [0x42, 0x4d], tiff: [0x49, 0x49, 42, 0] };

/** 「瀏覽器打得開」的假照片 */
export function fakePhoto(kind: keyof typeof HEAD, w = 1280, h = 832): Blob {
  const blob = new Blob([new Uint8Array(HEAD[kind])]);
  inside.set(blob, landscape(w, h));
  return blob;
}
