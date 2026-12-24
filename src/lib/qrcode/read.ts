/** 用站上的 jsQR 讀像素。純函式，Web Worker 與測試共用 */

interface Point {
  x: number;
  y: number;
}
export type Corners = [Point, Point, Point, Point];

export type JsQR = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { inversionAttempts?: 'dontInvert' | 'attemptBoth' },
) => { data: string; location: Record<'topLeftCorner' | 'topRightCorner' | 'bottomRightCorner' | 'bottomLeftCorner', Point> } | null;

/**
 * 載進來之後改三個地方（原檔別的頁也在用，不動它）：
 * 1. 第 23 型的對位點抄錯一個數字（規格是 78 不是 74），23-L 一格沒壞也讀不到。
 * 2、3. 記下這次補了幾個字碼。它自己知道，只是沒說出來；量尺要用這個數字。
 */
const MENDS: [from: string, to: string][] = [
  ['[6,30,54,74,102]', '[6,30,54,78,102]'],
  ['if(!t)return null;for(var i=t.reduce(', 'if(!t)return null;globalThis.jsQRFixed=0;for(var i=t.reduce('],
  ['if(null==u)return null;for(var C=function', 'if(null==u)return null;globalThis.jsQRFixed=Math.max(globalThis.jsQRFixed,u.length);for(var C=function'],
];
export const mendJsQR = (code: string) => MENDS.reduce((text, [from, to]) => text.replace(from, () => to), code);
const counter = globalThis as { jsQRFixed?: number };

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** 右下角的對位小方塊在哪：左上角的像素座標、一格幾 px */
export interface Mark extends Point {
  px: number;
}

export interface Reading {
  /** 讀不到是 null */
  text: string | null;
  /** 最慘的那個區塊壞了幾個字碼、被補回來。-1 是連格子在哪都沒對到 */
  fixed: number;
}

/**
 * 讀自己畫的那張貼紙。
 * jsQR 靠右下角的對位小方塊當第四點，小方塊被蓋掉就放棄；手機掃描器會改用另外三個角推算第四點。
 * 所以讀不到時把小方塊補回去再讀一次。它不含任何資料，內容還是得靠剩下的格子救回來。
 */
export function readSticker(jsQR: JsQR, { data, width, height }: Pixels, mark?: Mark): Reading {
  const read = (): Reading => {
    counter.jsQRFixed = -1;
    const text = jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data || null;
    return { text, fixed: counter.jsQRFixed };
  };
  const first = read();
  if (first.text !== null || !mark) return first;
  for (let y = 0; y < mark.px * 5; y++) {
    for (let x = 0; x < mark.px * 5; x++) {
      const ring = Math.max(Math.abs(Math.floor(x / mark.px) - 2), Math.abs(Math.floor(y / mark.px) - 2));
      const at = ((mark.y + y) * width + mark.x + x) * 4;
      data[at] = data[at + 1] = data[at + 2] = ring === 1 ? 255 : 0;
    }
  }
  return read();
}

export interface Found {
  text: string;
  corners: Corners;
}

/**
 * 讀照片或截圖。一張圖裡有好幾個碼就都找出來：讀到一個就塗白，再找下一個。
 * jsQR 一次只挑三個角，好幾個碼並排時常把不同碼的角配成一組，所以看完整張再切小塊看。
 * most = 1 只看整張，給相機用，要快。
 */
export function readPhoto(jsQR: JsQR, { data, width, height }: Pixels, most = 6): Found[] {
  const found: Found[] = [];
  for (const [left, top, w, h] of tiles(width, height, most > 1 ? [1, 0.7, 0.5, 0.35] : [1])) {
    while (found.length < most) {
      const hit = jsQR(crop(data, width, left, top, w, h), w, h, { inversionAttempts: 'attemptBoth' });
      if (!hit) break;
      const { topLeftCorner: a, topRightCorner: b, bottomRightCorner: c, bottomLeftCorner: d } = hit.location;
      const corners = [a, b, c, d].map((p) => ({ x: p.x + left, y: p.y + top })) as Corners;
      if (hit.data) found.push({ text: hit.data, corners });
      wipe(data, width, height, corners);
    }
  }
  return found;
}

/** 切成正方形的小塊，邊長是長邊的幾成；每一塊和隔壁重疊一半 */
function tiles(width: number, height: number, parts: number[]) {
  return parts.flatMap((part) => {
    const side = Math.round(Math.max(width, height) * part);
    const [w, h] = [Math.min(width, side), Math.min(height, side)];
    const along = (free: number, size: number) => {
      const steps = Math.ceil(free / (size / 2));
      return Array.from({ length: steps + 1 }, (_, i) => (steps ? Math.round((free * i) / steps) : 0));
    };
    return along(height - h, h).flatMap((top) => along(width - w, w).map((left) => [left, top, w, h]));
  });
}

function crop(data: Uint8ClampedArray, width: number, left: number, top: number, w: number, h: number) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const from = ((top + y) * width + left) * 4;
    out.set(data.subarray(from, from + w * 4), y * w * 4);
  }
  return out;
}

function wipe(data: Uint8ClampedArray, width: number, height: number, exact: Corners) {
  // 往外多塗一點，留下一圈黑邊會被當成別的碼的角
  const cx = exact.reduce((n, p) => n + p.x, 0) / 4;
  const cy = exact.reduce((n, p) => n + p.y, 0) / 4;
  const corners = exact.map((p) => ({ x: cx + (p.x - cx) * 1.04, y: cy + (p.y - cy) * 1.04 }));
  const inside = (x: number, y: number) => {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const p = corners[i];
      const q = corners[(i + 1) % 4];
      const side = Math.sign((q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x));
      if (side && sign && side !== sign) return false;
      sign ||= side;
    }
    return true;
  };
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(height - 1, Math.max(...ys)); y++) {
    for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(width - 1, Math.max(...xs)); x++) {
      if (inside(x, y)) data.fill(255, (y * width + x) * 4, (y * width + x) * 4 + 4);
    }
  }
}
