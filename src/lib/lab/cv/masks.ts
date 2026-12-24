/** YOLO-seg 切出來的遮罩：讀檔、去背、做成有白邊的貼紙。 */
import type { Raster } from './photo';

export type SegModel = 'x' | 'n';
export const SEG_NAMES = ['人', '腳踏車', '機車', '汽車', '紅綠燈', '卡車', '狗'];

export interface Mask {
  cls: number;
  conf: number;
  /** 有幾個像素 */
  area: number;
  /** 整張照片大小的 0／1 */
  bits: Uint8Array;
  /** 外框 */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 檔頭 uint32：幾片；每片 [模型, 類別, 信心×1000, 佔幾個 byte]；後面是行程長度（varint），0 和 1 輪流 */
export function parseMasks(buffer: ArrayBuffer, w: number, h: number): Record<SegModel, Mask[]> {
  const head = new DataView(buffer);
  const n = head.getUint32(0, true);
  const raw = new Uint8Array(buffer);
  const out: Record<SegModel, Mask[]> = { x: [], n: [] };
  let at = 4 + n * 16;
  for (let i = 0; i < n; i++) {
    const [model, cls, conf, size] = [0, 1, 2, 3].map((k) => head.getUint32(4 + i * 16 + k * 4, true));
    const bits = new Uint8Array(w * h);
    let [px, on] = [0, 0];
    for (const end = at + size; at < end; on ^= 1) {
      let [run, shift] = [0, 0];
      for (;;) {
        const b = raw[at++];
        run |= (b & 127) << shift;
        if (b < 128) break;
        shift += 7;
      }
      if (on) bits.fill(1, px, px + run);
      px += run;
    }
    if (px !== w * h) throw new Error(`第 ${i} 片遮罩長度不對：${px}`);
    out[model ? 'n' : 'x'].push(measure(bits, w, h, cls, conf / 1000));
  }
  return out;
}

export function measure(bits: Uint8Array, w: number, h: number, cls: number, conf: number): Mask {
  let [x0, y0, x1, y1, area] = [w, h, -1, -1, 0];
  for (let i = 0; i < bits.length; i++) {
    if (!bits[i]) continue;
    const [x, y] = [i % w, Math.floor(i / w)];
    area++;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { cls, conf, area, bits, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** 語意分割看到的：同一類全部併成一片。masks[cls == c].any(0) */
export function merge(masks: Mask[], cls: number, w: number, h: number): Mask {
  const bits = new Uint8Array(w * h);
  const same = masks.filter((m) => m.cls === cls);
  for (const m of same) for (let i = 0; i < bits.length; i++) bits[i] |= m.bits[i];
  return measure(bits, w, h, cls, Math.max(...same.map((m) => m.conf)));
}

const PAD = 14;
export interface Sticker {
  /** 去背後的圖，左上角對應照片的 (x, y) */
  cut: HTMLCanvasElement;
  /** 白邊 */
  edge: HTMLCanvasElement;
  /** 洞的形狀，用來從照片上挖掉 */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 照著遮罩剪下來，邊緣羽化一個像素，再描一圈白邊 */
export function sticker(photo: Raster, m: Mask): Sticker {
  const [x, y, w, h] = [m.x - PAD, m.y - PAD, m.w + PAD * 2, m.h + PAD * 2];
  const board = () => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d')!] as const;
  };
  const at = (px: number, py: number) => (px < 0 || py < 0 || px >= photo.w || py >= photo.h ? 0 : m.bits[py * photo.w + px]);
  const [cut, g] = board();
  const img = g.createImageData(w, h);
  for (let r = 0; r < h; r++) {
    for (let q = 0; q < w; q++) {
      const [px, py] = [x + q, y + r];
      if (!at(px, py) && !at(px - 1, py) && !at(px + 1, py) && !at(px, py - 1) && !at(px, py + 1)) continue;
      const near = (at(px, py) * 4 + at(px - 1, py) + at(px + 1, py) + at(px, py - 1) + at(px, py + 1)) / 8;
      const from = (Math.min(photo.h - 1, Math.max(0, py)) * photo.w + Math.min(photo.w - 1, Math.max(0, px))) * 4;
      const to = (r * w + q) * 4;
      for (let c = 0; c < 3; c++) img.data[to + c] = photo.data[from + c];
      img.data[to + 3] = near * 255;
    }
  }
  g.putImageData(img, 0, 0);

  const [edge, e] = board();
  for (let k = 0; k < 20; k++) e.drawImage(cut, Math.cos((k / 20) * 6.283) * 6, Math.sin((k / 20) * 6.283) * 6);
  e.globalCompositeOperation = 'source-in';
  e.fillStyle = '#fff';
  e.fillRect(0, 0, w, h);
  return { cut, edge, x, y, w, h };
}
